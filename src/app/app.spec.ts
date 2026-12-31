import { expectNoA11yViolations } from '@sspc/testing/a11y';
// Table-driven shell spec (T047): connection chip, title and back control per route,
// and tab navigation through the router.
import { computed, signal } from '@angular/core';
import { HttpInterceptorFn, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { SwUpdate } from '@angular/service-worker';
import { AppUpdate, RELOAD_PAGE, UpdateState } from './core/app-update';
import { BannerHarness } from './ui/banner/banner.harness';
import { UnsavedWork } from './core/unsaved-work';
import { useFakeDb } from '@sspc/testing/fake-db';
import { FakeAuth, FakeConnectivity, FakeSecureContext, FakeSwUpdate } from '@sspc/testing/fakes';
import { Connectivity } from './core/connectivity';
import { SSPC_DB, SspcDb } from './core/db/sspc-db';
import { SecureContext } from './core/secure-context';
import { Auth, AuthStatus } from './core/auth/auth';
import { provideLocationMocks } from '@angular/common/testing';
import { Router, provideRouter } from '@angular/router';
import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import { App } from './app';
import { authInterceptor } from './core/auth/auth-interceptor';
import { routes } from './app.routes';
import { AppBarHarness } from './ui/app-bar/app-bar.harness';
import { TabBarHarness } from './ui/tab-bar/tab-bar.harness';

function setOnLine(value: boolean): void {
  Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => value });
}

function setIsSecureContext(value: boolean): void {
  Object.defineProperty(globalThis, 'isSecureContext', { configurable: true, value });
}

const INSECURE_MESSAGE = 'Conexão insegura. Abra o endereço HTTPS confiável para instalar e usar offline.';

async function setup(url: string, online: boolean, secure = true) {
  setOnLine(online);
  setIsSecureContext(secure);
  TestBed.configureTestingModule({
    imports: [App],
    providers: [
      provideRouter(routes),
      provideLocationMocks(),
      { provide: SwUpdate, useValue: new FakeSwUpdate() },
      { provide: RELOAD_PAGE, useValue: vi.fn() },
      { provide: Auth, useValue: new FakeAuth() },
    ],
  });
  const router = TestBed.inject(Router);
  await router.navigateByUrl(url);
  const fixture = TestBed.createComponent(App);
  fixture.detectChanges();
  await fixture.whenStable();
  const loader = TestbedHarnessEnvironment.loader(fixture);
  return {
    fixture,
    router,
    appBar: await loader.getHarness(AppBarHarness),
    tabs: await loader.getHarness(TabBarHarness),
    chipText: () => (fixture.nativeElement.querySelector('sspc-status-chip') as HTMLElement).textContent?.trim(),
  };
}

