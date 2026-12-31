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
const third = { id: 'u3', name: 'Terceira pessoa', email: 'terceira@example.com' };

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
    {
      name: 'given someone typing, when another account answers, then nothing changes hands before the pause',
      input: 'resolve',
      output: second,
    },
    {
      name: 'given a save that fails, when another account answers, then nothing changes hands',
      input: 'reject',
      output: second,
    },
  ] as const)('$name', async ({ input, output }) => {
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
    expect(app.auth.user()).toEqual(output);
    expect(await saved('user')).toEqual(output);
    expect(app.auth.saveBlocked()).toBe(false);
  });

  it.each([
    {
      name: 'given two accounts, when each returns in turn, then every text is saved under its writer',
      input: [second, first],
      output: [first.id, second.id],
    },
  ])('$name', async ({ input, output }) => {
    // given
    const app = await signedIn();
    const { source, owners } = draft(app, 'resolve');
    await confirmAs(app, input[0]);
    await pauses();
    source.dirty.set(true);
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(Date.now() + 60_000);
    // when
    await confirmAs(app, input[1]);
    await pauses();
    // then
    expect(owners).toEqual(output);
    expect(app.auth.user()).toEqual(input[1]);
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
      name: 'given sign-in is showing, when me answers, then the guest leaves it for home',
      input: { url: '/entrar', returnTo: null },
      output: '/',
    },
    {
      name: 'given a screen was asked for, when me answers, then the guest goes there',
      input: { url: '/entrar', returnTo: '/sobre' },
      output: '/sobre',
    },
    {
      name: 'given an unsafe saved destination, when me answers, then the guest goes home',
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

  it.each([
    {
      name: 'given a check already sent, when a sign-in is submitted before it answers, then the check changes nothing',
      input: '/entrar',
      output: { user: null, url: '/entrar' },
    },
  ])('$name', async ({ input, output }) => {
    // given
    const app = await guest(input);
    void app.auth.confirm();
    await settle();
    const late = app.http.expectOne(ME);
    void app.auth.signIn(second.email, 'synthetic');
    await settle();
    // when
    late.flush(first);
    await settle();
    // then
    expect(app.auth.user()).toBe(output.user);
    expect(app.router.url).toBe(output.url);
  });
});

describe('Auth identity requests', () => {
  it.each([
    { name: 'given sign-in', input: LOGIN, output: 'error' },
    { name: 'given sign-out', input: LOGOUT, output: 'error' },
    { name: 'given the identity', input: ME, output: 'error' },
  ])('$name, when it is requested, then a redirect is refused', async ({ input, output }) => {
    // given
    const app = await signedIn();
    // when
    if (input === LOGIN) void app.auth.signIn(first.email, 'synthetic');
    else if (input === LOGOUT) void app.auth.signOut();
    else void app.auth.confirm();
    await pauses();
    // then
    expect(app.http.expectOne(input).request.redirect).toBe(output);
  });

  it.each([
    {
      name: 'given login answers 200',
      input: { login: 200, me: null },
      output: { outcome: 'unavailable' },
    },
    {
      name: 'given login answers 202',
      input: { login: 202, me: null },
      output: { outcome: 'unavailable' },
    },
    {
      name: 'given me answers 203',
      input: { login: 204, me: 203 },
      output: { outcome: 'unavailable' },
    },
    {
      name: 'given me answers 206',
      input: { login: 204, me: 206 },
      output: { outcome: 'unavailable' },
    },
  ])('$name, when signing in, then no identity is established', async ({ input, output }) => {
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
    expect(await result).toEqual(output);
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
    { name: 'given a sign-out', input: 'sign-out', output: 'unauthenticated' },
    { name: 'given an ended session', input: 'session-end', output: 'unauthenticated' },
  ])(
    '$name, when records cannot be deleted, then an offline reopening shows nobody',
    async ({ input, output }) => {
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
      expect(app.auth.status()).toBe(output);
      expect(reopened.auth.status()).toBe(output);
      expect(reopened.auth.user()).toBeNull();
      expect(await reopened.meta.readUser()).toBeNull();
      // when
      refused.mockRestore();
      await reopened.auth.refreshPrefill();
      // then
      expect(await saved('user')).toBeUndefined();
      expect(localStorage.length).toBe(0);
      expect(await db().outbox.count()).toBe(1);
    },
  );

  it.each([
    {
      name: 'given a prefill and path that cannot be deleted, when signing out, then neither comes back',
      input: '/sobre',
      output: null,
    },
  ])('$name', async ({ input, output }) => {
    // given
    const app = await signedIn();
    await app.meta.saveLastEmail(first.email);
    await app.meta.saveReturnTo(input, first.id);
    refuseDeletes();
    // when
    await signOut(app);
    // then
    expect(await app.meta.readLastEmail()).toBe(output);
    expect(await app.meta.readReturnTo(first.id)).toBe(output);
    expect(await app.meta.nextExpiry()).toBe(output);
    expect(app.auth.prefillEmail()).toBe(output);
  });

  it.each([
    {
      name: 'given a removal that failed, when the same person signs in again, then the new identity is not held back',
      input: first,
      output: first,
    },
  ])('$name', async ({ input, output }) => {
    // given
    const app = await signedIn();
    refuseDeletes();
    await app.meta.removeUser();
    // when
    await app.meta.saveUser(input);
    // then
    expect(await app.meta.readUser()).toEqual(output);
  });
});

