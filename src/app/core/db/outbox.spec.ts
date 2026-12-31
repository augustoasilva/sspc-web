// Table-driven spec for Outbox (research R-08, FR-021): a count per owner and nothing else.
import { TestBed } from '@angular/core/testing';
import { useFakeDb } from '@sspc/testing/fake-db';
import { Outbox } from './outbox';
import { SSPC_DB, SspcDb } from './sspc-db';

describe('Outbox', () => {
  const db = useFakeDb((options) => new SspcDb(options));

  beforeEach(() => {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({ providers: [{ provide: SSPC_DB, useFactory: db }] });
  });

  const rows = [
    { id: '1', ownerId: 'owner-a' },
    { id: '2', ownerId: 'owner-a' },
    { id: '3', ownerId: 'owner-b' },
  ];

  it.each([
    {
      name: "given rows of two owners, when one is counted, then the other's rows are ignored",
      input: { rows, ownerId: 'owner-a' },
      output: 2,
    },
    {
      name: 'given an owner with no rows, when counted, then the count is zero',
      input: { rows, ownerId: 'owner-c' },
      output: 0,
    },
  ])('$name', async ({ input, output }) => {
    // given
    await db().outbox.bulkAdd(input.rows);
    // when
    const count = await TestBed.inject(Outbox).countFor(input.ownerId);
    // then
    expect(count).toBe(output);
    expect(await db().outbox.count()).toBe(input.rows.length);
  });

  it.each([
    {
      name: 'given the outbox class, when its members are listed, then it has no write or delete',
      input: Outbox,
      output: ['constructor', 'countFor'],
    },
  ])('$name', ({ input, output }) => {
    // given / when
    const members = Object.getOwnPropertyNames(input.prototype);
    // then
    expect(members.sort()).toEqual(output);
  });
});