describe('App shell', () => {
  afterEach(() => {
    Reflect.deleteProperty(navigator, 'onLine');
    Reflect.deleteProperty(globalThis, 'isSecureContext');
    vi.unstubAllGlobals();
  });

  it.each([
    {
      name: 'given an insecure origin, when the shell renders, then the banner slot shows the HTTPS notice with tone error, no action and no close control',
      secure: false,
      banner: { text: INSECURE_MESSAGE, tone: 'error', hasButton: false },
    },
    {
      name: 'given a secure origin, when the shell renders, then no banner is shown',
      secure: true,
      banner: null,
    },
  ])('$name', async ({ secure, banner }) => {
    // given / when
    const { fixture } = await setup('/', true, secure);
    // then
    const element = fixture.nativeElement as HTMLElement;
    const shown = element.querySelector('[data-slot="banner"] sspc-banner');
    if (banner === null) {
      expect(shown).toBeNull();
      return;
    }
    expect(shown?.textContent?.trim()).toBe(banner.text);
    expect(shown?.getAttribute('data-tone')).toBe(banner.tone);
    expect(shown?.querySelector('button') !== null).toBe(banner.hasButton);
  });

  it.each([{ name: 'given the shell starts, when it renders, then it makes no network request (offline start, FR-005)' }])('$name', async () => {
    // given
    const fetchSpy = vi.fn();
    vi.stubGlobal('fetch', fetchSpy);
    // when
    await setup('/', true, true);
    // then
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it.each([
    { name: 'given the device is online, then the connection chip reads Conectado', url: '/', online: true, chip: 'Conectado' },
    { name: 'given the device is offline, then the connection chip reads Sem conexão', url: '/', online: false, chip: 'Sem conexão' },
  ])('$name', async ({ url, online, chip }) => {
    // given / when
    const { chipText } = await setup(url, online);
    // then
    expect(chipText()).toContain(chip);
  });

  it.each([
    { name: 'given the home route, then the connection chip is visible (US4 scenario 7)', url: '/' },
    { name: 'given the about route, then the connection chip is visible (US4 scenario 7)', url: '/sobre' },
  ])('$name', async ({ url }) => {
    // given / when
    const { fixture } = await setup(url, true);
    // then
    const chip = fixture.nativeElement.querySelector('sspc-status-chip') as HTMLElement | null;
    expect(chip).not.toBeNull();
    expect(chip?.textContent?.trim()).toContain('Conectado');
  });

  it.each([
    { name: 'given the home route, then the title is Início and there is no back control', url: '/', title: 'Início', back: false },
    { name: 'given the about route, then the title is Sobre and the back control is shown', url: '/sobre', title: 'Sobre', back: true },
  ])('$name', async ({ url, title, back }) => {
    // given / when
    const { appBar } = await setup(url, true);
    // then
    expect(await appBar.heading()).toBe(title);
    expect(await appBar.hasBack()).toBe(back);
  });

  it.each([{ name: 'given the home route, when the Perfil tab is selected, then the router goes to /sobre' }])('$name', async () => {
    // given
    const { fixture, router, tabs } = await setup('/', true);
    // when
    await tabs.clickItem('Perfil');
    await fixture.whenStable();
    fixture.detectChanges();
    // then
    expect(router.url).toBe('/sobre');
    expect(await tabs.currentLabel()).toBe('Perfil');
  });

  it.each([{ name: 'given the about route, when the back control is pressed, then the router goes to home' }])('$name', async () => {
    // given
    const { fixture, router, appBar } = await setup('/sobre', true);
    // when
    await appBar.clickBack();
    await fixture.whenStable();
    // then
    expect(router.url).toBe('/');
  });
});

// Update flow in the shell (US6, T099): banner, dialog only with unsaved text, failure banner.
async function setupUpdate(options: { unsaved?: boolean } = {}) {
  setOnLine(true);
  setIsSecureContext(true);
  const swUpdate = new FakeSwUpdate();
  const reload = vi.fn();
  const dirty = signal(options.unsaved ?? false);
  TestBed.configureTestingModule({
    imports: [App],
    providers: [
      provideRouter(routes),
      provideLocationMocks(),
      { provide: SwUpdate, useValue: swUpdate },
      { provide: RELOAD_PAGE, useValue: reload },
      { provide: Auth, useValue: new FakeAuth() },
    ],
  });
  TestBed.runInInjectionContext(() => TestBed.inject(UnsavedWork).track(dirty));
  const fixture = TestBed.createComponent(App);
  const router = TestBed.inject(Router);
  const root = fixture.nativeElement as HTMLElement;
  const flush = async () => {
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  };
  await flush();
  return { fixture, router, root, swUpdate, reload, dirty, flush };
}

function buttonWithText(root: HTMLElement, text: string): HTMLButtonElement | undefined {
  return Array.from(root.querySelectorAll('button')).find((b) => b.textContent?.trim() === text);
}

describe('App update flow', () => {
  afterEach(() => {
    Reflect.deleteProperty(navigator, 'onLine');
    Reflect.deleteProperty(globalThis, 'isSecureContext');
    vi.unstubAllGlobals();
  });

  it.each([{ name: 'given a new version is ready, then the info banner shows Nova versão disponível with one action Atualizar and no close control' }])('$name', async () => {
    // given
    const { root, swUpdate, flush } = await setupUpdate();
    // when
    swUpdate.emitVersionReady();
    await flush();
    // then
    const banner = root.querySelector('[data-slot="banner"] sspc-banner[data-tone="info"]') as HTMLElement | null;
    expect(banner?.textContent).toContain('Nova versão disponível');
    const buttons = banner?.querySelectorAll('button') ?? [];
    expect(buttons.length).toBe(1);
    expect(buttons[0].textContent?.trim()).toBe('Atualizar');
  });

  it.each([{ name: 'given the banner is shown, when the route changes, then it stays on screen' }])('$name', async () => {
    // given
    const { root, router, swUpdate, flush } = await setupUpdate();
    swUpdate.emitVersionReady();
    await flush();
    // when
    await router.navigateByUrl('/sobre');
    await flush();
    // then
    expect(root.querySelector('[data-slot="banner"] sspc-banner[data-tone="info"]')).not.toBeNull();
  });

  it.each([
    {
      name: 'given no unsaved text, when Atualizar is tapped, then no dialog opens and the page reloads',
      unsaved: false,
      dialog: false,
      reloads: true,
    },
    {
      name: 'given unsaved text, when Atualizar is tapped, then the dialog opens with Atualizar agora and Agora não',
      unsaved: true,
      dialog: true,
      reloads: false,
    },
  ])('$name', async ({ unsaved, dialog, reloads }) => {
    // given
    const { root, swUpdate, reload, flush } = await setupUpdate({ unsaved });
    swUpdate.emitVersionReady();
    await flush();
    // when
    buttonWithText(root, 'Atualizar')?.click();
    await flush();
    // then
    expect(root.querySelector('[role="alertdialog"]') !== null).toBe(dialog);
    expect(reload.mock.calls.length > 0).toBe(reloads);
  });

  it.each([{ name: 'given the dialog is open, when Agora não is chosen, then the dialog closes, the banner stays and the text is kept' }])('$name', async () => {
    // given
    const { root, swUpdate, dirty, flush } = await setupUpdate({ unsaved: true });
    swUpdate.emitVersionReady();
    await flush();
    buttonWithText(root, 'Atualizar')?.click();
    await flush();
    // when
    buttonWithText(root, 'Agora não')?.click();
    await flush();
    // then
    expect(root.querySelector('[role="alertdialog"]')).toBeNull();
    expect(root.querySelector('[data-slot="banner"] sspc-banner[data-tone="info"]')).not.toBeNull();
    expect(dirty()).toBe(true);
  });

  it.each([{ name: 'given the update fails, then the error banner shows the failure copy with Tentar de novo' }])('$name', async () => {
    // given
    const { root, swUpdate, flush } = await setupUpdate();
    swUpdate.activateResult = 'reject';
    swUpdate.emitVersionReady();
    await flush();
    // when
    buttonWithText(root, 'Atualizar')?.click();
    await flush();
    await flush();
    // then
    const banner = root.querySelector('[data-slot="banner"] sspc-banner[data-tone="error"]') as HTMLElement | null;
    expect(banner?.textContent).toContain('Não foi possível atualizar. Tente de novo.');
    expect(buttonWithText(root, 'Tentar de novo')).toBeDefined();
  });
});


describe('App bare shell', () => {
  afterEach(() => {
    Reflect.deleteProperty(navigator, 'onLine');
    Reflect.deleteProperty(globalThis, 'isSecureContext');
  });

  async function render(url: string, status: AuthStatus, secure = true) {
    setOnLine(true);
    setIsSecureContext(secure);
    const swUpdate = new FakeSwUpdate();
    TestBed.configureTestingModule({
      imports: [App],
      providers: [
        provideRouter([
          { path: '', children: [] },
          { path: 'entrar', children: [], data: { title: 'Entrar', bare: true } },
        ]),
        provideLocationMocks(),
        { provide: SwUpdate, useValue: swUpdate },
        { provide: RELOAD_PAGE, useValue: vi.fn() },
        { provide: Auth, useValue: new FakeAuth(status) },
      ],
    });
    await TestBed.inject(Router).navigateByUrl(url);
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();
    await fixture.whenStable();
    const root = fixture.nativeElement as HTMLElement;
    const has = (selector: string) => root.querySelector(selector) !== null;
    return { fixture, swUpdate, has };
  }

  it.each([
    {
      name: 'given the bare sign-in route, then no app bar, tab bar or chip is rendered',
      input: { url: '/entrar', status: 'unauthenticated' as AuthStatus },
      output: { chrome: false, outlet: true },
    },
    {
      name: 'given the local read is pending, then the shell is neutral',
      input: { url: '/', status: 'restoring' as AuthStatus },
      output: { chrome: false, outlet: false },
    },
    {
      name: 'given a private route, then the bars and chip are rendered',
      input: { url: '/', status: 'authenticated' as AuthStatus },
      output: { chrome: true, outlet: true },
    },
  ])('$name', async ({ input, output }) => {
    // given / when
    const { has } = await render(input.url, input.status);
    // then
    for (const selector of ['sspc-app-bar', 'sspc-tab-bar', 'sspc-status-chip']) {
      expect(has(selector)).toBe(output.chrome);
    }
    expect(has('router-outlet')).toBe(output.outlet);
    expect(has('[data-slot="banner"]')).toBe(true);
  });

  it.each([{ name: 'given the bare route, when a new version is ready, then its banner still shows' }])('$name', async () => {
    // given
    const { fixture, swUpdate, has } = await render('/entrar', 'unauthenticated');
    // when
    swUpdate.emitVersionReady();
    await fixture.whenStable();
    fixture.detectChanges();
    // then
    expect(has('[data-slot="banner"] sspc-banner')).toBe(true);
  });

  it.each([{ name: 'given an insecure origin on the sign-in route, then the page owns the only notice' }])('$name', async () => {
    // given / when
    const { has } = await render('/entrar', 'unauthenticated', false);
    // then
    expect(has('[data-slot="banner"] sspc-banner')).toBe(false);
  });
});

// Offline start with the real Auth (US2, FR-009, FR-013): the saved identity opens "Início"
// before the server is asked anything, whatever the server then does.
describe('App offline start', () => {
  const db = useFakeDb((options) => new SspcDb(options));
  const me = { id: 'u1', name: 'Nome da pessoa', email: 'nome@example.com' };

  afterEach(() => {
    TestBed.resetTestingModule();
    vi.useRealTimers();
  });

  it.each([
    { name: 'given the server answers', input: { online: true, server: 200 } },
    { name: 'given the server fails', input: { online: true, server: 500 } },
    { name: 'given the server times out', input: { online: true, server: 'timeout' } },
    { name: 'given the device is offline', input: { online: false, server: null } },
  ])('$name, then "Início" is shown before any request', async ({ input }) => {
    // given
    await db().meta.put({ key: 'user', value: me });
    const connectivity = new FakeConnectivity(input.online);
    const shownAtRequest: boolean[] = [];
    const rendered: { root?: HTMLElement } = {};
    const home = () => rendered.root?.querySelector('sspc-home-page') != null;
    const watch: HttpInterceptorFn = (request, next) => {
      shownAtRequest.push(home());
      return next(request);
    };
    TestBed.configureTestingModule({
      imports: [App],
      providers: [
        provideRouter(routes),
        provideLocationMocks(),
        provideHttpClient(withInterceptors([watch])),
        provideHttpClientTesting(),
        { provide: SwUpdate, useValue: new FakeSwUpdate() },
        { provide: RELOAD_PAGE, useValue: vi.fn() },
        { provide: SSPC_DB, useFactory: db },
        { provide: Connectivity, useValue: connectivity },
        { provide: SecureContext, useValue: new FakeSecureContext() },
      ],
    });
    const fixture = TestBed.createComponent(App);
    const root = fixture.nativeElement as HTMLElement;
    rendered.root = root;
    const router = TestBed.inject(Router);
    const http = TestBed.inject(HttpTestingController);
    // when
    await router.navigateByUrl('/');
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(home()).toBe(true);
      expect(shownAtRequest.length).toBe(input.online ? 1 : 0);
    });
    if (input.server === 200) http.expectOne('/api/v1/me').flush(me);
    if (input.server === 500) {
      http.expectOne('/api/v1/me').flush(null, { status: 500, statusText: 'x' });
    }
    if (!input.online) {
      connectivity.setOnline(true);
      window.dispatchEvent(new Event('online'));
      await vi.waitFor(() => http.expectOne('/api/v1/me').flush(me));
    }
    await fixture.whenStable();
    fixture.detectChanges();
    // then
    expect(shownAtRequest).not.toContain(false);
    expect(router.url).toBe('/');
    expect(home()).toBe(true);
    expect(root.querySelector('[data-slot="banner"] sspc-banner')).toBeNull();
    expect(root.querySelector('sspc-login')).toBeNull();
  });
});

