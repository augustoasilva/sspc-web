// Table-driven spec for what happens to a signed-in or guest view while the server, another view
// or failing storage changes who is signed in (FR-007, FR-019 to FR-026, FR-042).
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideHttpClient } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { useFakeDb } from '@sspc/testing/fake-db';
import {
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
import { Auth } from './auth';
import { AuthMeta, PREFILL_TTL_MS } from './auth-meta';

const LOGIN = '/api/v1/auth/login';
const LOGOUT = '/api/v1/auth/logout';
const ME = '/api/v1/me';
const first = { id: 'u1', name: 'Nome da pessoa', email: 'nome@example.com' };
const second = { id: 'u2', name: 'Outra pessoa', email: 'outra@example.com' };

declare function setImmediate(callback: () => void): void;
const turn = () => new Promise<void>((resolve) => setImmediate(resolve));
const settle = async () => {
  for (let i = 0; i < 30; i += 1) await turn();
};

const db = useFakeDb((options) => new SspcDb(options));
let pause: FakeTypingPause;
let connectivity: FakeConnectivity;

// A new injector over the same storage is a new launch of the app.
function launch() {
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
    ],
  });
  return {
    auth: TestBed.inject(Auth),
    meta: TestBed.inject(AuthMeta),
    work: TestBed.inject(UnsavedWork),
    router: TestBed.inject(Router),
    http: TestBed.inject(HttpTestingController),
  };
}

const saved = async (key: string) => (await db().meta.get(key))?.value;

async function pauses(): Promise<void> {
  for (let i = 0; i < 4; i += 1) {
    pause.resolve();
    await settle();
  }
}

beforeEach(() => {
  pause = new FakeTypingPause();
  connectivity = new FakeConnectivity();
});

