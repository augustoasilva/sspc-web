// Table-driven spec for Auth sign-in and restore (contracts/auth-client.md, FR-004 to FR-012,
// FR-042, FR-044). Only timers are faked where a timeout is tested: fake-indexeddb needs the
// real `setImmediate`.
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideHttpClient } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { useFakeDb } from '@sspc/testing/fake-db';
import {
  FakeBroadcast,
  FakeConnectivity,
  FakeSecureContext,
  FakeTypingPause,
  FakeUnsavedSource,
} from '@sspc/testing/fakes';
import { Connectivity } from '../connectivity';
import { SSPC_DB, SspcDb } from '../db/sspc-db';
import { SecureContext } from '../secure-context';
import { TypingPause } from '../typing-pause';
import { UnsavedWork } from '../unsaved-work';
import { Auth, SignInResult } from './auth';
import { AUTH_CHANNEL } from './auth-channel';
import { AuthMeta, PREFILL_TTL_MS } from './auth-meta';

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

  it.each([{ name: 'given login 204 and me 200, then the identity is saved and the person is signed in' }])('$name', async () => {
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

  it.each([{ name: 'given a sign-in, then the body carries the trimmed email and the untrimmed password' }])('$name', async () => {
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

  it.each([{ name: 'given login succeeds, then the settled callback runs before me is requested' }])('$name', async () => {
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

  it.each([{ name: 'given a sign-in in flight, when another is submitted, then it is ignored' }])('$name', async () => {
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

  it.each([{ name: 'given an expired prefill at launch, then restore deletes it' }])('$name', async () => {
    // given
    await db().meta.put({ key: 'lastEmail', value: { email: me.email, expiresAt: 1 } });
    // when
    await TestBed.inject(Auth).restore();
    // then
    expect(await db().meta.get('lastEmail')).toBeUndefined();
  });

  it.each([{ name: 'given storage that cannot be read, then restore leaves the person signed out' }])('$name', async () => {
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

  it.each([{ name: 'given the device is offline, then confirm sends nothing' }])('$name', async () => {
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

  it.each([{ name: 'given no saved identity, when online and me answers 200, then the identity is rebuilt' }])('$name', async () => {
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

  it.each([{ name: 'given the account changes while me is in flight, then its answer is discarded' }])('$name', async () => {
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

  it.each([{ name: 'given triggers within 30 seconds of a start, then one trailing check runs when they are over' }])('$name', async () => {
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

  it.each([{ name: 'given a check in flight, when triggered again, then no second request is opened' }])('$name', async () => {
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

  it.each([{ name: 'given no trigger, then nothing polls' }])('$name', async () => {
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

  it.each([{ name: 'given the service is destroyed, then the triggers are no longer heard' }])('$name', async () => {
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

  it.each([{ name: 'identityCheck: given no answer in 5 seconds, then it gives up, and it asks only once' }])('$name', async () => {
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

// The server has ended the session (FR-016 to FR-019, contracts/auth-client.md §Session end).
describe('Auth session end', () => {
  const db = useFakeDb((options) => new SspcDb(options));
  let pause: FakeTypingPause;
  let navigate: ReturnType<typeof vi.fn>;
  let router: Router;
  let work: UnsavedWork;
  let http: HttpTestingController;

  beforeEach(() => {
    pause = new FakeTypingPause();
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([
          { path: '', children: [] },
          { path: 'sobre', children: [] },
          { path: 'entrar', children: [] },
        ]),
        { provide: SSPC_DB, useFactory: db },
        { provide: Connectivity, useValue: new FakeConnectivity() },
        { provide: SecureContext, useValue: new FakeSecureContext() },
        { provide: TypingPause, useValue: pause },
      ],
    });
    http = TestBed.inject(HttpTestingController);
    router = TestBed.inject(Router);
    work = TestBed.inject(UnsavedWork);
  });

  afterEach(() => {
    TestBed.resetTestingModule();
    vi.useRealTimers();
    vi.restoreAllMocks();
    Reflect.deleteProperty(document, 'visibilityState');
  });

  const settle = async () => {
    for (let i = 0; i < 30; i += 1) await turn();
  };

  async function signedIn(url = '/sobre'): Promise<Auth> {
    await db().meta.put({ key: 'user', value: me });
    const auth = TestBed.inject(Auth);
    await auth.restore();
    await router.navigateByUrl(url);
    navigate = vi.spyOn(router, 'navigateByUrl') as unknown as ReturnType<typeof vi.fn>;
    return auth;
  }

  const track = (source: FakeUnsavedSource) =>
    TestBed.runInInjectionContext(() => work.register(source));

  const saved = async (key: string) => (await db().meta.get(key))?.value;

  // Lets every wait for a typing pause end; the real service answers at once when idle.
  async function pauses(): Promise<void> {
    for (let i = 0; i < 4; i += 1) {
      pause.resolve();
      await settle();
    }
  }

  // Ends the session with nothing being typed.
  async function end(auth: Auth): Promise<void> {
    void auth.sessionEnded();
    await settle();
    await pauses();
  }

  const expectUntouched = async (auth: Auth) => {
    expect(auth.status()).toBe('authenticated');
    expect(await saved('user')).toEqual(me);
    expect(await saved('lastEmail')).toBeUndefined();
    expect(navigate).not.toHaveBeenCalled();
  };

  it.each([{ name: 'given a session end, then nothing happens before the typing pause' }])('$name', async () => {
    // given
    const auth = await signedIn();
    // when
    void auth.sessionEnded();
    await settle();
    // then
    expect(auth.ending()).toBe(true);
    await expectUntouched(auth);
  });

  it.each([{ name: 'given the pause, then the identity is removed, what resumes it is kept and sign-in opens' }])('$name', async () => {
    // given
    const auth = await signedIn('/sobre');
    const owner = vi.spyOn(work, 'setOwner');
    const before = auth.generation();
    // when
    await end(auth);
    // then
    expect(await saved('user')).toBeUndefined();
    expect(await saved('lastEmail')).toEqual({
      email: me.email,
      expiresAt: expect.any(Number),
    });
    expect((await saved('lastEmail')) as { expiresAt: number }).toSatisfy(
      (value: { expiresAt: number }) =>
        Math.abs(value.expiresAt - Date.now() - PREFILL_TTL_MS) < 5_000,
    );
    expect(await saved('returnTo')).toMatchObject({ path: '/sobre', ownerId: me.id });
    expect(owner).toHaveBeenLastCalledWith(null);
    expect(auth.status()).toBe('unauthenticated');
    expect(auth.user()).toBeNull();
    expect(auth.prefillEmail()).toBe(me.email);
    expect(auth.generation()).toBeGreaterThan(before);
    expect(navigate).toHaveBeenCalledExactlyOnceWith('/entrar', { replaceUrl: true });
    expect(router.url).toBe('/entrar');
    expect(auth.ending()).toBe(false);
    expect(auth.takeSessionEnded()).toBe(true);
    expect(auth.takeSessionEnded()).toBe(false);
  });

  it.each([{ name: 'given a second 401 while ending, then the session ends once' }])('$name', async () => {
    // given
    const auth = await signedIn();
    // when
    void auth.sessionEnded();
    void auth.sessionEnded();
    await end(auth);
    // then
    expect(navigate).toHaveBeenCalledTimes(1);
  });

  it.each([
    { name: 'given nobody is signed in, then a 401 is ignored', input: 'signed-out' },
    { name: 'given an answer from an earlier session, then it is ignored', input: 'earlier' },
  ])('$name', async ({ input }) => {
    // given
    if (input === 'signed-out') {
      const auth = TestBed.inject(Auth);
      await auth.restore();
      const spy = vi.spyOn(router, 'navigateByUrl');
      // when
      await end(auth);
      // then
      expect(spy).not.toHaveBeenCalled();
      expect(auth.ending()).toBe(false);
      expect(auth.takeSessionEnded()).toBe(false);
      return;
    }
    const auth = await signedIn();
    // when
    void auth.sessionEnded(auth.generation() - 1);
    await settle();
    await pauses();
    // then
    expect(auth.ending()).toBe(false);
    await expectUntouched(auth);
  });

  it.each([
    {
      name: 'given a dirty source with no save routine',
      input: () => new FakeUnsavedSource('absent'),
      fix: (source: FakeUnsavedSource) => source.dirty.set(false),
    },
    {
      name: 'given a dirty source whose save fails',
      input: () => new FakeUnsavedSource('reject'),
      fix: (source: FakeUnsavedSource) => (source.flushResult = 'resolve'),
    },
  ])('$name, then navigation is blocked until a retry succeeds', async ({ input, fix }) => {
    // given
    const auth = await signedIn();
    const source = input();
    track(source);
    // when
    await end(auth);
    // then
    expect(auth.saveBlocked()).toBe(true);
    expect(source.dirty()).toBe(true);
    await expectUntouched(auth);
    // a retry that still cannot save changes nothing
    auth.retrySessionEnd();
    await settle();
    await pauses();
    expect(auth.saveBlocked()).toBe(true);
    await expectUntouched(auth);
    // when
    fix(source);
    auth.retrySessionEnd();
    await settle();
    await pauses();
    // then
    expect(auth.saveBlocked()).toBe(false);
    expect(auth.status()).toBe('unauthenticated');
    expect(router.url).toBe('/entrar');
  });

  it.each([{ name: 'given a dirty source that can save, then it is saved before the identity is removed' }])('$name', async () => {
    // given
    const auth = await signedIn();
    const order: string[] = [];
    const source = new FakeUnsavedSource();
    const flush = source.flush as () => Promise<void>;
    track({
      ...source,
      dirty: source.dirty,
      flush: async () => {
        order.push(`save user=${(await saved('user')) !== undefined}`);
        await flush();
      },
    } as FakeUnsavedSource);
    // when
    await end(auth);
    // then
    expect(order).toEqual(['save user=true']);
    expect(auth.status()).toBe('unauthenticated');
  });

  it.each([
    { name: 'given a hold before the end', input: 'before' },
    { name: 'given a hold while waiting for the pause', input: 'pause' },
    { name: 'given a hold while a save is blocked', input: 'blocked' },
  ])('$name, then nothing is removed until the release', async ({ input }) => {
    // given
    const auth = await signedIn();
    const source = new FakeUnsavedSource(input === 'blocked' ? 'reject' : 'resolve');
    track(source);
    if (input === 'before') auth.holdSessionEnd();
    void auth.sessionEnded();
    await settle();
    if (input === 'pause') auth.holdSessionEnd();
    await pauses();
    if (input === 'blocked') {
      auth.holdSessionEnd();
      source.flushResult = 'resolve';
      auth.retrySessionEnd();
      await settle();
    }
    await expectUntouched(auth);
    // when
    auth.releaseSessionEnd();
    await settle();
    await pauses();
    // then
    expect(auth.status()).toBe('unauthenticated');
    expect(router.url).toBe('/entrar');
  });

  it.each([{ name: 'given a me answer that arrives while the session is ending, then it is discarded' }])('$name', async () => {
    // given
    const auth = await signedIn();
    void auth.confirm();
    await turn();
    const late = http.expectOne(ME);
    void auth.sessionEnded();
    await settle();
    // when
    late.flush({ ...me, name: 'Outro nome' });
    await settle();
    await pauses();
    // then
    expect(await saved('user')).toBeUndefined();
    expect(auth.user()).toBeNull();
  });

  // A device evicted by a sixth sign-in learns it from its next protected 401: the same path.
  it.each([{ name: 'given the same account signs in again, then it returns to the saved screen' }])('$name', async () => {
    // given
    const auth = await signedIn('/sobre');
    await end(auth);
    // when
    const result = auth.signIn('nome@example.com', PASSWORD);
    await turn();
    http.expectOne(LOGIN).flush(null, { status: 204, statusText: 'x' });
    await turn();
    http.expectOne(ME).flush(me);
    // then
    expect(await result).toEqual({ outcome: 'ok', returnTo: '/sobre' });
    expect(auth.prefillEmail()).toBeNull();
    expect(await saved('lastEmail')).toBeUndefined();
    expect(auth.takeSessionEnded()).toBe(false);
  });

  it.each([
    { name: 'given another account signs in', input: { id: 'u2', later: 0 } },
    { name: 'given the same account signs in after 24 hours', input: { id: 'u1', later: 1 } },
  ])('$name, then no saved screen is restored', async ({ input }) => {
    // given
    const auth = await signedIn('/sobre');
    await end(auth);
    if (input.later) {
      vi.useFakeTimers({ toFake: ['Date'] });
      vi.setSystemTime(Date.now() + PREFILL_TTL_MS);
    }
    // when
    const result = auth.signIn('nome@example.com', PASSWORD);
    await turn();
    http.expectOne(LOGIN).flush(null, { status: 204, statusText: 'x' });
    await turn();
    http.expectOne(ME).flush({ ...me, id: input.id });
    // then
    expect(await result).toEqual({ outcome: 'ok', returnTo: null });
  });

  const fakeClock = () =>
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'Date'] });

  it.each([
    { name: 'given the app is running', input: 'session-end' },
    { name: 'given the app is launched again', input: 'restore' },
  ])('$name, then one timer deletes the prefill at its expiry', async ({ input }) => {
    // given
    fakeClock();
    let auth: Auth;
    if (input === 'session-end') {
      auth = await signedIn();
      await end(auth);
    } else {
      await TestBed.inject(AuthMeta).saveLastEmail(me.email);
      await TestBed.inject(AuthMeta).saveReturnTo('/sobre', me.id);
      auth = TestBed.inject(Auth);
      await auth.restore();
    }
    expect(auth.prefillEmail()).toBe(me.email);
    expect(vi.getTimerCount()).toBe(1);
    // when
    await vi.advanceTimersByTimeAsync(PREFILL_TTL_MS);
    await settle();
    // then
    expect(auth.prefillEmail()).toBeNull();
    expect(await db().meta.toArray()).toEqual([]);
    expect(vi.getTimerCount()).toBe(0);
  });

  it.each([{ name: 'given the app is resumed after the expiry, then the prefill is deleted' }])('$name', async () => {
    // given
    vi.useFakeTimers({ toFake: ['Date'] });
    await TestBed.inject(AuthMeta).saveLastEmail(me.email);
    const auth = TestBed.inject(Auth);
    await auth.restore();
    auth.startConfirming();
    vi.setSystemTime(Date.now() + PREFILL_TTL_MS);
    // when
    Object.defineProperty(document, 'visibilityState', {
      configurable: true,
      get: () => 'visible',
    });
    document.dispatchEvent(new Event('visibilitychange'));
    await settle();
    // then
    expect(auth.prefillEmail()).toBeNull();
    expect(await saved('lastEmail')).toBeUndefined();
    http.match(ME);
  });

  // Account scope (FR-021, FR-041): what one account left is never counted for another.
  it.each([{ name: 'given rows of one account, when another signs in while they are counted, then none show' }])('$name', async () => {
    // given
    const auth = await signedIn();
    await db().outbox.add({ id: '1', ownerId: me.id });
    await end(auth);
    const other = { id: 'u2', name: 'Outra pessoa', email: 'outra@example.com' };
    const result = auth.signIn(other.email, PASSWORD);
    await turn();
    http.expectOne(LOGIN).flush(null, { status: 204, statusText: 'x' });
    await turn();
    const counted = work.hasUnsynced();
    http.expectOne(ME).flush(other);
    // when
    await result;
    // then
    expect(await counted).toBe(false);
    expect(await work.hasUnsynced()).toBe(false);
    expect(await db().outbox.count()).toBe(1);
  });
});

// Sign-out (FR-023 to FR-027, research R-09).
describe('Auth sign-out', () => {
  const db = useFakeDb((options) => new SspcDb(options));
  const LOGOUT = '/api/v1/auth/logout';
  let connectivity: FakeConnectivity;
  let channel: FakeBroadcast<string>;
  let pause: FakeTypingPause;
  let router: Router;
  let work: UnsavedWork;
  let http: HttpTestingController;
  let navigate: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    connectivity = new FakeConnectivity();
    channel = new FakeBroadcast<string>();
    pause = new FakeTypingPause();
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([
          { path: '', children: [] },
          { path: 'sobre', children: [] },
          { path: 'entrar', children: [] },
        ]),
        { provide: SSPC_DB, useFactory: db },
        { provide: Connectivity, useValue: connectivity },
        { provide: SecureContext, useValue: new FakeSecureContext() },
        { provide: TypingPause, useValue: pause },
        { provide: AUTH_CHANNEL, useValue: channel },
      ],
    });
    http = TestBed.inject(HttpTestingController);
    router = TestBed.inject(Router);
    work = TestBed.inject(UnsavedWork);
  });

  afterEach(() => {
    TestBed.resetTestingModule();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  const settle = async () => {
    for (let i = 0; i < 30; i += 1) await turn();
  };
  const pauses = async () => {
    for (let i = 0; i < 4; i += 1) {
      pause.resolve();
      await settle();
    }
  };
  const saved = async (key: string) => (await db().meta.get(key))?.value;

  async function signedIn(): Promise<Auth> {
    await db().meta.put({ key: 'user', value: me });
    await db().outbox.add({ id: '1', ownerId: me.id });
    const auth = TestBed.inject(Auth);
    await auth.restore();
    await router.navigateByUrl('/sobre');
    navigate = vi.spyOn(router, 'navigateByUrl') as unknown as ReturnType<typeof vi.fn>;
    return auth;
  }

  async function send(auth: Auth) {
    const outcome = auth.signOut();
    await pauses();
    return { outcome, request: http.expectOne(LOGOUT) };
  }

  const expectKept = async (auth: Auth) => {
    expect(auth.status()).toBe('authenticated');
    expect(await saved('user')).toEqual(me);
    expect(navigate).not.toHaveBeenCalled();
    expect(channel.posted).toEqual([]);
  };

  const expectCleared = async (auth: Auth) => {
    expect(await db().meta.toArray()).toEqual([]);
    expect(auth.status()).toBe('unauthenticated');
    expect(auth.user()).toBeNull();
    expect(auth.prefillEmail()).toBeNull();
    expect(auth.takeSessionEnded()).toBe(false);
    expect(await work.hasUnsynced()).toBe(false);
    expect(await db().outbox.count()).toBe(1);
    expect(router.url).toBe('/entrar');
  };

  it.each([{ name: 'given the device is offline, then nothing is sent and it says offline' }])('$name', async () => {
    // given
    const auth = await signedIn();
    connectivity.setOnline(false);
    // when
    const outcome = await auth.signOut();
    // then
    expect(outcome).toBe('offline');
    http.expectNone(LOGOUT);
    await expectKept(auth);
  });

  it.each([{ name: 'given a sign-out, then an empty JSON body is posted' }])('$name', async () => {
    // given
    const auth = await signedIn();
    // when
    const { request } = await send(auth);
    // then
    expect(request.request.method).toBe('POST');
    expect(request.request.body).toEqual({});
    expect(request.request.detectContentTypeHeader()).toBe('application/json');
  });

  it.each([{ name: 'given 204, then identity, prefill and return path go and the work stays' }])('$name', async () => {
    // given
    const auth = await signedIn();
    const meta = TestBed.inject(AuthMeta);
    await meta.saveLastEmail(me.email);
    await meta.saveReturnTo('/sobre', me.id);
    const { outcome, request } = await send(auth);
    expect(auth.status()).toBe('authenticated');
    // when
    request.flush(null, { status: 204, statusText: 'x' });
    // then
    expect(await outcome).toBe('signed-out');
    await expectCleared(auth);
    expect(navigate).toHaveBeenCalledWith('/entrar', { replaceUrl: true });
    expect(channel.posted).toEqual(['signed-out']);
  });

  it.each([
    { name: 'given 200', input: 200 },
    { name: 'given 401', input: 401 },
    { name: 'given 403', input: 403 },
    { name: 'given 415', input: 415 },
    { name: 'given 500', input: 500 },
    { name: 'given 503', input: 503 },
    { name: 'given no connection to the server', input: 'network' as const },
    { name: 'given no answer in 15 seconds', input: 'timeout' as const },
  ])('$name, then nothing changes and it can be repeated', async ({ input }) => {
    // given
    const auth = await signedIn();
    if (input === 'timeout') {
      vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] });
    }
    const { outcome, request } = await send(auth);
    // when
    if (input === 'network') request.error(new ProgressEvent('error'));
    else if (input === 'timeout') {
      await vi.advanceTimersByTimeAsync(15_000);
      expect(request.cancelled).toBe(true);
      vi.useRealTimers();
    } else request.flush(null, { status: input, statusText: 'x' });
    // then
    expect(await outcome).toBe('failed');
    await expectKept(auth);
    const again = await send(auth);
    again.request.flush(null, { status: 204, statusText: 'x' });
    expect(await again.outcome).toBe('signed-out');
  });

  it.each([
    { name: 'given a dirty source with no save routine', input: 'absent' as const },
    { name: 'given a dirty source whose save fails', input: 'reject' as const },
  ])('$name, then nothing is sent until a retry can save', async ({ input }) => {
    // given
    const auth = await signedIn();
    const source = new FakeUnsavedSource(input);
    TestBed.runInInjectionContext(() => work.register(source));
    // when
    const blocked = auth.signOut();
    await pauses();
    // then
    expect(await blocked).toBe('save-blocked');
    expect(auth.saveBlocked()).toBe(true);
    expect(auth.ending()).toBe(false);
    expect(source.dirty()).toBe(true);
    http.expectNone(LOGOUT);
    await expectKept(auth);
    // and once the text is safe it goes through
    source.dirty.set(false);
    const retried = await send(auth);
    expect(auth.saveBlocked()).toBe(false);
    retried.request.flush(null, { status: 204, statusText: 'x' });
    expect(await retried.outcome).toBe('signed-out');
  });

  it.each([{ name: 'given a sign-out in flight, then another is ignored' }])('$name', async () => {
    // given
    const auth = await signedIn();
    await send(auth);
    // when
    const second = await auth.signOut();
    // then
    expect(second).toBe('ignored');
    http.expectNone(LOGOUT);
  });

  it.each([{ name: 'given a protected 401 during the sign-out, then the session ends and 204 still clears' }])('$name', async () => {
    // given
    const auth = await signedIn();
    const { outcome, request } = await send(auth);
    // when
    void auth.sessionEnded();
    await pauses();
    expect(auth.status()).toBe('unauthenticated');
    request.flush(null, { status: 204, statusText: 'x' });
    // then
    expect(await outcome).toBe('signed-out');
    await pauses();
    await expectCleared(auth);
  });

  it.each([{ name: 'given a held session end during the sign-out, then settling still resolves' }])('$name', async () => {
    // given a forced update holding the session end of a protected 401
    const auth = await signedIn();
    const { outcome, request } = await send(auth);
    auth.holdSessionEnd();
    void auth.sessionEnded();
    await pauses();
    // when
    request.flush(null, { status: 204, statusText: 'x' });
    await auth.settleSignOut();
    // then
    expect(await outcome).toBe('signed-out');
    await expectCleared(auth);
    // and releasing it afterwards writes nothing back
    auth.releaseSessionEnd();
    await pauses();
    await expectCleared(auth);
    expect(auth.ending()).toBe(false);
  });

  it.each([{ name: 'given a me answer during the sign-out, then it is discarded' }])('$name', async () => {
    // given
    const auth = await signedIn();
    const { outcome, request } = await send(auth);
    void auth.confirm();
    await turn();
    const late = http.expectOne(ME);
    // when
    request.flush(null, { status: 204, statusText: 'x' });
    await outcome;
    late.flush(me);
    await settle();
    // then
    await expectCleared(auth);
  });

  it.each([{ name: 'given no sign-out is pending, then settling resolves at once' }])('$name', async () => {
    // given
    const auth = await signedIn();
    // when / then
    await expect(auth.settleSignOut()).resolves.toBeUndefined();
  });

  it.each([
    { name: 'given the logout answers 204', input: 204, output: 'unauthenticated' },
    { name: 'given the logout fails', input: 500, output: 'authenticated' },
  ])('$name, then settling resolves after its cleanup', async ({ input, output }) => {
    // given
    const auth = await signedIn();
    const { request } = await send(auth);
    let status: string | undefined;
    const settled = auth.settleSignOut().then(() => (status = auth.status()));
    await settle();
    expect(status).toBeUndefined();
    // when
    request.flush(null, { status: input, statusText: 'x' });
    await settled;
    // then
    expect(status).toBe(output);
    if (input === 204) expect(await db().meta.toArray()).toEqual([]);
  });

  it.each([
    { name: 'given rows of this account', input: 'u1', output: true },
    { name: 'given rows of another account only', input: 'u2', output: false },
  ])('$name, then the warning is needed: $output', async ({ input, output }) => {
    // given
    await db().meta.put({ key: 'user', value: { ...me, id: input } });
    await db().outbox.add({ id: '1', ownerId: 'u1' });
    const auth = TestBed.inject(Auth);
    await auth.restore();
    // when / then
    expect(await auth.signOutNeedsWarning()).toBe(output);
  });
});

// Where the offline identity comes from (FR-026, FR-035, Story 6 scenarios 4 and 5): the app's
// own saved copy, never a cached answer.
describe('Auth identity source', () => {
  const db = useFakeDb((options) => new SspcDb(options));
  const other = { id: 'u2', name: 'Outra pessoa', email: 'outra@example.com' };
  // Stands for anything a response body carries beyond the three saved fields.
  const MARKER = 'synthetic-marker';
  let connectivity: FakeConnectivity;
  let pause: FakeTypingPause;

  beforeEach(() => {
    connectivity = new FakeConnectivity();
    pause = new FakeTypingPause();
    localStorage.clear();
    start();
  });

  afterEach(() => TestBed.resetTestingModule());

  // A new app instance over the same device storage.
  function start(): void {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([
          { path: '', children: [] },
          { path: 'entrar', children: [] },
        ]),
        { provide: SSPC_DB, useFactory: db },
        { provide: Connectivity, useValue: connectivity },
        { provide: SecureContext, useValue: new FakeSecureContext() },
        { provide: TypingPause, useValue: pause },
        { provide: AUTH_CHANNEL, useValue: new FakeBroadcast<string>() },
      ],
    });
  }

  const settle = async () => {
    for (let i = 0; i < 30; i += 1) {
      pause.resolve();
      await turn();
    }
  };

  // Everything the app keeps in IndexedDB and Local Storage.
  async function stored() {
    const tables = await Promise.all(
      db().tables.map(async (table) => [table.name, await table.toArray()] as const),
    );
    return {
      ...Object.fromEntries(tables),
      local: Object.entries(localStorage),
    } as Record<string, unknown[]>;
  }

  async function signIn(person: typeof me): Promise<Auth> {
    const auth = TestBed.inject(Auth);
    const http = TestBed.inject(HttpTestingController);
    const result = auth.signIn(person.email, PASSWORD);
    await turn();
    http.expectOne(LOGIN).flush({ token: MARKER }, { status: 204, statusText: 'x' });
    await turn();
    http.expectOne(ME).flush({ ...person, token: MARKER, note: MARKER });
    await result;
    return auth;
  }

  async function signOut(auth: Auth): Promise<void> {
    const http = TestBed.inject(HttpTestingController);
    const outcome = auth.signOut();
    await settle();
    http.expectOne('/api/v1/auth/logout').flush(null, { status: 204, statusText: 'x' });
    await outcome;
  }

  async function reopenOffline(): Promise<Auth> {
    connectivity.setOnline(false);
    start();
    const auth = TestBed.inject(Auth);
    await auth.restore();
    return auth;
  }

  it.each([
    { name: 'given a saved identity, then it is the one shown', input: other, output: other },
    { name: 'given none saved, then nobody is signed in', input: null, output: null },
  ])('$name', async ({ input, output }) => {
    // given retained work and nothing else that names a person
    await db().outbox.add({ id: '1', ownerId: me.id });
    if (input) await db().meta.put({ key: 'user', value: input });
    // when
    const auth = await reopenOffline();
    // then
    expect(auth.user()).toEqual(output);
    expect(auth.status()).toBe(output ? 'authenticated' : 'unauthenticated');
    TestBed.inject(HttpTestingController).expectNone(ME);
  });

  it.each([{ name: 'given a sign-in, then only the three identity fields are kept from the answers' }])('$name', async () => {
    // given / when
    await signIn(me);
    // then
    const kept = await stored();
    expect(kept['meta']).toEqual([{ key: 'user', value: me }]);
    expect(kept['outbox']).toEqual([]);
    expect(JSON.stringify(kept)).not.toContain(MARKER);
    expect(JSON.stringify(kept)).not.toContain(PASSWORD.trim());
  });

  it.each([{ name: 'given a sign-out, then only the account reference stays on the retained work' }])('$name', async () => {
    // given
    const auth = await signIn(me);
    await db().outbox.add({ id: '1', ownerId: me.id });
    // when
    await signOut(auth);
    // then
    const kept = await stored();
    expect(kept['meta']).toEqual([]);
    expect(kept['outbox']).toEqual([{ id: '1', ownerId: me.id }]);
    for (const value of [me.name, me.email]) expect(JSON.stringify(kept)).not.toContain(value);
  });

  it.each([{ name: "given another person signed in after a sign-out, then offline shows only theirs" }])('$name', async () => {
    // given
    await signOut(await signIn(me));
    start();
    await signIn(other);
    // when
    const auth = await reopenOffline();
    // then
    expect(auth.user()).toEqual(other);
    expect(JSON.stringify(await stored())).not.toContain(me.email);
  });
});