// A session end that cannot save yet keeps the screen and says so (FR-016a).
describe('App blocked session end', () => {
  const MESSAGE = 'Não foi possível guardar seu texto. Tente guardar de novo.';

  afterEach(() => TestBed.resetTestingModule());

  async function render() {
    const auth = new FakeAuth();
    TestBed.configureTestingModule({
      imports: [App],
      providers: [
        provideRouter([{ path: '', children: [] }]),
        provideLocationMocks(),
        { provide: SwUpdate, useValue: new FakeSwUpdate() },
        { provide: RELOAD_PAGE, useValue: vi.fn() },
        { provide: Auth, useValue: auth },
        { provide: SecureContext, useValue: new FakeSecureContext() },
      ],
    });
    await TestBed.inject(Router).navigateByUrl('/');
    const fixture = TestBed.createComponent(App);
    const root = fixture.nativeElement as HTMLElement;
    const settle = async () => {
      fixture.detectChanges();
      await fixture.whenStable();
    };
    await settle();
    const banner = () => root.querySelector('[data-slot="banner"] sspc-banner');
    return { auth, root, settle, banner };
  }

  it.each([
    {
      name: 'given a blocked session end, then an info banner offers a retry',
      input: { blocked: true, ending: true },
      output: true,
    },
    {
      name: 'given a blocked sign-out, then the shell shows no banner',
      input: { blocked: true, ending: false },
      output: false,
    },
    {
      name: 'given a session end that is not blocked, then there is no banner',
      input: { blocked: false, ending: true },
      output: false,
    },
  ])('$name', async ({ input, output }) => {
    // given
    const { auth, banner, settle } = await render();
    // when
    auth.saveBlocked.set(input.blocked);
    auth.ending.set(input.ending);
    await settle();
    // then
    expect(banner() !== null).toBe(output);
    if (!output) return;
    expect(banner()?.getAttribute('data-tone')).toBe('info');
    expect(banner()?.textContent).toContain(MESSAGE);
    expect(banner()?.querySelector('.sspc-banner__message--truncate')).toBeNull();
    banner()?.querySelector('button')?.click();
    expect(auth.retryCalls).toBe(1);
  });

  it.each([
    { name: 'given a screen could not be left, then a banner offers to try again', input: false },
    { name: 'given the session end banner is showing, then only that one shows', input: true },
  ])('$name', async ({ input }) => {
    // given
    const { auth, root, banner, settle } = await render();
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
    auth.saveBlocked.set(input);
    auth.ending.set(input);
    // when
    TestBed.inject(UnsavedWork).blockedRoute.set('/sobre');
    await settle();
    // then
    expect(root.querySelectorAll('[data-slot="banner"] sspc-banner').length).toBe(1);
    expect(banner()?.textContent).toContain(MESSAGE);
    await expectNoA11yViolations(banner() as HTMLElement);
    banner()?.querySelector('button')?.click();
    expect(navigate).toHaveBeenCalledTimes(input ? 0 : 1);
  });

  it.each([{ name: 'given the save succeeds, then the banner goes away' }])('$name', async () => {
    // given
    const { auth, banner, settle } = await render();
    auth.saveBlocked.set(true);
    auth.ending.set(true);
    await settle();
    // when
    auth.saveBlocked.set(false);
    await settle();
    // then
    expect(banner()).toBeNull();
  });
});

