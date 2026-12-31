// Table-driven spec for PrivateView (FR-026): what another open view, a restored page or the
// back gesture may show once the person has signed out.
import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Router, provideRouter } from '@angular/router';
import { useFakeDb } from '@sspc/testing/fake-db';
import {
  FakeBroadcast,
  FakeConnectivity,
  FakeSecureContext,
  FakeUnsavedSource,
} from '@sspc/testing/fakes';
import { Connectivity } from '../connectivity';
import { SSPC_DB, SspcDb } from '../db/sspc-db';
import { SecureContext } from '../secure-context';
import { UnsavedWork } from '../unsaved-work';
import { Auth } from './auth';
import { AUTH_CHANNEL } from './auth-channel';
import { authGuard, guestGuard } from './auth-guard';
import { AuthMeta } from './auth-meta';
import { PrivateView, RECHECK_RETRY_MS, RECOVERY_CLASS, VEILED_CLASS } from './private-view';

declare function setImmediate(callback: () => void): void;
const turn = () => new Promise<void>((resolve) => setImmediate(resolve));

const me = { id: 'u1', name: 'Nome da pessoa', email: 'nome@example.com' };

describe('PrivateView', () => {
  const db = useFakeDb((options) => new SspcDb(options));
  let channel: FakeBroadcast<string>;
  let connectivity: FakeConnectivity;

  beforeEach(() => {
    channel = new FakeBroadcast<string>();
    connectivity = new FakeConnectivity();
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([
          { path: '', canActivate: [authGuard], children: [] },
          { path: 'sobre', canActivate: [authGuard], children: [] },
          { path: 'entrar', canActivate: [guestGuard], children: [] },
        ]),
        { provide: SSPC_DB, useFactory: db },
        { provide: Connectivity, useValue: connectivity },
        { provide: SecureContext, useValue: new FakeSecureContext() },
        { provide: AUTH_CHANNEL, useValue: channel },
      ],
    });
  });

  afterEach(() => {
    TestBed.resetTestingModule();
    document.documentElement.classList.remove(VEILED_CLASS, RECOVERY_CLASS);
    vi.useRealTimers();
  });

  const settle = async () => {
    for (let i = 0; i < 30; i += 1) await turn();
  };
  const veiled = () => document.documentElement.classList.contains(VEILED_CLASS);
  const page = (type: 'pageshow' | 'pagehide', persisted: boolean) => {
    const event = new Event(type);
    Object.defineProperty(event, 'persisted', { value: persisted });
    window.dispatchEvent(event);
  };

  async function open(signedIn = true) {
    if (signedIn) await db().meta.put({ key: 'user', value: me });
    const auth = TestBed.inject(Auth);
    TestBed.inject(PrivateView);
    const router = TestBed.inject(Router);
    await auth.restore();
    await router.navigateByUrl('/sobre');
    return { auth, router };
  }

  // What a sign-out in another view leaves in the shared storage.
  const signedOutElsewhere = () => db().meta.clear();

  it.each([
    {
      name: 'given another view signs out, when its message arrives, then this one clears and shows sign-in',
      input: 'signed-out',
      output: { status: 'unauthenticated', url: '/entrar' },
    },
  ])('$name', async ({ input, output }) => {
    // given
    const { auth, router } = await open();
    await signedOutElsewhere();
    // when
    channel.receive(input);
    await settle();
    // then
    expect(auth.status()).toBe(output.status);
    expect(auth.user()).toBeNull();
    expect(router.url).toBe(output.url);
  });

  it.each([
    {
      name: 'given the saved identity is still there, when a message arrives, then nothing changes',
      input: 'signed-out',
      output: { status: 'authenticated', url: '/sobre' },
    },
  ])('$name', async ({ input, output }) => {
    // given
    const { auth, router } = await open();
    // when
    channel.receive(input);
    await settle();
    // then
    expect(auth.status()).toBe(output.status);
    expect(router.url).toBe(output.url);
  });

  it.each([
    {
      name: 'given unsaved text, when another view signs out, then it is saved before this view is cleared',
      input: 'reject' as const,
      output: { blocked: true, status: 'unauthenticated' },
    },
  ])('$name', async ({ input, output }) => {
    // given
    const { auth } = await open();
    const source = new FakeUnsavedSource(input);
    TestBed.runInInjectionContext(() => TestBed.inject(UnsavedWork).register(source));
    await signedOutElsewhere();
    // when
    channel.receive('signed-out');
    await settle();
    // then
    expect(auth.status()).toBe('authenticated');
    expect(auth.saveBlocked()).toBe(output.blocked);
    // when
    source.flushResult = 'resolve';
    auth.retrySessionEnd();
    await settle();
    // then
    expect(auth.status()).toBe(output.status);
    expect(source.dirty()).toBe(false);
  });

  it.each([
    {
      name: 'given a signed-in view, when the page is about to freeze, then private content is hidden',
      input: 'pagehide' as const,
      output: true,
    },
  ])('$name', async ({ input, output }) => {
    // given
    await open();
    // when
    page(input, true);
    // then
    expect(veiled()).toBe(output);
  });

  it.each([
    {
      name: 'given a restored page still signed in, when the page is restored, then it is shown again',
      input: { signOut: false, persisted: true },
      output: { url: '/sobre', status: 'authenticated' },
    },
    {
      name: 'given a restored page after sign-out, when the page is restored, then sign-in shows before anything private',
      input: { signOut: true, persisted: true },
      output: { url: '/entrar', status: 'unauthenticated' },
    },
  ])('$name', async ({ input, output }) => {
    // given
    const { auth, router } = await open();
    page('pagehide', true);
    if (input.signOut) await signedOutElsewhere();
    // when
    page('pageshow', input.persisted);
    expect(veiled()).toBe(true);
    await settle();
    // then
    expect(veiled()).toBe(false);
    expect(router.url).toBe(output.url);
    expect(auth.status()).toBe(output.status);
  });

  it.each([
    {
      name: 'given an unreadable identity, when the page is restored, then it stays covered until it can be read',
      input: RECHECK_RETRY_MS,
      output: '/sobre',
    },
  ])('$name', async ({ input, output }) => {
    // given
    const { router } = await open();
    const read = vi.spyOn(TestBed.inject(AuthMeta), 'readUser').mockRejectedValue(new Error('x'));
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    page('pagehide', true);
    // when
    page('pageshow', true);
    await settle();
    // then
    expect(veiled()).toBe(true);
    // when
    read.mockRestore();
    await vi.advanceTimersByTimeAsync(input);
    await settle();
    // then
    expect(veiled()).toBe(false);
    expect(router.url).toBe(output);
  });

  it.each([
    {
      name: 'given a sign-out elsewhere still ending, when the page is restored, then it stays covered',
      input: 'signed-out',
      output: '/entrar',
    },
  ])('$name', async ({ input, output }) => {
    // given
    const { auth, router } = await open();
    const source = new FakeUnsavedSource('resolve');
    let finish = () => undefined as void;
    TestBed.runInInjectionContext(() =>
      TestBed.inject(UnsavedWork).register({
        dirty: source.dirty,
        flush: () =>
          new Promise<void>((resolve) => {
            finish = () => {
              source.dirty.set(false);
              resolve();
            };
          }),
      }),
    );
    await signedOutElsewhere();
    channel.receive(input);
    await settle();
    page('pagehide', true);
    // when
    page('pageshow', true);
    await settle();
    // then
    expect(auth.ending()).toBe(true);
    expect(veiled()).toBe(true);
    // when
    finish();
    await settle();
    // then
    expect(veiled()).toBe(false);
    expect(router.url).toBe(output);
  });

  it.each([
    {
      name: 'given a first page show, when it is not a restore, then nothing is hidden or rechecked',
      input: false,
      output: { veiled: false, url: '/sobre' },
    },
  ])('$name', async ({ input, output }) => {
    // given
    const { router } = await open();
    // when
    page('pageshow', input);
    await settle();
    // then
    expect(veiled()).toBe(output.veiled);
    expect(router.url).toBe(output.url);
  });

  it.each([
    {
      name: 'given a signed-out person, when going back to a private screen, then sign-in shows',
      input: '/sobre',
      output: '/entrar',
    },
  ])('$name', async ({ input, output }) => {
    // given
    const { router } = await open();
    await signedOutElsewhere();
    channel.receive('signed-out');
    await settle();
    // The guard would otherwise wait for `/me` once.
    connectivity.setOnline(false);
    // when
    await router.navigateByUrl(input);
    // then
    expect(router.url).toBe(output);
  });

  it.each([
    {
      name: 'given a reopening online, when opening a private screen, then sign-in shows',
      input: true,
      output: '/entrar',
    },
    {
      name: 'given a reopening offline, when opening a private screen, then sign-in shows',
      input: false,
      output: '/entrar',
    },
  ])('$name', async ({ input, output }) => {
    // given
    connectivity.setOnline(input);
    const auth = TestBed.inject(Auth);
    const router = TestBed.inject(Router);
    await auth.restore();
    // when
    const navigation = router.navigateByUrl('/sobre');
    await settle();
    if (input) {
      TestBed.inject(HttpTestingController)
        .expectOne('/api/v1/me')
        .flush(null, { status: 401, statusText: 'x' });
    }
    await navigation;
    // then
    expect(router.url).toBe(output);
    expect(auth.user()).toBeNull();
  });

  it.each([
    {
      name: 'given a sign-out elsewhere, when the identity cannot be read, then the view is covered until it can',
      input: true,
      output: { url: '/entrar', status: 'unauthenticated' },
    },
    {
      name: 'given a message while signed in, when the identity cannot be read, then the view is covered and then shown',
      input: false,
      output: { url: '/sobre', status: 'authenticated' },
    },
  ])('$name', async ({ input, output }) => {
    // given
    const { auth, router } = await open();
    if (input) await signedOutElsewhere();
    const read = vi.spyOn(TestBed.inject(AuthMeta), 'readUser').mockRejectedValue(new Error('x'));
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    // when
    channel.receive('signed-out');
    await settle();
    // then
    expect(veiled()).toBe(true);
    // when
    read.mockRestore();
    await vi.advanceTimersByTimeAsync(RECHECK_RETRY_MS);
    await settle();
    // then
    expect(veiled()).toBe(false);
    expect(router.url).toBe(output.url);
    expect(auth.status()).toBe(output.status);
  });

  it.each([
    {
      name: 'given a restored page after sign-out, when its draft cannot be saved, then it stays covered with the retry reachable',
      input: 'reject' as const,
      output: { url: '/entrar', status: 'unauthenticated' },
    },
  ])('$name', async ({ input, output }) => {
    // given
    const { auth, router } = await open();
    const source = new FakeUnsavedSource(input);
    TestBed.runInInjectionContext(() => TestBed.inject(UnsavedWork).register(source));
    page('pagehide', true);
    await signedOutElsewhere();
    // when
    page('pageshow', true);
    await settle();
    TestBed.tick();
    // then
    expect(auth.saveBlocked()).toBe(true);
    expect(veiled()).toBe(true);
    expect(document.documentElement.classList.contains(RECOVERY_CLASS)).toBe(true);
    // when
    source.flushResult = 'resolve';
    auth.retrySessionEnd();
    await settle();
    TestBed.tick();
    // then
    expect(veiled()).toBe(false);
    expect(document.documentElement.classList.contains(RECOVERY_CLASS)).toBe(false);
    expect(router.url).toBe(output.url);
    expect(auth.status()).toBe(output.status);
  });

  it.each([
    {
      name: 'given an active view with a save pending, when another view signs out, then it is covered at once and until sign-in shows',
      input: 'signed-out',
      output: { url: '/entrar', status: 'unauthenticated' },
    },
  ])('$name', async ({ input, output }) => {
    // given
    const { auth, router } = await open();
    const source = new FakeUnsavedSource('resolve');
    let finish = () => undefined as void;
    TestBed.runInInjectionContext(() =>
      TestBed.inject(UnsavedWork).register({
        dirty: source.dirty,
        flush: () =>
          new Promise<void>((resolve) => {
            finish = () => {
              source.dirty.set(false);
              resolve();
            };
          }),
      }),
    );
    await signedOutElsewhere();
    // when
    channel.receive(input);
    // then
    expect(veiled()).toBe(true);
    await settle();
    expect(veiled()).toBe(true);
    // when
    finish();
    await settle();
    // then
    expect(veiled()).toBe(false);
    expect(router.url).toBe(output.url);
    expect(auth.status()).toBe(output.status);
  });

  it.each([
    {
      name: 'given an active view whose save fails, when another view signs out, then it stays covered with the retry reachable',
      input: 'reject' as const,
      output: { url: '/entrar', status: 'unauthenticated' },
    },
  ])('$name', async ({ input, output }) => {
    // given
    const { auth, router } = await open();
    const source = new FakeUnsavedSource(input);
    TestBed.runInInjectionContext(() => TestBed.inject(UnsavedWork).register(source));
    await signedOutElsewhere();
    // when
    channel.receive('signed-out');
    await settle();
    TestBed.tick();
    // then
    expect(veiled()).toBe(true);
    expect(document.documentElement.classList.contains(RECOVERY_CLASS)).toBe(true);
    // when
    source.flushResult = 'resolve';
    auth.retrySessionEnd();
    await settle();
    // then
    expect(veiled()).toBe(false);
    expect(router.url).toBe(output.url);
    expect(auth.status()).toBe(output.status);
  });
});
