// Table-driven spec for Auth sign-in and restore (contracts/auth-client.md, FR-004 to FR-012,
// FR-042, FR-044). Only timers are faked where a timeout is tested: fake-indexeddb needs the
// real `setImmediate`.
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideHttpClient } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { useFakeDb } from '@sspc/testing/fake-db';
import { FakeConnectivity, FakeSecureContext } from '@sspc/testing/fakes';
import { Connectivity } from '../connectivity';
import { SSPC_DB, SspcDb } from '../db/sspc-db';
import { SecureContext } from '../secure-context';
import { UnsavedWork } from '../unsaved-work';
import { Auth, SignInResult } from './auth';
import { AuthMeta } from './auth-meta';

const LOGIN = '/api/v1/auth/login';
const ME = '/api/v1/me';
const me = { id: 'u1', name: 'Nome da pessoa', email: 'nome@example.com' };
const PASSWORD = '  synthetic password  ';

type Reply =
  { status: number; body?: unknown; headers?: Record<string, string> } | 'network' | 'timeout';

declare function setImmediate(callback: () => void): void;
const turn = () => new Promise<void>((resolve) => setImmediate(resolve));

describe('Auth', () => {
  const db = useFakeDb((options) => new SspcDb(options));
  let connectivity: FakeConnectivity;
  let secureContext: FakeSecureContext;
  let http: HttpTestingController;

  beforeEach(() => {
    connectivity = new FakeConnectivity();
    secureContext = new FakeSecureContext();
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([
          { path: '', children: [] },
          { path: 'sobre', children: [] },
        ]),
        { provide: SSPC_DB, useFactory: db },
        { provide: Connectivity, useValue: connectivity },
        { provide: SecureContext, useValue: secureContext },
      ],
    });
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  async function answer(url: string, reply: Reply, wait: number): Promise<void> {
    await turn();
    const request = http.expectOne(url);
    if (reply === 'network') {
      request.error(new ProgressEvent('error'));
    } else if (reply === 'timeout') {
      await vi.advanceTimersByTimeAsync(wait);
      expect(request.cancelled).toBe(true);
    } else {
      request.flush(reply.body ?? null, {
        status: reply.status,
        statusText: 'x',
        headers: reply.headers,
      });
    }
  }

  async function signIn(login: Reply, identity?: Reply) {
    if (login === 'timeout' || identity === 'timeout') {
      vi.useFakeTimers({
        toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'],
      });
    }
    const auth = TestBed.inject(Auth);
    const settled = vi.fn();
    const result = auth.signIn(' nome@example.com ', PASSWORD, settled);
    await answer(LOGIN, login, 20_000);
    if (identity) await answer(ME, identity, 10_000);
    return { auth, result: await result, settled };
  }

  const ok: Reply = { status: 204 };
  const identity: Reply = { status: 200, body: me };

  it('given login 204 and me 200, then the identity is saved and the person is signed in', async () => {
    // given
    const meta = TestBed.inject(AuthMeta);
    await meta.saveLastEmail('antigo@example.com');
    const work = TestBed.inject(UnsavedWork);
    await db().outbox.add({ id: '1', ownerId: me.id });
    // when
    const { auth, result } = await signIn(ok, { status: 200, body: { ...me, extra: 'ignored' } });
    // then
    expect(result).toEqual({ outcome: 'ok', returnTo: null });
    expect((await db().meta.get('user'))?.value).toEqual(me);
    expect(await meta.readLastEmail()).toBeNull();
    expect(auth.status()).toBe('authenticated');
    expect(auth.user()).toEqual(me);
    expect(auth.confirmed()).toBe(true);
    expect(await work.hasUnsynced()).toBe(true);
  });

  it.each([
    {
      name: 'given a saved path, then it is returned and removed',
      input: '/sobre',
      output: '/sobre',
    },
    {
      name: 'given a saved path to an unknown route, then none is returned',
      input: '/zzz',
      output: null,
    },
  ])('$name', async ({ input, output }) => {
    // given
    await TestBed.inject(AuthMeta).saveReturnTo(input);
    // when
    const { result } = await signIn(ok, identity);
    // then
    expect(result).toEqual({ outcome: 'ok', returnTo: output });
    expect(await db().meta.get('returnTo')).toBeUndefined();
  });

  it('given a sign-in, then the body carries the trimmed email and the untrimmed password', async () => {
    // given
    const auth = TestBed.inject(Auth);
    // when
    void auth.signIn(' nome@example.com ', PASSWORD);
    await turn();
    const { request } = http.expectOne(LOGIN);
    // then
    expect(request.method).toBe('POST');
    expect(request.body).toEqual({ email: 'nome@example.com', password: PASSWORD });
  });

  it.each([
    {
      name: 'given me answers 500, then nothing is saved',
      input: { login: ok, identity: { status: 500 } as Reply },
      output: { outcome: 'unavailable' } as SignInResult,
    },
    {
      name: 'given me answers 503, then nothing is saved',
      input: { login: ok, identity: { status: 503 } as Reply },
      output: { outcome: 'unavailable' } as SignInResult,
    },
    {
      name: 'given me cannot be reached, then nothing is saved',
      input: { login: ok, identity: 'network' as Reply },
      output: { outcome: 'unavailable' } as SignInResult,
    },
    {
      name: 'given me times out after 10 seconds, then nothing is saved',
      input: { login: ok, identity: 'timeout' as Reply },
      output: { outcome: 'unavailable' } as SignInResult,
    },
    {
      name: 'given me answers an unexpected shape, then nothing is saved',
      input: { login: ok, identity: { status: 200, body: { id: 'u1' } } as Reply },
      output: { outcome: 'unavailable' } as SignInResult,
    },
    {
      name: 'given login answers 401, then the credentials are invalid',
      input: { login: { status: 401 } as Reply },
      output: { outcome: 'invalid-credentials' } as SignInResult,
    },
    ...[400, 403, 415, 500, 502, 503].map((status) => ({
      name: `given login answers ${status}, then signing in is unavailable`,
      input: { login: { status, headers: { 'Retry-After': '30' } } as Reply },
      output: { outcome: 'unavailable' } as SignInResult,
    })),
    {
      name: 'given the server cannot be reached while online, then unavailable',
      input: { login: 'network' as Reply },
      output: { outcome: 'unavailable' } as SignInResult,
    },
    {
      name: 'given login times out after 20 seconds, then unavailable',
      input: { login: 'timeout' as Reply },
      output: { outcome: 'unavailable' } as SignInResult,
    },
    ...[
      { header: '30', wait: 30 },
      { header: '1.2', wait: 2 },
      { header: '86400', wait: 86400 },
    ].map(({ header, wait }) => ({
      name: `given 429 with Retry-After ${header}, then the wait is ${wait} seconds`,
      input: { login: { status: 429, headers: { 'Retry-After': header } } as Reply },
      output: { outcome: 'throttled', waitSeconds: wait } as SignInResult,
    })),
    ...[undefined, '0', '-5', 'soon', ''].map((header) => ({
      name: `given 429 with Retry-After ${JSON.stringify(header)}, then no wait is reported`,
      input: {
        login: {
          status: 429,
          headers: header === undefined ? undefined : { 'Retry-After': header },
        } as Reply,
      },
      output: { outcome: 'throttled' } as SignInResult,
    })),
  ])('$name', async ({ input, output }) => {
    // given
    const consoles = (['log', 'info', 'warn', 'error', 'debug'] as const).map((method) =>
      vi.spyOn(console, method),
    );
    // when
    const { auth, result, settled } = await signIn(
      input.login,
      'identity' in input ? input.identity : undefined,
    );
    // then
    expect(result).toEqual(output);
    expect(settled).toHaveBeenCalledTimes(1);
    expect(await db().meta.toArray()).toEqual([]);
    expect(auth.status()).not.toBe('authenticated');
    expect(auth.user()).toBeNull();
    for (const spy of consoles) expect(spy).not.toHaveBeenCalled();
    const held = Object.values(auth).map((value) => (typeof value === 'string' ? value : ''));
    expect(held.join()).not.toContain(PASSWORD.trim());
  });

  it('given login succeeds, then the settled callback runs before me is requested', async () => {
    // given
    const auth = TestBed.inject(Auth);
    const settled = vi.fn(() => http.expectNone(ME));
    void auth.signIn('nome@example.com', PASSWORD, settled);
    // when
    await answer(LOGIN, ok, 0);
    await turn();
    // then
    expect(settled).toHaveBeenCalledTimes(1);
    http.expectOne(ME);
  });

  it.each([
    {
      name: 'given the device is offline, then nothing is sent',
      input: { online: false, secure: true },
      output: 'offline',
    },
    {
      name: 'given an insecure context, then nothing is sent',
      input: { online: true, secure: false },
      output: 'insecure',
    },
  ])('$name', async ({ input, output }) => {
    // given
    connectivity.setOnline(input.online);
    secureContext.secure = input.secure;
    const settled = vi.fn();
    // when
    const result = await TestBed.inject(Auth).signIn('nome@example.com', PASSWORD, settled);
    // then
    expect(result).toEqual({ outcome: output });
    expect(settled).not.toHaveBeenCalled();
    http.expectNone(LOGIN);
  });

  it('given a sign-in in flight, when another is submitted, then it is ignored', async () => {
    // given
    const auth = TestBed.inject(Auth);
    void auth.signIn('nome@example.com', PASSWORD);
    // when
    const second = await auth.signIn('nome@example.com', PASSWORD);
    // then
    expect(second).toEqual({ outcome: 'ignored' });
    http.expectOne(LOGIN);
  });

  it.each([
    {
      name: 'given a saved identity, then restore signs the person in and sets the owner',
      input: me as unknown,
      output: { status: 'authenticated', user: me, unsynced: true },
    },
    {
      name: 'given nothing saved, then restore leaves the person signed out',
      input: undefined,
      output: { status: 'unauthenticated', user: null, unsynced: false },
    },
    {
      name: 'given an unreadable saved identity, then restore leaves the person signed out',
      input: { id: 1 },
      output: { status: 'unauthenticated', user: null, unsynced: false },
    },
  ])('$name', async ({ input, output }) => {
    // given
    if (input !== undefined) await db().meta.put({ key: 'user', value: input });
    await db().outbox.add({ id: '1', ownerId: me.id });
    const auth = TestBed.inject(Auth);
    expect(auth.status()).toBe('restoring');
    // when
    await auth.restore();
    // then
    expect(auth.status()).toBe(output.status);
    expect(auth.user()).toEqual(output.user);
    expect(auth.confirmed()).toBe(false);
    expect(auth.ending()).toBe(false);
    expect(await TestBed.inject(UnsavedWork).hasUnsynced()).toBe(output.unsynced);
    http.expectNone(ME);
  });

  it('given an expired prefill at launch, then restore deletes it', async () => {
    // given
    await db().meta.put({ key: 'lastEmail', value: { email: me.email, expiresAt: 1 } });
    // when
    await TestBed.inject(Auth).restore();
    // then
    expect(await db().meta.get('lastEmail')).toBeUndefined();
  });

  it('given storage that cannot be read, then restore leaves the person signed out', async () => {
    // given
    vi.spyOn(TestBed.inject(AuthMeta), 'readUser').mockRejectedValue(new Error('no storage'));
    const auth = TestBed.inject(Auth);
    // when
    await auth.restore();
    // then
    expect(auth.status()).toBe('unauthenticated');
  });
});

