// Typed access to the `meta` table (data-model §meta keys, FR-019). Exactly three keys are
// written: `user`, `lastEmail` and `returnTo`. No password, cookie, token or response body.
import { Injectable, inject } from '@angular/core';
import { MetaRow, SSPC_DB } from '../db/sspc-db';
import { validateReturnPath } from './return-path';

// How long the prefill and a session-ended return path live after the session ends.
export const PREFILL_TTL_MS = 24 * 60 * 60 * 1000;

export interface SavedUser {
  id: string;
  name: string;
  email: string;
}

export interface LastEmail {
  email: string;
  expiresAt: number;
}

// A path saved by a guarded redirect has no owner and no expiry; one saved at a server-ended
// session has both.
interface ReturnTo {
  path: string;
  ownerId?: string;
  expiresAt?: number;
}

type ExpiringKey = 'lastEmail' | 'returnTo';
type MetaKey = 'user' | ExpiringKey;
// A removal still owed: of whatever the key holds, or only of what one write of the identity left.
type Pending = MetaKey | `user:${string}`;

// The removals that failed and are still owed. It names no one.
export const CLEANUP_KEY = 'sspc.auth.cleanup';

@Injectable({ providedIn: 'root' })
export class AuthMeta {
  private readonly db = inject(SSPC_DB);
  // Stands in for `localStorage` once a write to it has been refused.
  private pendingInMemory = new Set<Pending>();
  private unwritten = false;

  async readUser(): Promise<SavedUser | null> {
    const pending = this.pending();
    if (pending.has('user')) {
      await this.remove('user');
      return null;
    }
    const marks = marksOf(pending);
    const row = marks.length ? await this.retryUndo(marks) : await this.db.meta.get('user');
    return isUser(row?.value) ? pickUser(row.value) : null;
  }

  // Returns a mark of this write, so that undoing it cannot take a later one, even of the same
  // account.
  async saveUser(user: SavedUser): Promise<string> {
    const write = `${Date.now()}-${Math.random()}`;
    await this.put('user', pickUser(user), write);
    return write;
  }

  // The three removals never fail: what cannot be deleted now is hidden and deleted later.
  // Given the mark of a write, removes the identity only if it is still the one that write left.
  async removeUser(write?: string): Promise<void> {
    await this.remove('user', write);
  }

  // Called when the session ends: the 24 hours start now, unless the caller has started them.
  async saveLastEmail(email: string, expiresAt = Date.now() + PREFILL_TTL_MS): Promise<void> {
    const value: LastEmail = { email, expiresAt };
    await this.put('lastEmail', value);
  }

  async readLastEmail(): Promise<LastEmail | null> {
    const value = await this.readLive('lastEmail');
    return isLastEmail(value) ? { email: value.email, expiresAt: value.expiresAt } : null;
  }

  async removeLastEmail(): Promise<void> {
    await this.remove('lastEmail');
  }

  // Pass the owner only for a server-ended session. An unsafe path is not stored.
  async saveReturnTo(
    path: string,
    ownerId?: string,
    expiresAt = Date.now() + PREFILL_TTL_MS,
  ): Promise<void> {
    const safe = safePath(path);
    if (safe === null) return;
    const value: ReturnTo =
      ownerId === undefined ? { path: safe } : { path: safe, ownerId, expiresAt };
    await this.put('returnTo', value);
  }

  // The path for this account, or null. Another account's path is not returned.
  async readReturnTo(ownerId: string): Promise<string | null> {
    const value = await this.readLive('returnTo');
    if (!isReturnTo(value)) return null;
    if (value.ownerId !== undefined && value.ownerId !== ownerId) return null;
    return safePath(value.path);
  }

  async removeReturnTo(): Promise<void> {
    await this.remove('returnTo');
  }

  // When the next record expires, or null; for the one timer that deletes it.
  async nextExpiry(): Promise<number | null> {
    const pending = this.pending();
    const keys = (['lastEmail', 'returnTo'] as const).filter((key) => !pending.has(key));
    const records = await this.db.meta.bulkGet(keys);
    const times = records
      .map((record) => record?.value)
      .flatMap((value) =>
        isRecord(value) && typeof value['expiresAt'] === 'number' ? [value['expiresAt']] : [],
      );
    return times.length ? Math.min(...times) : null;
  }

  // Deletes what has expired; for launch and resume.
  async expireStale(): Promise<void> {
    const pending = this.pending();
    for (const key of ['user', 'lastEmail', 'returnTo'] as const) {
      if (pending.has(key)) await this.remove(key);
    }
    const marks = marksOf(pending);
    // A read that fails here is left to whoever next asks for the identity.
    if (marks.length && !pending.has('user')) await this.retryUndo(marks).catch(() => undefined);
    await this.readLive('lastEmail');
    await this.readLive('returnTo');
  }

