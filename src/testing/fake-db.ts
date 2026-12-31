import 'fake-indexeddb/auto';
import type { Dexie, DexieOptions } from 'dexie';
import { IDBFactory, IDBKeyRange } from 'fake-indexeddb';
import { afterEach, beforeEach } from 'vitest';

// Pass the database constructor as a factory so each suite can use its own schema.
export function useFakeDb<T extends Dexie>(createDb: (options: DexieOptions) => T): () => T {
  let db: T;

  beforeEach(() => {
    db = createDb({ indexedDB: new IDBFactory(), IDBKeyRange });
  });

  afterEach(async () => {
    await db.delete();
  });

  return () => db;
}
