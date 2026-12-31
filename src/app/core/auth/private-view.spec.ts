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
import { PrivateView, RECHECK_RETRY_MS, VEILED_CLASS } from './private-view';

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
    document.documentElement.classList.remove(VEILED_CLASS);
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

  it.each([{ name: 'given another view signs out, then this one clears and shows sign-in' }])('$name', async () => {
    // given
    const { auth, router } = await open();
    await signedOutElsewhere();
    // when
    channel.receive('signed-out');
    await settle();
    // then
    expect(auth.status()).toBe('unauthenticated');
    expect(auth.user()).toBeNull();
    expect(router.url).toBe('/entrar');
  });

  it.each([{ name: 'given a message while the saved identity is still there, then nothing changes' }])('$name', async () => {
    // given
    const { auth, router } = await open();
    // when
    channel.receive('signed-out');
    await settle();
    // then
    expect(auth.status()).toBe('authenticated');
    expect(router.url).toBe('/sobre');
  });

  it.each([{ name: 'given unsaved text in this view, then it is saved before the view is cleared' }])('$name', async () => {
    // given
    const { auth } = await open();
    const source = new FakeUnsavedSource('reject');
    TestBed.runInInjectionContext(() => TestBed.inject(UnsavedWork).register(source));
    await signedOutElsewhere();
    // when
    channel.receive('signed-out');
    await settle();
    // then
    expect(auth.status()).toBe('authenticated');
    expect(auth.saveBlocked()).toBe(true);
    // when
    source.flushResult = 'resolve';
    auth.retrySessionEnd();
    await settle();
    // then
    expect(auth.status()).toBe('unauthenticated');
    expect(source.dirty()).toBe(false);
  });

  it.each([{ name: 'given the page is about to freeze, then private content is hidden' }])('$name', async () => {
    // given
    await open();
    // when
    page('pagehide', true);
    // then
    expect(veiled()).toBe(true);
  });

  it.each([
    {
      name: 'given a restored page still signed in, then it is shown again',
      input: { signOut: false, persisted: true },
      output: { url: '/sobre', status: 'authenticated' },
    },
    {
      name: 'given a restored page after sign-out, then sign-in shows before anything private',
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

  it.each([{ name: 'given a restored page whose identity cannot be read, then it stays covered until it can' }])('$name', async () => {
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
    await vi.advanceTimersByTimeAsync(RECHECK_RETRY_MS);
    await settle();
    // then
    expect(veiled()).toBe(false);
    expect(router.url).toBe('/sobre');
    vi.useRealTimers();
  });

  it.each([{ name: 'given a restored page while a sign-out elsewhere is still ending, then it stays covered' }])('$name', async () => {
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
    channel.receive('signed-out');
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
    expect(router.url).toBe('/entrar');
  });

  it.each([{ name: 'given a first pageshow, then nothing is hidden or rechecked' }])('$name', async () => {
    // given
    const { router } = await open();
    // when
    page('pageshow', false);
    await settle();
    // then
    expect(veiled()).toBe(false);
    expect(router.url).toBe('/sobre');
  });

  it.each([{ name: 'given a signed-out person, when going back to a private screen, then sign-in shows' }])('$name', async () => {
    // given
    const { router } = await open();
    await signedOutElsewhere();
    channel.receive('signed-out');
    await settle();
    // The guard would otherwise wait for `/me` once.
    connectivity.setOnline(false);
    // when
    await router.navigateByUrl('/sobre');
    // then
    expect(router.url).toBe('/entrar');
  });

  it.each([
    { name: 'given a reopening online, then sign-in shows', input: true },
    { name: 'given a reopening offline, then sign-in shows', input: false },
  ])('$name', async ({ input }) => {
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
    expect(router.url).toBe('/entrar');
    expect(auth.user()).toBeNull();
  });
});