// Confirmation of the saved identity and what triggers it (FR-011, FR-015, research R-05).
describe('Auth confirmation', () => {
  const db = useFakeDb((options) => new SspcDb(options));
  let connectivity: FakeConnectivity;
  let http: HttpTestingController;
  let work: UnsavedWork;

  beforeEach(() => {
    connectivity = new FakeConnectivity();
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
        { provide: SSPC_DB, useFactory: db },
        { provide: Connectivity, useValue: connectivity },
        { provide: SecureContext, useValue: new FakeSecureContext() },
      ],
    });
    http = TestBed.inject(HttpTestingController);
    work = TestBed.inject(UnsavedWork);
  });

  afterEach(() => {
    // Removes the listeners of this test from the shared window and document.
    TestBed.resetTestingModule();
    vi.useRealTimers();
    vi.restoreAllMocks();
    Reflect.deleteProperty(document, 'visibilityState');
  });

  const settle = async () => {
    for (let i = 0; i < 20; i += 1) await turn();
  };

  const fakeTimers = () =>
    vi.useFakeTimers({
      toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'],
    });

  async function restored(saved: typeof me | null = me): Promise<Auth> {
    if (saved) await db().meta.put({ key: 'user', value: saved });
    const auth = TestBed.inject(Auth);
    await auth.restore();
    return auth;
  }

  async function reply(answerWith: Reply): Promise<void> {
    await turn();
    const request = http.expectOne(ME);
    if (answerWith === 'network') {
      request.error(new ProgressEvent('error'));
    } else if (answerWith === 'timeout') {
      await vi.advanceTimersByTimeAsync(10_000);
      expect(request.cancelled).toBe(true);
    } else {
      request.flush(answerWith.body ?? null, { status: answerWith.status, statusText: 'x' });
    }
    await settle();
  }

  const toForeground = (state: DocumentVisibilityState = 'visible') => {
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => state });
    document.dispatchEvent(new Event('visibilitychange'));
  };

  const renamed = { ...me, name: 'Outro nome' };

  it.each([
    { name: 'given me answers the saved identity, then nothing is written', input: me, writes: 0 },
    { name: 'given me answers a new name, then the saved copy follows', input: renamed, writes: 1 },
  ])('$name', async ({ input, writes }) => {
    // given
    const auth = await restored();
    const save = vi.spyOn(TestBed.inject(AuthMeta), 'saveUser');
    // when
    void auth.confirm();
    await reply({ status: 200, body: input });
    // then
    expect(save).toHaveBeenCalledTimes(writes);
    expect((await db().meta.get('user'))?.value).toEqual(input);
    expect(auth.user()).toEqual(input);
    expect(auth.confirmed()).toBe(true);
  });

  it.each([
    { name: 'given me answers 401, then confirm itself ends nothing', input: { status: 401 } },
    { name: 'given me answers 500, then nothing changes', input: { status: 500 } },
    { name: 'given me answers 502, then nothing changes', input: { status: 502 } },
    { name: 'given me answers 503, then nothing changes', input: { status: 503 } },
    { name: 'given me cannot be reached, then nothing changes', input: 'network' },
    { name: 'given me times out after 10 seconds, then nothing changes', input: 'timeout' },
    { name: 'given me answers an unexpected shape, then nothing changes', input: { status: 200 } },
  ] as { name: string; input: Reply }[])('$name', async ({ input }) => {
    // given
    const auth = await restored();
    if (input === 'timeout') fakeTimers();
    // when
    void auth.confirm();
    await reply(input);
    // then
    expect(auth.status()).toBe('authenticated');
    expect(auth.user()).toEqual(me);
    expect(auth.confirmed()).toBe(false);
    expect((await db().meta.get('user'))?.value).toEqual(me);
  });

  it('given the device is offline, then confirm sends nothing', async () => {
    // given
    const auth = await restored();
    connectivity.setOnline(false);
    // when
    await auth.confirm();
    // then
    http.expectNone(ME);
  });

  it.each([
    { name: 'given no saved identity', input: undefined },
    { name: 'given an unreadable saved identity', input: { id: 1 } },
  ])(
    '$name, when offline, then the person is signed out and nothing is inferred',
    async ({ input }) => {
      // given
      if (input) await db().meta.put({ key: 'user', value: input });
      await db().outbox.add({ id: '1', ownerId: me.id });
      connectivity.setOnline(false);
      const auth = await restored(null);
      // when
      auth.startConfirming();
      await auth.identityCheck(5_000);
      // then
      expect(auth.status()).toBe('unauthenticated');
      expect(auth.user()).toBeNull();
      expect(await work.hasUnsynced()).toBe(false);
      http.expectNone(ME);
    },
  );

  it('given no saved identity, when online and me answers 200, then the identity is rebuilt', async () => {
    // given
    const auth = await restored(null);
    await db().outbox.add({ id: '1', ownerId: me.id });
    // when
    void auth.confirm();
    await reply({ status: 200, body: me });
    // then
    expect(auth.status()).toBe('authenticated');
    expect(auth.user()).toEqual(me);
    expect((await db().meta.get('user'))?.value).toEqual(me);
    expect(await work.hasUnsynced()).toBe(true);
    expect(await db().outbox.count()).toBe(1);
  });

  it('given the account changes while me is in flight, then its answer is discarded', async () => {
    // given
    const auth = await restored(null);
    void auth.confirm();
    await turn();
    const stale = http.expectOne(ME);
    void auth.signIn('nome@example.com', PASSWORD);
    await turn();
    http.expectOne(LOGIN).flush(null, { status: 204, statusText: 'x' });
    await turn();
    const other = { id: 'u2', name: 'Outra pessoa', email: 'outra@example.com' };
    http.expectOne(ME).flush(other);
    await settle();
    // when
    stale.flush(me);
    await settle();
    // then
    expect(auth.user()).toEqual(other);
    expect((await db().meta.get('user'))?.value).toEqual(other);
  });

  it.each([
    {
      name: 'given a signed-in person at start-up, then one check is made',
      input: me,
      output: 1,
    },
    { name: 'given a signed-out person at start-up, then none is made', input: null, output: 0 },
  ])('$name', async ({ input, output }) => {
    // given
    const auth = await restored(input);
    // when
    auth.startConfirming();
    auth.startConfirming();
    await turn();
    // then
    expect(http.match(ME)).toHaveLength(output);
  });

  it.each([
    {
      name: 'given the app returns to the foreground, then it is confirmed again',
      input: () => toForeground(),
      output: 1,
    },
    {
      name: 'given the app is hidden, then nothing is checked',
      input: () => toForeground('hidden'),
      output: 0,
    },
    {
      name: 'given connectivity returns, then it is confirmed again',
      input: () => window.dispatchEvent(new Event('online')),
      output: 1,
    },
    {
      name: 'given the app returns to the foreground offline, then nothing is checked',
      input: () => {
        connectivity.setOnline(false);
        toForeground();
      },
      output: 0,
    },
  ])('$name', async ({ input, output }) => {
    // given
    fakeTimers();
    const auth = await restored();
    auth.startConfirming();
    await reply({ status: 200, body: me });
    await vi.advanceTimersByTimeAsync(30_000);
    // when
    input();
    await turn();
    // then
    expect(http.match(ME)).toHaveLength(output);
  });

  it('given triggers within 30 seconds of a start, then one trailing check runs when they are over', async () => {
    // given
    fakeTimers();
    const auth = await restored();
    auth.startConfirming();
    await reply({ status: 200, body: me });
    // when
    await vi.advanceTimersByTimeAsync(5_000);
    window.dispatchEvent(new Event('online'));
    toForeground();
    await vi.advanceTimersByTimeAsync(24_999);
    await turn();
    http.expectNone(ME);
    await vi.advanceTimersByTimeAsync(1);
    // then
    await reply({ status: 200, body: me });
    await vi.advanceTimersByTimeAsync(120_000);
    await turn();
    http.expectNone(ME);
  });

  it('given a check in flight, when triggered again, then no second request is opened', async () => {
    // given
    fakeTimers();
    const auth = await restored();
    auth.startConfirming();
    await turn();
    // when
    window.dispatchEvent(new Event('online'));
    void auth.confirm();
    await turn();
    // then
    expect(http.match(ME)).toHaveLength(1);
  });

  it('given no trigger, then nothing polls', async () => {
    // given
    fakeTimers();
    const auth = await restored();
    auth.startConfirming();
    await reply({ status: 200, body: me });
    // when
    await vi.advanceTimersByTimeAsync(60 * 60 * 1000);
    await turn();
    // then
    http.expectNone(ME);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('given the service is destroyed, then the triggers are no longer heard', async () => {
    // given
    const auth = await restored();
    const removeWindow = vi.spyOn(window, 'removeEventListener');
    const removeDocument = vi.spyOn(document, 'removeEventListener');
    auth.startConfirming();
    // when
    TestBed.resetTestingModule();
    // then
    expect(removeWindow.mock.calls.map(([type]) => type)).toContain('online');
    expect(removeDocument.mock.calls.map(([type]) => type)).toContain('visibilitychange');
  });

  it.each([
    { name: 'given me answers 200, then the person is signed in', input: 200, output: true },
    { name: 'given me answers 401, then the person stays signed out', input: 401, output: false },
    { name: 'given me answers 500, then the person stays signed out', input: 500, output: false },
  ])('identityCheck: $name', async ({ input, output }) => {
    // given
    const auth = await restored(null);
    // when
    const check = auth.identityCheck(5_000);
    await reply({ status: input, body: me });
    await check;
    // then
    expect(auth.status() === 'authenticated').toBe(output);
  });

  it('identityCheck: given no answer in 5 seconds, then it gives up, and it asks only once', async () => {
    // given
    fakeTimers();
    const auth = await restored(null);
    const check = auth.identityCheck(5_000);
    await turn();
    const request = http.expectOne(ME);
    // when
    await vi.advanceTimersByTimeAsync(5_000);
    await check;
    await auth.identityCheck(5_000);
    // then
    expect(request.cancelled).toBe(true);
    expect(auth.status()).toBe('unauthenticated');
    http.expectNone(ME);
  });
});