afterEach(() => {
  TestBed.resetTestingModule();
  localStorage.clear();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

async function signedIn() {
  await db().meta.put({ key: 'user', value: first });
  const app = launch();
  await app.auth.restore();
  await app.router.navigateByUrl('/sobre');
  return app;
}

async function confirmAs(app: ReturnType<typeof launch>, user: typeof first) {
  void app.auth.confirm();
  await settle();
  app.http.expectOne(ME).flush(user);
  await settle();
}

describe('Auth when another account answers for the cookie', () => {
  // A field that saves its text as a row of whoever owns it when it is saved.
  function draft(app: ReturnType<typeof launch>, result: 'resolve' | 'reject') {
    const source = new FakeUnsavedSource(result);
    const flush = source.flush!;
    const owners: (string | undefined)[] = [];
    TestBed.runInInjectionContext(() =>
      app.work.register({
        dirty: source.dirty,
        flush: async () => {
          await flush();
          owners.push(app.auth.user()?.id);
        },
      }),
    );
    return { source, owners };
  }

  it.each([
    { name: 'given someone typing, then nothing changes hands before the pause', input: 'resolve' },
    { name: 'given a save that fails, then nothing changes hands', input: 'reject' },
  ] as const)('$name', async ({ input }) => {
    // given
    const app = await signedIn();
    const { source, owners } = draft(app, input);
    // when
    await confirmAs(app, second);
    if (input === 'reject') await pauses();
    // then
    expect(app.auth.user()).toEqual(first);
    expect(await saved('user')).toEqual(first);
    expect(app.auth.saveBlocked()).toBe(input === 'reject');
    expect(source.dirty()).toBe(true);
    // when
    source.flushResult = 'resolve';
    app.auth.retrySessionEnd();
    await pauses();
    // then
    expect(owners).toEqual([first.id]);
    expect(app.auth.user()).toEqual(second);
    expect(await saved('user')).toEqual(second);
    expect(app.auth.saveBlocked()).toBe(false);
  });

  it.each([{ name: 'given each account returns in turn, then every text is saved under its writer' }])('$name', async () => {
    // given
    const app = await signedIn();
    const { source, owners } = draft(app, 'resolve');
    await confirmAs(app, second);
    await pauses();
    source.dirty.set(true);
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(Date.now() + 60_000);
    // when
    await confirmAs(app, first);
    await pauses();
    // then
    expect(owners).toEqual([first.id, second.id]);
    expect(app.auth.user()).toEqual(first);
  });
});

describe('Auth when a background check signs a guest in', () => {
  async function guest(url: string) {
    const app = launch();
    await app.auth.restore();
    await app.router.navigateByUrl(url);
    return app;
  }

  it.each([
    {
      name: 'given sign-in is showing, then the guest leaves it for home',
      input: { url: '/entrar', returnTo: null },
      output: '/',
    },
    {
      name: 'given a screen was asked for, then the guest goes there',
      input: { url: '/entrar', returnTo: '/sobre' },
      output: '/sobre',
    },
    {
      name: 'given an unsafe saved destination, then the guest goes home',
      input: { url: '/entrar', returnTo: '//evil.example' },
      output: '/',
    },
  ])('$name', async ({ input, output }) => {
    // given
    if (input.returnTo) {
      await db().meta.put({ key: 'returnTo', value: { path: input.returnTo } });
    }
    const app = await guest(input.url);
    // when
    await confirmAs(app, first);
    // then
    expect(app.router.url).toBe(output);
    expect(app.auth.status()).toBe('authenticated');
    expect(await saved('returnTo')).toBeUndefined();
  });

  it.each([{ name: 'given a sign-in submitted after the check left, then the check changes nothing' }])('$name', async () => {
    // given
    const app = await guest('/entrar');
    void app.auth.confirm();
    await settle();
    const late = app.http.expectOne(ME);
    void app.auth.signIn(second.email, 'synthetic');
    await settle();
    // when
    late.flush(first);
    await settle();
    // then
    expect(app.auth.user()).toBeNull();
    expect(app.router.url).toBe('/entrar');
  });
});

describe('Auth identity requests', () => {
  it.each([
    { name: 'given sign-in', input: LOGIN },
    { name: 'given sign-out', input: LOGOUT },
    { name: 'given the identity', input: ME },
  ])('$name, then a redirect is refused', async ({ input }) => {
    // given
    const app = await signedIn();
    // when
    if (input === LOGIN) void app.auth.signIn(first.email, 'synthetic');
    else if (input === LOGOUT) void app.auth.signOut();
    else void app.auth.confirm();
    await pauses();
    // then
    expect(app.http.expectOne(input).request.redirect).toBe('error');
  });

  it.each([
    { name: 'given login answers 200', input: { login: 200, me: null } },
    { name: 'given login answers 202', input: { login: 202, me: null } },
    { name: 'given me answers 203', input: { login: 204, me: 203 } },
    { name: 'given me answers 206', input: { login: 204, me: 206 } },
  ])('$name, then no identity is established', async ({ input }) => {
    // given
    const app = launch();
    await app.auth.restore();
    const result = app.auth.signIn(first.email, 'synthetic');
    await settle();
    // when
    app.http.expectOne(LOGIN).flush(null, { status: input.login, statusText: 'x' });
    await settle();
    if (input.me) app.http.expectOne(ME).flush(first, { status: input.me, statusText: 'x' });
    // then
    expect(await result).toEqual({ outcome: 'unavailable' });
    expect(app.auth.status()).toBe('unauthenticated');
    expect(await saved('user')).toBeUndefined();
  });
});

describe('Auth when records cannot be deleted', () => {
  const refuseDeletes = () =>
    vi.spyOn(db().meta, 'delete').mockRejectedValue(new Error('storage failure'));

  async function signOut(app: ReturnType<typeof launch>) {
    const outcome = app.auth.signOut();
    await pauses();
    app.http.expectOne(LOGOUT).flush(null, { status: 204, statusText: 'x' });
    await settle();
    return outcome;
  }

  it.each([
    { name: 'given a sign-out', input: 'sign-out' },
    { name: 'given an ended session', input: 'session-end' },
  ])('$name, then an offline reopening shows nobody', async ({ input }) => {
    // given
    await db().outbox.add({ id: '1', ownerId: first.id });
    const app = await signedIn();
    const refused = refuseDeletes();
    // when
    if (input === 'sign-out') await signOut(app);
    else {
      void app.auth.sessionEnded();
      await pauses();
    }
    connectivity.setOnline(false);
    const reopened = launch();
    await reopened.auth.restore();
    // then
    expect(app.auth.status()).toBe('unauthenticated');
    expect(reopened.auth.status()).toBe('unauthenticated');
    expect(reopened.auth.user()).toBeNull();
    expect(await reopened.meta.readUser()).toBeNull();
    // when
    refused.mockRestore();
    await reopened.auth.refreshPrefill();
    // then
    expect(await saved('user')).toBeUndefined();
    expect(localStorage.length).toBe(0);
    expect(await db().outbox.count()).toBe(1);
  });

  it.each([{ name: 'given the prefill and path stay behind a sign-out, then neither comes back' }])('$name', async () => {
    // given
    const app = await signedIn();
    await app.meta.saveLastEmail(first.email);
    await app.meta.saveReturnTo('/sobre', first.id);
    refuseDeletes();
    // when
    await signOut(app);
    // then
    expect(await app.meta.readLastEmail()).toBeNull();
    expect(await app.meta.readReturnTo(first.id)).toBeNull();
    expect(await app.meta.nextExpiry()).toBeNull();
    expect(app.auth.prefillEmail()).toBeNull();
  });

  it.each([{ name: 'given the same person signs in again, then the new identity is not held back' }])('$name', async () => {
    // given
    const app = await signedIn();
    refuseDeletes();
    await app.meta.removeUser();
    // when
    await app.meta.saveUser(first);
    // then
    expect(await app.meta.readUser()).toEqual(first);
  });
});

describe('Auth recheck and start-up', () => {
  it.each([
    { name: 'given another view signed out', input: 'signed-out' },
    { name: 'given the 24 hours passed while suspended', input: 'expired' },
  ])('$name, then a guest keeps nothing of the ended session', async ({ input }) => {
    // given
    const app = await signedIn();
    void app.auth.sessionEnded();
    await pauses();
    expect(app.auth.prefillEmail()).toBe(first.email);
    if (input === 'signed-out') await db().meta.clear();
    else {
      vi.useFakeTimers({ toFake: ['Date'] });
      vi.setSystemTime(Date.now() + PREFILL_TTL_MS);
    }
    // when
    const safe = await app.auth.recheck();
    // then
    expect(safe).toBe(true);
    expect(app.auth.prefillEmail()).toBeNull();
    expect(app.auth.takeSessionEnded()).toBe(false);
  });

  it.each([{ name: 'given slow prefill reads, then a saved person is signed in without them' }])('$name', async () => {
    // given
    await db().meta.put({ key: 'user', value: first });
    const app = launch();
    vi.spyOn(app.meta, 'expireStale').mockReturnValue(new Promise<void>(() => undefined));
    // when
    await app.auth.restore();
    // then
    expect(app.auth.status()).toBe('authenticated');
  });
});