// A session ended by the server, end to end through the real Auth and interceptor. A cross-site
// entry is the same launch: the app reads only its saved copy, and only a protected 401 ends it.
describe('App session end', () => {
  const db = useFakeDb((options) => new SspcDb(options));
  const me = { id: 'u1', name: 'Nome da pessoa', email: 'nome@example.com' };

  afterEach(() => TestBed.resetTestingModule());

  async function launch(saved: boolean) {
    if (saved) await db().meta.put({ key: 'user', value: me });
    TestBed.configureTestingModule({
      imports: [App],
      providers: [
        provideRouter(routes),
        provideLocationMocks(),
        provideHttpClient(withInterceptors([authInterceptor])),
        provideHttpClientTesting(),
        { provide: SwUpdate, useValue: new FakeSwUpdate() },
        { provide: RELOAD_PAGE, useValue: vi.fn() },
        { provide: SSPC_DB, useFactory: db },
        { provide: Connectivity, useValue: new FakeConnectivity() },
        { provide: SecureContext, useValue: new FakeSecureContext() },
      ],
    });
    const fixture = TestBed.createComponent(App);
    const root = fixture.nativeElement as HTMLElement;
    const router = TestBed.inject(Router);
    const http = TestBed.inject(HttpTestingController);
    const answer = async (status: number, body: object | null = null) =>
      vi.waitFor(() => {
        fixture.detectChanges();
        http.expectOne('/api/v1/me').flush(body, { status, statusText: 'x' });
      });
    const shows = async (selector: string) =>
      vi.waitFor(() => {
        fixture.detectChanges();
        expect(root.querySelector(selector)).not.toBeNull();
      });
    return { fixture, root, router, http, answer, shows };
  }

  it.each([{ name: 'given the server says 401, then sign-in shows once, explains and has the email' }])('$name', async () => {
    // given
    const { root, router, answer, shows } = await launch(true);
    void router.navigateByUrl('/sobre');
    // when
    await answer(401);
    // then
    await shows('sspc-login');
    await shows('[data-slot="login-banner"] sspc-banner');
    expect(router.url).toBe('/entrar');
    expect(root.querySelectorAll('sspc-banner')).toHaveLength(1);
    expect(root.textContent).toContain('Sua sessão terminou.');
    expect(root.querySelector<HTMLInputElement>('input[autocomplete="username"]')?.value).toBe(
      me.email,
    );
    expect(root.textContent).not.toContain(me.name);
    expect((await db().meta.get('user'))?.value).toBeUndefined();
  });

  it.each([{ name: 'given nothing saved, then private data shows only for what /me establishes' }])('$name', async () => {
    // given
    const { root, router, answer, shows } = await launch(false);
    void router.navigateByUrl('/sobre');
    expect(root.textContent).not.toContain(me.name);
    // when
    await answer(200, me);
    // then
    await shows('sspc-about-page');
    expect(root.textContent).toContain(me.name);
  });
});

