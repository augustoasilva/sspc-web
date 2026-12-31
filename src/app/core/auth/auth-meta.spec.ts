// Table-driven spec for AuthMeta (data-model §meta keys, FR-019). Only `Date` is faked:
// fake-indexeddb schedules its work on the real timers.
import { TestBed } from '@angular/core/testing';
import { useFakeDb } from '@sspc/testing/fake-db';
import { SSPC_DB, SspcDb } from '../db/sspc-db';
import { AuthMeta, PREFILL_TTL_MS } from './auth-meta';

const START = new Date('2026-01-01T12:00:00Z').getTime();
const user = { id: 'u1', name: 'Nome da pessoa', email: 'nome@example.com' };

describe('AuthMeta', () => {
  const db = useFakeDb((options) => new SspcDb(options));
  const keys = async () => (await db().meta.toCollection().primaryKeys()).sort();
  let meta: AuthMeta;

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(START);
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({ providers: [{ provide: SSPC_DB, useFactory: db }] });
    meta = TestBed.inject(AuthMeta);
  });

  afterEach(() => vi.useRealTimers());

  it.each([
    {
      name: 'given one millisecond before 24 hours, then the email and return path are read',
      input: PREFILL_TTL_MS - 1,
      output: {
        lastEmail: { email: user.email, expiresAt: START + PREFILL_TTL_MS },
        returnTo: '/sobre',
        keys: ['lastEmail', 'returnTo'],
      },
    },
    {
      name: 'given exactly 24 hours, then both are absent and deleted on read',
      input: PREFILL_TTL_MS,
      output: { lastEmail: null, returnTo: null, keys: [] as string[] },
    },
  ])('$name', async ({ input, output }) => {
    // given
    await meta.saveLastEmail(user.email);
    await meta.saveReturnTo('/sobre', user.id);
    vi.setSystemTime(START + input);
    // when
    const lastEmail = await meta.readLastEmail();
    const returnTo = await meta.readReturnTo(user.id);
    // then
    expect(lastEmail).toEqual(output.lastEmail);
    expect(returnTo).toBe(output.returnTo);
    expect(await keys()).toEqual(output.keys);
  });

  it.each([
    {
      name: 'given expired records at launch, then they are deleted without being read',
      input: PREFILL_TTL_MS,
      output: ['user'],
    },
    {
      name: 'given records still valid at launch, then they are kept',
      input: PREFILL_TTL_MS - 1,
      output: ['lastEmail', 'returnTo', 'user'],
    },
  ])('$name', async ({ input, output }) => {
    // given
    await meta.saveUser(user);
    await meta.saveLastEmail(user.email);
    await meta.saveReturnTo('/sobre', user.id);
    vi.setSystemTime(START + input);
    // when
    await meta.expireStale();
    // then
    expect(await keys()).toEqual(output);
  });

  it.each([
    {
      name: 'given a session-ended path, when another account asks, then it is absent',
      input: { savedFor: 'u1' as string | undefined, askedBy: 'u2', after: 0 },
      output: null,
    },
    {
      name: 'given a guarded redirect with no owner, when anyone asks, then it is returned',
      input: { savedFor: undefined, askedBy: 'u2', after: 0 },
      output: '/sobre',
    },
    {
      name: 'given a guarded redirect with no owner, then it does not expire',
      input: { savedFor: undefined, askedBy: 'u2', after: PREFILL_TTL_MS },
      output: '/sobre',
    },
  ])('$name', async ({ input, output }) => {
    // given
    await meta.saveReturnTo('/sobre', input.savedFor);
    vi.setSystemTime(START + input.after);
    // when
    const path = await meta.readReturnTo(input.askedBy);
    // then
    expect(path).toBe(output);
  });

  it.each([
    { name: 'given an external path, then it is not stored', input: '//evil.example' },
    { name: 'given the guest route, then it is not stored', input: '/entrar' },
  ])('$name', async ({ input }) => {
    // given / when
    await meta.saveReturnTo(input);
    // then
    expect(await keys()).toEqual([]);
  });

  it.each([
    { name: 'given a user with no id', input: { key: 'user', value: { name: 'x', email: 'y' } } },
    { name: 'given a user that is a string', input: { key: 'user', value: 'nome' } },
    { name: 'given an email with no expiry', input: { key: 'lastEmail', value: { email: 'a@b' } } },
    { name: 'given an unsafe return path', input: { key: 'returnTo', value: { path: '//x' } } },
    {
      name: 'given an owned return path with no expiry',
      input: { key: 'returnTo', value: { path: '/sobre', ownerId: 'u1' } },
    },
  ])('$name, then the record reads as absent', async ({ input }) => {
    // given
    await db().meta.put(input);
    // when
    const read = {
      user: () => meta.readUser(),
      lastEmail: () => meta.readLastEmail(),
      returnTo: () => meta.readReturnTo('u1'),
    }[input.key as 'user' | 'lastEmail' | 'returnTo'];
    // then
    expect(await read()).toBeNull();
  });

  it.each([{ name: 'given extra fields on the identity, when saved, then only id, name and email are kept' }])('$name', async () => {
    // given
    const response = { ...user, password: 'synthetic', token: 'synthetic' };
    // when
    await meta.saveUser(response);
    // then
    expect((await db().meta.get('user'))?.value).toEqual(user);
    expect(await meta.readUser()).toEqual(user);
    expect(await keys()).toEqual(['user']);
  });

  it.each([{ name: 'given every record, when each is removed, then nothing is left' }])('$name', async () => {
    // given
    await meta.saveUser(user);
    await meta.saveLastEmail(user.email);
    await meta.saveReturnTo('/sobre');
    // when
    await meta.removeUser();
    await meta.removeLastEmail();
    await meta.removeReturnTo();
    // then
    expect(await keys()).toEqual([]);
  });

  it.each([
    { name: 'given nothing that expires, then there is no next expiry', input: 0, output: null },
    {
      name: 'given two records, then the earlier expiry is next',
      input: 2,
      output: START + PREFILL_TTL_MS,
    },
  ])('$name', async ({ input, output }) => {
    // given
    await meta.saveReturnTo('/sobre');
    if (input) {
      await meta.saveLastEmail(user.email);
      vi.setSystemTime(START + 1000);
      await meta.saveReturnTo('/sobre', user.id);
    }
    // when / then
    expect(await meta.nextExpiry()).toBe(output);
  });
});
