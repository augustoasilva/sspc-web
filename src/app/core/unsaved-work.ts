// Unsaved work registry (data-model §UnsavedWork, spec A-004, research R-06 and R-08). A
// field-like component registers a dirty signal while it holds text the shell has not saved,
// and a save routine when it has one. The optional update asks `hasUnsaved()` (dirty fields);
// sign-out asks `hasUnsynced()` (dirty fields, or the current account's outbox rows).
import { Injectable, DestroyRef, Signal, computed, inject, signal } from '@angular/core';
import { Outbox } from './db/outbox';

export interface UnsavedSource {
  readonly dirty: Signal<boolean>;
  // Saves the text durably. Without it, or when it fails, the source blocks a transition.
  readonly flush?: () => Promise<void>;
}

export interface BlockedSource {
  source: UnsavedSource;
  reason: 'no-save-routine' | 'save-failed';
}

@Injectable({ providedIn: 'root' })
export class UnsavedWork {
  private readonly outbox = inject(Outbox);
  private readonly sources = signal<ReadonlySet<UnsavedSource>>(new Set());
  private owner: string | null = null;
  // Where a navigation was refused because text could not be saved; the shell offers a retry.
  readonly blockedRoute = signal<string | null>(null);
  readonly hasUnsaved = computed(() => [...this.sources()].some((source) => source.dirty()));

  // Registers a dirty signal with no save routine.
  track(dirty: Signal<boolean>, destroyRef: DestroyRef = inject(DestroyRef)): void {
    this.register({ dirty }, destroyRef);
  }

  // The source is removed when the owner is destroyed, by default the component that calls
  // this in its injection context.
  register(source: UnsavedSource, destroyRef: DestroyRef = inject(DestroyRef)): void {
    this.sources.update((current) => new Set([...current, source]));
    destroyRef.onDestroy(() => {
      this.sources.update((current) => {
        const next = new Set(current);
        next.delete(source);
        return next;
      });
    });
  }

  // Runs the save routine of every dirty source and returns what still blocks: a source with
  // no routine, one whose routine failed, or one still dirty afterwards.
  async flushAll(): Promise<BlockedSource[]> {
    const failed = new Set<UnsavedSource>();
    await Promise.all(
      [...this.sources()]
        .filter((source) => source.dirty())
        .map(async (source) => {
          try {
            await source.flush?.();
          } catch {
            // The error is dropped on purpose: it may carry the text (FR-044).
            failed.add(source);
          }
        }),
    );
    return [...this.sources()]
      .filter((source) => failed.has(source) || source.dirty())
      .map((source) => ({ source, reason: source.flush ? 'save-failed' : 'no-save-routine' }));
  }

  // The account whose outbox rows count; set by `Auth`, null when nobody is signed in.
  setOwner(ownerId: string | null): void {
    this.owner = ownerId;
  }

  // Queried at call time, never cached. A count for an account that is no longer current is
  // discarded and the current one is asked (FR-021).
  async hasUnsynced(): Promise<boolean> {
    for (;;) {
      if (this.hasUnsaved()) return true;
      const owner = this.owner;
      if (owner === null) return false;
      const count = await this.outbox.countFor(owner);
      if (owner === this.owner) return count > 0 || this.hasUnsaved();
    }
  }
}