describe('Auth recheck and start-up', () => {
  it.each([
    { name: 'given another view signed out', input: 'signed-out', output: true },
    { name: 'given the 24 hours passed while suspended', input: 'expired', output: true },
  ])(
    '$name, when the page is rechecked, then a guest keeps nothing of the ended session',
    async ({ input, output }) => {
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
      expect(safe).toBe(output);
      expect(app.auth.prefillEmail()).toBeNull();
      expect(app.auth.takeSessionEnded()).toBe(false);
    },
  );

  it.each([
    {
      name: 'given slow prefill reads, when a saved person opens the app, then they are signed in without waiting',
      input: first,
      output: 'authenticated',
    },
  ])('$name', async ({ input, output }) => {
    // given
    await db().meta.put({ key: 'user', value: input });
    const app = launch();
    vi.spyOn(app.meta, 'expireStale').mockReturnValue(new Promise<void>(() => undefined));
    // when
    await app.auth.restore();
    // then
    expect(app.auth.status()).toBe(output);
  });
});

// A field whose save records who was signed in when it ran.
function ownedDraft(app: ReturnType<typeof launch>, result: 'resolve' | 'reject') {
  const source = new FakeUnsavedSource(result);
  const flush = source.flush!;
  const owners: (string | undefined)[] = [];
  source.dirty.set(false);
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

describe('Auth when text is typed during a sign-out', () => {
  it.each([
    {
      name: 'given a delayed logout, when text typed meanwhile can be saved, then it is saved and sign-in shows',
      input: 'resolve' as const,
      output: { blocked: false },
    },
    {
      name: 'given a delayed logout, when the final save fails, then the text waits for a retry without a second logout',
      input: 'reject' as const,
      output: { blocked: true },
    },
  ])('$name', async ({ input, output }) => {
    // given
    const app = await signedIn();
    const { source, owners } = ownedDraft(app, input);
    const outcome = app.auth.signOut();
    await pauses();
    const logout = app.http.expectOne(LOGOUT);
    source.dirty.set(true);
    // when
    logout.flush(null, { status: 204, statusText: 'x' });
    await pauses();
    // then
    expect(await saved('user')).toBeUndefined();
    expect(await saved('lastEmail')).toBeUndefined();
    expect(app.auth.saveBlocked()).toBe(output.blocked);
    if (output.blocked) {
      expect(app.auth.ending()).toBe(true);
      expect(app.auth.user()).toEqual(first);
      expect(app.router.url).toBe('/sobre');
      expect(source.dirty()).toBe(true);
      // when
      source.flushResult = 'resolve';
      app.auth.retrySessionEnd();
      await pauses();
      app.http.expectNone(LOGOUT);
    }
    expect(await outcome).toBe('signed-out');
    expect(owners).toEqual([first.id]);
    expect(app.router.url).toBe('/entrar');
    expect(app.auth.user()).toBeNull();
    expect(app.auth.saveBlocked()).toBe(false);
    expect(app.auth.ending()).toBe(false);
  });
});

describe('Auth when another view changes things while a transition waits', () => {
  it.each([
    {
      name: 'given a switch waiting, when another view signs out, then nothing is written back',
      input: { start: 'switch', meanwhile: null, broadcast: true },
      output: { user: null as typeof first | null, url: '/entrar' },
    },
    {
      name: 'given a switch waiting, when a newer account is saved, then that account is shown',
      input: { start: 'switch', meanwhile: third, broadcast: false },
      output: { user: third, url: '/sobre' },
    },
    {
      name: 'given a switch waiting, when a sign-out and a new sign-in happen elsewhere, then the old answer is dropped',
      input: { start: 'switch', meanwhile: first, broadcast: true },
      output: { user: first, url: '/sobre' },
    },
    {
      name: 'given a leave for another account waiting, when another view signs out, then sign-in shows',
      input: { start: 'leave', meanwhile: null, broadcast: true },
      output: { user: null, url: '/entrar' },
    },
    {
      name: 'given a leave for another account waiting, when a newer account is saved, then that account is shown',
      input: { start: 'leave', meanwhile: third, broadcast: false },
      output: { user: third, url: '/sobre' },
    },
  ])('$name', async ({ input, output }) => {
    // given
    const app = await signedIn();
    const { source, owners } = ownedDraft(app, 'reject');
    source.dirty.set(true);
    if (input.start === 'switch') await confirmAs(app, second);
    else {
      await db().meta.put({ key: 'user', value: second });
      void app.auth.recheck();
    }
    await pauses();
    expect(app.auth.saveBlocked()).toBe(true);
    // when
    if (input.meanwhile) await db().meta.put({ key: 'user', value: input.meanwhile });
    else await db().meta.delete('user');
    if (input.broadcast) app.auth.noteSignOutElsewhere();
    source.flushResult = 'resolve';
    app.auth.retrySessionEnd();
    await pauses();
    // then
    expect(owners).toEqual([first.id]);
    expect(app.auth.user()).toEqual(output.user);
    expect(await saved('user')).toEqual(output.user ?? undefined);
    expect(app.router.url).toBe(output.url);
  });
});

describe('Auth when the app opens on sign-in with nothing saved', () => {
  it.each([
    {
      name: 'given a good cookie, when the screen shows, then the person leaves sign-in',
      input: { online: true, status: 200 },
      output: { requests: 1, url: '/', status: 'authenticated' },
    },
    {
      name: 'given no session, when the screen shows, then sign-in stays',
      input: { online: true, status: 401 },
      output: { requests: 1, url: '/entrar', status: 'unauthenticated' },
    },
    {
      name: 'given no network, when the screen shows, then nothing is asked',
      input: { online: false, status: 200 },
      output: { requests: 0, url: '/entrar', status: 'unauthenticated' },
    },
  ])('$name', async ({ input, output }) => {
    // given
    connectivity.setOnline(input.online);
    const app = launch();
    await app.auth.restore();
    await app.router.navigateByUrl('/entrar');
    // when
    app.auth.startConfirming();
    await settle();
    const requests = app.http.match(ME);
    for (const request of requests) {
      request.flush(input.status === 200 ? first : null, { status: input.status, statusText: 'x' });
    }
    await settle();
    // then
    expect(requests).toHaveLength(output.requests);
    expect(app.router.url).toBe(output.url);
    expect(app.auth.status()).toBe(output.status);
  });
});

describe('Auth with a saved identity that names no account', () => {
  it.each([
    {
      name: 'given an empty stored id offline, when the app opens, then nobody is shown and no owner is set',
      input: { ...first, id: '' },
      output: { status: 'unauthenticated', owners: [] as string[] },
    },
  ])('$name', async ({ input, output }) => {
    // given
    connectivity.setOnline(false);
    await db().meta.put({ key: 'user', value: input });
    const app = launch();
    const owner = vi.spyOn(app.work, 'setOwner');
    // when
    await app.auth.restore();
    // then
    expect(app.auth.status()).toBe(output.status);
    expect(app.auth.user()).toBeNull();
    expect(owner.mock.calls.map(([id]) => id)).toEqual(output.owners);
  });
});

describe('Auth when another view signs out while the identity is being asked for', () => {
  // What the other view does: it removes the saved copy, then says so.
  async function signOutElsewhere(app: ReturnType<typeof launch>) {
    await db().meta.clear();
    app.auth.noteSignOutElsewhere();
    await app.auth.recheck();
  }

  it.each([
    {
      name: 'given a guest answer still on its way, when another view signs out, then the late answer signs nobody in',
      input: first,
      output: { status: 'unauthenticated', url: '/entrar', saved: undefined },
    },
  ])('$name', async ({ input, output }) => {
    // given
    const app = launch();
    await app.auth.restore();
    await app.router.navigateByUrl('/entrar');
    app.auth.startConfirming();
    await settle();
    const request = app.http.expectOne(ME);
    // when
    await signOutElsewhere(app);
    request.flush(input);
    await settle();
    // then
    expect(app.auth.status()).toBe(output.status);
    expect(app.router.url).toBe(output.url);
    expect(await saved('user')).toEqual(output.saved);
  });

  it.each([
    {
      name: 'given a post-login answer still on its way, when another view signs out, then it is refused and a new sign-in works',
      input: first,
      output: { late: 'unavailable', next: 'ok' },
    },
  ])('$name', async ({ input, output }) => {
    // given
    const app = launch();
    await app.auth.restore();
    await app.router.navigateByUrl('/entrar');
    const signIn = async () => {
      const result = app.auth.signIn(input.email, 'senha-de-teste');
      await settle();
      app.http.expectOne(LOGIN).flush(null, { status: 204, statusText: 'x' });
      await settle();
      return { result, request: app.http.expectOne(ME) };
    };
    const late = await signIn();
    // when
    await signOutElsewhere(app);
    late.request.flush(input);
    // then
    expect((await late.result).outcome).toBe(output.late);
    expect(app.auth.user()).toBeNull();
    expect(await saved('user')).toBeUndefined();
    // when
    const next = await signIn();
    next.request.flush(input);
    // then
    expect((await next.result).outcome).toBe(output.next);
    expect(app.auth.user()).toEqual(input);
  });

  it.each([
    {
      name: 'given an identity being written, when another view signs out during the write, then nothing of it stays',
      input: { ...first, name: 'Nome novo' },
      output: { status: 'unauthenticated', saved: undefined },
    },
  ])('$name', async ({ input, output }) => {
    // given
    const app = await signedIn();
    const save = app.meta.saveUser.bind(app.meta);
    let release = () => undefined as void;
    const gate = new Promise<void>((resolve) => (release = resolve));
    vi.spyOn(app.meta, 'saveUser').mockImplementation(async (user) => {
      await gate;
      return save(user);
    });
    void app.auth.confirm();
    await settle();
    app.http.expectOne(ME).flush(input);
    await settle();
    // when
    await db().meta.clear();
    app.auth.noteSignOutElsewhere();
    const checked = app.auth.recheck();
    await settle();
    release();
    await pauses();
    await checked;
    // then
    expect(app.auth.status()).toBe(output.status);
    expect(await saved('user')).toEqual(output.saved);
  });

  it.each([
    {
      name: 'given an unchanged identity still on its way, when another view signs out, then it confirms nothing',
      input: first,
      output: false,
    },
  ])('$name', async ({ input, output }) => {
    // given
    const app = await signedIn();
    void app.auth.confirm();
    await settle();
    const request = app.http.expectOne(ME);
    // when
    app.auth.noteSignOutElsewhere();
    request.flush(input);
    await settle();
    // then
    expect(app.auth.confirmed()).toBe(output);
  });
});

describe('Auth when an obsolete sign-in is undone after someone newer has signed in', () => {
  it.each([
    {
      name: 'given arrival cleanup delayed, when a sign-out and another account follow, then the newer account survives',
      input: { delayed: 'removeReturnTo', newer: second },
      output: second,
    },
    {
      name: 'given arrival cleanup delayed, when a sign-out and the same account follow, then the newer sign-in survives',
      input: { delayed: 'removeReturnTo', newer: first },
      output: first,
    },
    {
      name: 'given the identity write slow to report, when a sign-out and another account follow, then the newer account survives',
      input: { delayed: 'saveUser', newer: second },
      output: second,
    },
  ] as const)('$name', async ({ input, output }) => {
    // given
    const app = launch();
    await app.auth.restore();
    await app.router.navigateByUrl('/entrar');
    let release = () => undefined as void;
    const gate = new Promise<void>((resolve) => (release = resolve));
    if (input.delayed === 'saveUser') {
      const save = app.meta.saveUser.bind(app.meta);
      vi.spyOn(app.meta, 'saveUser').mockImplementationOnce(async (user) => {
        const written = await save(user);
        await gate;
        return written;
      });
    } else {
      const remove = app.meta.removeReturnTo.bind(app.meta);
      vi.spyOn(app.meta, 'removeReturnTo').mockImplementationOnce(async () => {
        await gate;
        await remove();
      });
    }
    const result = app.auth.signIn(first.email, 'senha-de-teste');
    await settle();
    app.http.expectOne(LOGIN).flush(null, { status: 204, statusText: 'x' });
    await settle();
    app.http.expectOne(ME).flush(first);
    await settle();
    // when
    await db().meta.clear();
    app.auth.noteSignOutElsewhere();
    await app.meta.saveUser(input.newer);
    release();
    // then
    expect((await result).outcome).toBe('unavailable');
    expect(app.auth.user()).toBeNull();
    // when the app is opened again with no network
    connectivity.setOnline(false);
    const reopened = launch();
    await reopened.auth.restore();
    // then
    expect(reopened.auth.user()).toEqual(output);
  });
});

describe('Auth when the session ends and time passes between the two writes', () => {
  it.each([
    {
      name: 'given a slow write, when the session ends, then the email and the screen expire together and Início is next',
      input: 5_000,
      output: { returnTo: null, lastEmail: null },
    },
  ])('$name', async ({ input, output }) => {
    // given
    vi.useFakeTimers({ toFake: ['Date'] });
    const start = Date.now();
    const app = await signedIn();
    const saveEmail = app.meta.saveLastEmail.bind(app.meta);
    vi.spyOn(app.meta, 'saveLastEmail').mockImplementation(async (email, expiresAt) => {
      await saveEmail(email, expiresAt);
      vi.setSystemTime(Date.now() + input);
    });
    // when
    void app.auth.sessionEnded();
    await pauses();
    // then
    const kept = [await saved('lastEmail'), await saved('returnTo')] as { expiresAt: number }[];
    expect(kept.map((record) => record.expiresAt)).toEqual([
      start + PREFILL_TTL_MS,
      start + PREFILL_TTL_MS,
    ]);
    // when the deadline is reached
    vi.setSystemTime(start + PREFILL_TTL_MS);
    const result = app.auth.signIn(first.email, 'senha-de-teste');
    await settle();
    app.http.expectOne(LOGIN).flush(null, { status: 204, statusText: 'x' });
    await settle();
    app.http.expectOne(ME).flush(first);
    // then
    expect(await result).toEqual({ outcome: 'ok', returnTo: output.returnTo });
    expect(await saved('lastEmail')).toEqual(output.lastEmail ?? undefined);
  });
});
