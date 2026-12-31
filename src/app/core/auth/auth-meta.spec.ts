// Table-driven spec for AuthMeta (data-model §meta keys, FR-019). Only `Date` is faked:
// fake-indexeddb schedules its work on the real timers.
import { TestBed } from '@angular/core/testing';
import { useFakeDb } from '@sspc/testing/fake-db';
import { SSPC_DB, SspcDb } from '../db/sspc-db';
import { AuthMeta, CLEANUP_KEY, PREFILL_TTL_MS } from './auth-meta';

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
      name: 'given one millisecond before 24 hours, when records are read, then the email and return path are read',
      input: PREFILL_TTL_MS - 1,
      output: {
        lastEmail: { email: user.email, expiresAt: START + PREFILL_TTL_MS },
        returnTo: '/sobre',
        keys: ['lastEmail', 'returnTo'],
      },
    },
    {
      name: 'given exactly 24 hours, when records are read, then both are absent and deleted on read',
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
      name: 'given expired records at launch, when stale records are expired, then they are deleted without being read',
      input: PREFILL_TTL_MS,
      output: ['user'],
    },
    {
      name: 'given records still valid at launch, when stale records are expired, then they are kept',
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
      name: 'given a guarded redirect with no owner, when the path is read, then it does not expire',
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
    {
      name: 'given an external path, when a path is saved, then it is not stored',
      input: '//evil.example',
      output: [] as string[],
    },
    {
      name: 'given the guest route, when a path is saved, then it is not stored',
      input: '/entrar',
      output: [] as string[],
    },
  ])('$name', async ({ input, output }) => {
    // given / when
    await meta.saveReturnTo(input);
    // then
    expect(await keys()).toEqual(output);
  });

  it.each([
    {
      name: 'given a user with no id',
      input: { key: 'user', value: { name: 'x', email: 'y' } },
      output: null,
    },
    {
      name: 'given a user with an empty id',
      input: { key: 'user', value: { id: '', name: 'x', email: 'y' } },
      output: null,
    },
    { name: 'given a user that is a string', input: { key: 'user', value: 'nome' }, output: null },
    {
      name: 'given an email with no expiry',
      input: { key: 'lastEmail', value: { email: 'a@b' } },
      output: null,
    },
    {
      name: 'given an unsafe return path',
      input: { key: 'returnTo', value: { path: '//x' } },
      output: null,
    },
    {
      name: 'given an owned return path with no expiry',
      input: { key: 'returnTo', value: { path: '/sobre', ownerId: 'u1' } },
      output: null,
    },
  ])('$name, when it is read, then the record reads as absent', async ({ input, output }) => {
    // given
    await db().meta.put(input);
    // when
    const read = {
      user: () => meta.readUser(),
      lastEmail: () => meta.readLastEmail(),
      returnTo: () => meta.readReturnTo('u1'),
    }[input.key as 'user' | 'lastEmail' | 'returnTo'];
    // then
    expect(await read()).toBe(output);
  });

  it.each([
    {
      name: 'given extra fields on the identity, when it is saved, then only id, name and email are kept',
      input: { ...user, password: 'synthetic', token: 'synthetic' },
      output: user,
    },
  ])('$name', async ({ input, output }) => {
    // given
    const response = input;
    // when
    await meta.saveUser(response);
    // then
    expect((await db().meta.get('user'))?.value).toEqual(output);
    expect(await meta.readUser()).toEqual(output);
    expect(await keys()).toEqual(['user']);
  });

  it.each([
    {
      name: 'given every record, when each is removed, then nothing is left',
      input: '/sobre',
      output: [] as string[],
    },
  ])('$name', async ({ input, output }) => {
    // given
    await meta.saveUser(user);
    await meta.saveLastEmail(user.email);
    await meta.saveReturnTo(input);
    // when
    await meta.removeUser();
    await meta.removeLastEmail();
    await meta.removeReturnTo();
    // then
    expect(await keys()).toEqual(output);
  });

  it.each([
    {
      name: 'given nothing that expires, when the next expiry is asked, then there is no next expiry',
      input: 0,
      output: null,
    },
    {
      name: 'given two records, when the next expiry is asked, then the earlier expiry is next',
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

describe('AuthMeta when undoing a write fails', () => {
  const db = useFakeDb((options) => new SspcDb(options));
  const other = { id: 'u2', name: 'Outra pessoa', email: 'outra@example.com' };

  // A new injector over the same storage is the app opened again.
  function open(): AuthMeta {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({ providers: [{ provide: SSPC_DB, useFactory: db }] });
    return TestBed.inject(AuthMeta);
  }
  const failOnce = () =>
    vi
      .spyOn(db(), 'transaction')
      .mockImplementationOnce((() => Promise.reject(new Error('refused'))) as never);
  const row = async () => (await db().meta.get('user'))?.value;

  afterEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
  });

  const cases = [
    { who: 'no later write', later: null, shown: null },
    { who: 'a later write of the same account', later: user, shown: user },
    { who: 'a later write of another account', later: other, shown: other },
  ];

  it.each(
    cases.flatMap(({ who, later, shown }) =>
      (['readUser', 'expireStale'] as const).map((retry) => ({
        name: `given ${who}, when a failed rollback is retried by ${retry}, then only the write it names is removed`,
        input: { later, retry },
        output: { shown, queued: null },
      })),
    ),
  )('$name', async ({ input, output }) => {
    // given
    const meta = open();
    const written = await meta.saveUser(user);
    if (input.later) await meta.saveUser(input.later);
    failOnce();
    await meta.removeUser(written);
    // when
    const reopened = open();
    await reopened[input.retry]();
    // then
    expect(await row()).toEqual(output.shown ?? undefined);
    expect(await reopened.readUser()).toEqual(output.shown);
    expect(localStorage.getItem(CLEANUP_KEY)).toBe(output.queued);
  });

  it.each(
    cases.map(({ who, later, shown }) => ({
      name: `given ${who}, when the retry fails too, then only the write it names stays hidden`,
      input: later,
      output: shown,
    })),
  )('$name', async ({ input, output }) => {
    // given
    const meta = open();
    const written = await meta.saveUser(user);
    if (input) await meta.saveUser(input);
    failOnce();
    await meta.removeUser(written);
    const reopened = open();
    failOnce();
    // when
    const shown = await reopened.readUser();
    // then
    expect(shown).toEqual(output);
  });

  it.each([
    {
      name: 'given a failed rollback queued, when a sign-out cannot delete either, then the identity still goes',
      input: other,
      output: null,
    },
  ])('$name', async ({ input, output }) => {
    // given
    const meta = open();
    const written = await meta.saveUser(user);
    await meta.saveUser(input);
    failOnce();
    await meta.removeUser(written);
    failOnce();
    await meta.removeUser();
    // when
    const shown = await open().readUser();
    // then
    expect(shown).toBe(output);
    expect(await row()).toBeUndefined();
  });
});
