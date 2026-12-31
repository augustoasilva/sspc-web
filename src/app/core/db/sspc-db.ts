// The app's Dexie database (data-model §Dexie database `sspc`, version 1).
import { InjectionToken } from '@angular/core';
import { Dexie, type DexieOptions, type Table } from 'dexie';

export interface MetaRow {
  key: string;
  value: unknown;
  // Marks one write of the identity (AuthMeta).
  write?: string;
}

// Only `id` and `ownerId` belong to this feature; the sync feature owns every other field.
export interface OutboxRow {
  id: string;
  ownerId: string;
  [field: string]: unknown;
}

export class SspcDb extends Dexie {
  // `declare`, so that no class field overwrites the table Dexie puts on the instance.
  declare readonly meta: Table<MetaRow, string>;
  declare readonly outbox: Table<OutboxRow, string>;

  constructor(options?: DexieOptions) {
    super('sspc', options);
    this.version(1).stores({ meta: '&key', outbox: '&id, ownerId' });
  }
}

// One database per app. Constructing it opens nothing; Dexie opens on the first query.
export const SSPC_DB = new InjectionToken<SspcDb>('SSPC_DB', {
  providedIn: 'root',
  factory: () => new SspcDb(),
});
