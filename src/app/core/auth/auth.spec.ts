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
