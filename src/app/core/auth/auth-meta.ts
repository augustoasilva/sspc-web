// Typed access to the `meta` table (data-model §meta keys, FR-019). Exactly three keys are
// written: `user`, `lastEmail` and `returnTo`. No password, cookie, token or response body.
import { Injectable, inject } from '@angular/core';
import { SSPC_DB } from '../db/sspc-db';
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

@Injectable({ providedIn: 'root' })
export class AuthMeta {
  private readonly db = inject(SSPC_DB);

  async readUser(): Promise<SavedUser | null> {
    const value = (await this.db.meta.get('user'))?.value;
    return isUser(value) ? pickUser(value) : null;
  }

  async saveUser(user: SavedUser): Promise<void> {
    await this.db.meta.put({ key: 'user', value: pickUser(user) });
  }

  async removeUser(): Promise<void> {
    await this.db.meta.delete('user');
  }

  // Called when the session ends: the 24 hours start now.
  async saveLastEmail(email: string): Promise<void> {
    const value: LastEmail = { email, expiresAt: Date.now() + PREFILL_TTL_MS };
    await this.db.meta.put({ key: 'lastEmail', value });
  }

  async readLastEmail(): Promise<LastEmail | null> {
    const value = await this.readLive('lastEmail');
    return isLastEmail(value) ? { email: value.email, expiresAt: value.expiresAt } : null;
  }

  async removeLastEmail(): Promise<void> {
    await this.db.meta.delete('lastEmail');
  }

  // Pass the owner only for a server-ended session. An unsafe path is not stored.
  async saveReturnTo(path: string, ownerId?: string): Promise<void> {
    const safe = safePath(path);
    if (safe === null) return;
    const value: ReturnTo =
      ownerId === undefined
        ? { path: safe }
        : { path: safe, ownerId, expiresAt: Date.now() + PREFILL_TTL_MS };
    await this.db.meta.put({ key: 'returnTo', value });
  }

  // The path for this account, or null. Another account's path is not returned.
  async readReturnTo(ownerId: string): Promise<string | null> {
    const value = await this.readLive('returnTo');
    if (!isReturnTo(value)) return null;
    if (value.ownerId !== undefined && value.ownerId !== ownerId) return null;
    return safePath(value.path);
  }

  async removeReturnTo(): Promise<void> {
    await this.db.meta.delete('returnTo');
  }

  // When the next record expires, or null; for the one timer that deletes it.
  async nextExpiry(): Promise<number | null> {
    const records = await this.db.meta.bulkGet(['lastEmail', 'returnTo']);
    const times = records
      .map((record) => record?.value)
      .flatMap((value) =>
        isRecord(value) && typeof value['expiresAt'] === 'number' ? [value['expiresAt']] : [],
      );
    return times.length ? Math.min(...times) : null;
  }

  // Deletes what has expired; for launch and resume.
  async expireStale(): Promise<void> {
    await this.readLive('lastEmail');
    await this.readLive('returnTo');
  }

  // Reads a record and deletes it first if it has expired, in one transaction so that a newer
  // record written meanwhile is not the one deleted.
  private readLive(key: ExpiringKey): Promise<unknown> {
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