describe('App update banners', () => {
  const BUSY = 'Atualizando o app…';
  const NEEDED = 'É preciso atualizar o app. Seu texto está guardado.';
  const NONE = 'Ainda não há versão mais nova. Tente de novo mais tarde.';
  const BLOCKED = 'Não foi possível guardar seu texto. Tente guardar de novo.';
  const RETRY = 'Tentar de novo';

  afterEach(() => {
    Reflect.deleteProperty(globalThis, 'isSecureContext');
  });

  async function open(url: string) {
    setIsSecureContext(true);
    const state = signal<UpdateState>('idle');
    const update = {
      state,
      forced: signal(false),
      forcing: computed(() => state() === 'forcing'),
      saveBlocked: signal(false),
      tap: vi.fn(),
      confirm: vi.fn(),
      dismiss: vi.fn(),
      retryForcedUpdate: vi.fn(),
    };
    const auth = new FakeAuth();
    auth.status.set(url === '/entrar' ? 'unauthenticated' : 'authenticated');
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [App],
      providers: [
        provideRouter(routes),
        provideLocationMocks(),
        { provide: SwUpdate, useValue: new FakeSwUpdate() },
        { provide: Auth, useValue: auth },
        { provide: AppUpdate, useValue: update },
      ],
    });
    await TestBed.inject(Router).navigateByUrl(url);
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();
    await fixture.whenStable();
    const loader = TestbedHarnessEnvironment.loader(fixture);
    const banners = async () => {
      await fixture.whenStable();
      const slot = await loader.getChildLoader('[data-slot="banner"]');
      return slot.getAllHarnesses(BannerHarness);
    };
    const shown = async () =>
      Promise.all(
        (await banners()).map(async (banner) => ({
          tone: await banner.tone(),
          message: await banner.message(),
          action: await banner.actionText(),
          busy: await banner.isBusy(),
        })),
      );
    return { update, auth, banners, shown };
  }

  const idle = { busy: false };

  it.each([
    {
      name: 'given a forced update running',
      input: { state: 'forcing' as const, forced: true, blocked: false },
      output: { tone: 'info', message: BUSY, action: null, busy: true },
    },
    {
      name: 'given a forced update that failed',
      input: { state: 'failed' as const, forced: true, blocked: false },
      output: { tone: 'error', message: NEEDED, action: RETRY, ...idle },
    },
    {
      name: 'given no newer version yet',
      input: { state: 'failed-no-newer' as const, forced: true, blocked: false },
      output: { tone: 'error', message: NONE, action: RETRY, ...idle },
    },
    {
      name: 'given a forced update blocked on a save',
      input: { state: 'forcing' as const, forced: true, blocked: true },
      output: { tone: 'info', message: BLOCKED, action: RETRY, ...idle },
    },
    {
      name: 'given an optional update blocked on a save',
      input: { state: 'ready' as const, forced: false, blocked: true },
      output: { tone: 'info', message: BLOCKED, action: RETRY, ...idle },
    },
  ])('$name, then one banner shows on the bare screen and the others', async ({ input, output }) => {
    for (const url of ['/entrar', '/sobre']) {
      // given
      const { update, shown } = await open(url);
      // when
      update.forced.set(input.forced);
      update.state.set(input.state);
      update.saveBlocked.set(input.blocked);
      // then
      expect(await shown()).toEqual([output]);
    }
  });

  it.each([
    { name: 'given a failed forced update', input: { forced: true, blocked: false }, output: 'retry' },
    { name: 'given a blocked forced update', input: { forced: true, blocked: true }, output: 'retry' },
    { name: 'given a blocked optional update', input: { forced: false, blocked: true }, output: 'tap' },
    { name: 'given a failed optional update', input: { forced: false, blocked: false }, output: 'tap' },
  ])('$name, when "Tentar de novo" is tapped, then it calls $output', async ({ input, output }) => {
    // given
    const { update, banners } = await open('/sobre');
    update.forced.set(input.forced);
    update.state.set(input.blocked && !input.forced ? 'ready' : 'failed');
    update.saveBlocked.set(input.blocked);
    // when
    await (await banners())[0].clickAction();
    // then
    expect(update.retryForcedUpdate).toHaveBeenCalledTimes(output === 'retry' ? 1 : 0);
    expect(update.tap).toHaveBeenCalledTimes(output === 'tap' ? 1 : 0);
  });

  it.each([{ name: 'given both a session end and an update blocked on a save, then one banner shows' }])('$name', async () => {
    // given
    const { update, auth, shown } = await open('/sobre');
    auth.saveBlocked.set(true);
    auth.ending.set(true);
    // when
    update.forced.set(true);
    update.state.set('forcing');
    update.saveBlocked.set(true);
    // then
    expect(await shown()).toHaveLength(1);
  });
});
