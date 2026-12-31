// Table-driven spec for SspcDb (data-model §Dexie database `sspc`, version 1).
import { TestBed } from '@angular/core/testing';
import { useFakeDb } from '@sspc/testing/fake-db';
import { SSPC_DB, SspcDb } from './sspc-db';

describe('SspcDb', () => {
  const db = useFakeDb((options) => new SspcDb(options));

  it.each([
    {
      name: 'given a fresh database, when opened, then meta is keyed by a unique key',
      input: 'meta' as const,
      output: { primaryKey: 'key', unique: true, indexes: [] as string[] },
    },
    {
      name: 'given a fresh database, when opened, then outbox is keyed by id and indexed by ownerId',
      input: 'outbox' as const,
      output: { primaryKey: 'id', unique: true, indexes: ['ownerId'] },
    },
  ])('$name', async ({ input, output }) => {
    // given
    const database = db();
    // when
    await database.open();
    const schema = database.table(input).schema;
    // then
    expect(database.name).toBe('sspc');
    expect(database.verno).toBe(1);
    expect(database.tables.map((table) => table.name).sort()).toEqual(['meta', 'outbox']);
    expect(schema.primKey.keyPath).toBe(output.primaryKey);
    expect(schema.primKey.unique).toBe(output.unique);
    expect(schema.indexes.map((index) => index.name)).toEqual(output.indexes);
  });

  it.each([
    {
      name: 'given no override, when the token is injected twice, then it gives one shared SspcDb',
      input: SSPC_DB,
      output: SspcDb,
    },
  ])('$name', ({ input, output }) => {
    // given
    TestBed.resetTestingModule();
    // when
    const first = TestBed.inject(input);
    // then
    expect(first).toBeInstanceOf(output);
    expect(TestBed.inject(input)).toBe(first);
  });
});