  // Reads a record and deletes it first if it has expired, in one transaction so that a newer
  // record written meanwhile is not the one deleted.
  private async readLive(key: ExpiringKey): Promise<unknown> {
    if (this.pending().has(key)) {
      await this.remove(key);
      return undefined;
    }
    return this.db.transaction('rw', this.db.meta, async () => {
      const value = (await this.db.meta.get(key))?.value;
      if (
        isRecord(value) &&
        typeof value['expiresAt'] === 'number' &&
        value['expiresAt'] <= Date.now()
      ) {
        await this.db.meta.delete(key);
        return undefined;
      }
      return value;
    });
  }

  // A new record replaces one that was waiting to be deleted.
  private async put(key: MetaKey, value: unknown, write?: string): Promise<void> {
    await this.db.meta.put({ key, value, ...(write && { write }) });
    this.forgetPending(key);
  }

  private async remove(key: MetaKey, write?: string): Promise<void> {
    try {
      // One transaction, so that nothing is written between the look and the removal.
      const removed = await this.db.transaction('rw', this.db.meta, async () => {
        if (write !== undefined && (await this.db.meta.get(key))?.write !== write) return false;
        await this.db.meta.delete(key);
        return true;
      });
      if (removed) this.forgetPending(key);
    } catch {
      this.setPending(write === undefined ? key : `user:${write}`, true);
    }
  }

  // Retries undoing writes of the identity: it goes only if one of them left it, and a later
  // write ends the request. Returns the row that may be read.
  private async retryUndo(marks: string[]): Promise<MetaRow | undefined> {
    const undone = (row: MetaRow | undefined) =>
      row?.write !== undefined && marks.includes(row.write);
    try {
      const left = await this.db.transaction('rw', this.db.meta, async () => {
        const row = await this.db.meta.get('user');
        if (!undone(row)) return row;
        await this.db.meta.delete('user');
        return undefined;
      });
      for (const mark of marks) this.setPending(`user:${mark}`, false);
      return left;
    } catch {
      const row = await this.db.meta.get('user');
      return undone(row) ? undefined : row;
    }
  }

  private forgetPending(key: MetaKey): void {
    for (const entry of this.pending()) {
      if (entry === key || entry.startsWith(`${key}:`)) this.setPending(entry, false);
    }
  }

  private pending(): Set<Pending> {
    if (!this.unwritten) {
      try {
        const saved: unknown = JSON.parse(localStorage.getItem(CLEANUP_KEY) ?? '[]');
        return new Set(Array.isArray(saved) ? saved.filter(isPending) : []);
      } catch {
        // The copy in memory answers.
      }
    }
    return new Set(this.pendingInMemory);
  }

  private setPending(entry: Pending, waiting: boolean): void {
    const keys = this.pending();
    if (keys.has(entry) === waiting) return;
    if (waiting) keys.add(entry);
    else keys.delete(entry);
    this.pendingInMemory = keys;
    try {
      if (keys.size) localStorage.setItem(CLEANUP_KEY, JSON.stringify([...keys]));
      else localStorage.removeItem(CLEANUP_KEY);
      this.unwritten = false;
    } catch {
      this.unwritten = true;
    }
  }
}

function isPending(value: unknown): value is Pending {
  if (value === 'user' || value === 'lastEmail' || value === 'returnTo') return true;
  return typeof value === 'string' && value.startsWith('user:');
}

function marksOf(pending: Set<Pending>): string[] {
  return [...pending].flatMap((entry) =>
    entry.startsWith('user:') ? [entry.slice('user:'.length)] : [],
  );
}

// The route table is the caller's to check; here only the shape of the path is.
function safePath(path: string): string | null {
  return validateReturnPath(path, () => true);
}

function pickUser({ id, name, email }: SavedUser): SavedUser {
  return { id, name, email };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function isUser(value: unknown): value is SavedUser {
  return (
    isRecord(value) &&
    typeof value['id'] === 'string' &&
    value['id'] !== '' &&
    typeof value['name'] === 'string' &&
    typeof value['email'] === 'string'
  );
}

function isLastEmail(value: unknown): value is LastEmail {
  return (
    isRecord(value) && typeof value['email'] === 'string' && typeof value['expiresAt'] === 'number'
  );
}

function isReturnTo(value: unknown): value is ReturnTo {
  if (!isRecord(value) || typeof value['path'] !== 'string') return false;
  if (value['ownerId'] === undefined) return true;
  return typeof value['ownerId'] === 'string' && typeof value['expiresAt'] === 'number';
}
