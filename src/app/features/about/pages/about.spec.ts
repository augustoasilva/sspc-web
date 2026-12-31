// Spec for the About page (US4, T088, research R-14 §2.9): name, description, version, connection
// and storage protection, online or offline, with no loading state. The back control belongs to the
// shell's app bar on /sobre (route data back: true).
import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Location } from '@angular/common';
import { provideLocationMocks } from '@angular/common/testing';
import { Router, RouterOutlet, provideRouter } from '@angular/router';
import { AppUpdate } from '@sspc/core/app-update';
import { expectNoA11yViolations } from '@sspc/testing/a11y';
import { BannerHarness } from '@sspc/ui/banner/banner.harness';
import { ButtonHarness } from '@sspc/ui/button/button.harness';
import { DialogHarness } from '@sspc/ui/dialog/dialog.harness';
import { ListRowHarness } from '@sspc/ui/list-row/list-row.harness';
import { Component } from '@angular/core';
import { ABOUT_ROUTES } from '../about.routes';
import { APP_BUILD_INFO } from '@sspc/core/app-version';
import { StoragePersistence, StorageState } from '@sspc/core/storage-persistence';
import { Auth } from '@sspc/core/auth/auth';
import { FakeAuth, FakeConnectivity } from '@sspc/testing/fakes';
import { Connectivity } from '@sspc/core/connectivity';
import { AboutPage } from './about';

const DESCRIPTION = 'Curadoria independente, relatos sinceros de mesa e documentação gastronômica artesanal.';

const ME = { id: 'u1', name: 'Nome da pessoa', email: 'nome@example.com' };

function render(options: { online: boolean; storage: StorageState; name?: string }) {
  const auth = new FakeAuth();
  auth.user.set({ ...ME, name: options.name ?? ME.name });
  const connectivity = new FakeConnectivity(options.online);
  const storage = { state: () => options.storage };
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    imports: [AboutPage],
    providers: [
      { provide: Auth, useValue: auth },
      { provide: AppUpdate, useValue: { forcing: signal(false) } },
      { provide: Connectivity, useValue: connectivity },
      { provide: StoragePersistence, useValue: storage },
      { provide: APP_BUILD_INFO, useValue: { version: '0.0.0+dev', build: 'local' } },
    ],
  });
  const fixture = TestBed.createComponent(AboutPage);
  fixture.detectChanges();
  return { fixture, connectivity, auth, text: () => (fixture.nativeElement as HTMLElement).textContent ?? '' };
}

describe('AboutPage', () => {
  it.each([
    {
      name: 'given the page, when it renders, then it shows the name and the description',
      input: { online: true, storage: 'granted' as const },
      output: ['SSPC Studio', DESCRIPTION],
    },
    {
      name: 'given the page, when it renders, then it shows the version with its build reference',
      input: { online: true, storage: 'granted' as const },
      output: ['Versão', '0.0.0+dev (local)'],
    },
  ])('$name', ({ input, output }) => {
    // given / when
    const { text } = render(input);
    // then
    for (const part of output) expect(text()).toContain(part);
  });

  it.each([
    {
      name: 'given the device is online, when the page renders, then the connection reads Online',
      input: true,
      output: 'Online',
    },
    {
      name: 'given the device is offline, when the page renders, then the connection reads Offline',
      input: false,
      output: 'Offline',
    },
  ])('$name', ({ input: online, output: value }) => {
    // given / when
    const { text } = render({ online, storage: 'granted' });
    // then
    expect(text()).toContain('Conexão');
    expect(text()).toContain(value);
  });

  it.each([
    {
      name: 'given storage is granted, when the page renders, then it reads Protegido no aparelho',
      input: 'granted' as StorageState,
      output: 'Protegido no aparelho',
    },
    {
      name: 'given storage is denied, when the page renders, then it reads Não protegido',
      input: 'denied' as StorageState,
      output: 'Não protegido',
    },
    {
      name: 'given storage is unsupported, when the page renders, then it reads Não protegido',
      input: 'unsupported' as StorageState,
      output: 'Não protegido',
    },
  ])('$name', ({ input: storage, output: value }) => {
    // given / when
    const { text } = render({ online: true, storage });
    // then
    expect(text()).toContain('Armazenamento');
    expect(text()).toContain(value);
  });

  it.each([
    {
      name: 'given an online page, when the device goes offline, then the connection reads Offline in the same render',
      input: false,
      output: { shown: 'Offline', gone: 'Online' },
    },
  ])('$name', ({ input, output }) => {
    // given
    const { fixture, connectivity, text } = render({ online: true, storage: 'granted' });
    // when
    connectivity.setOnline(input);
    fixture.detectChanges();
    // then
    expect(text()).toContain(output.shown);
    expect(text()).not.toContain(output.gone);
  });

  it.each([
    {
      name: 'given pending storage, when the page renders, then no storage value or loading text is drawn',
      input: { online: true, storage: 'pending' as const },
      output: ['Protegido no aparelho', 'Não protegido', 'carregando'],
    },
  ])('$name', ({ input, output }) => {
    // given / when
    const { text } = render(input);
    // then
    for (const absent of output) expect(text().toLowerCase()).not.toContain(absent.toLowerCase());
  });

  const rows = (root: HTMLElement) =>
    Array.from(root.querySelectorAll('li[sspc-list-row]'), (row) => ({
      label: row.querySelector('.sspc-list-row__label')?.textContent?.trim(),
      value: row.querySelector('.sspc-list-row__value')?.textContent?.trim(),
    }));

  const account = { label: 'Conta', value: ME.name };
  const email = { label: 'E-mail', value: ME.email };

  it.each([
    {
      name: 'given the device is online, when the page renders, then the saved name and email come first',
      input: { online: true },
      output: [account, email],
    },
    {
      name: 'given the device is offline, when the page renders, then the same saved name and email are shown',
      input: { online: false },
      output: [account, email],
    },
    {
      name: 'given an empty name, when the page renders, then the account row is hidden',
      input: { online: true, name: '' },
      output: [email, { label: 'Versão', value: '0.0.0+dev (local)' }],
    },
  ])('$name', ({ input, output }) => {
    // given / when
    const { fixture } = render({ storage: 'granted', ...input });
    // then
    expect(rows(fixture.nativeElement).slice(0, 2)).toEqual(output);
  });

  it.each([
    {
      name: 'given no saved identity, when the page renders, then neither identity row is drawn',
      input: null,
      output: ['Conta', 'E-mail'],
    },
  ])('$name', ({ input, output }) => {
    // given
    const { fixture, auth, text } = render({ online: true, storage: 'granted' });
    // when
    auth.user.set(input);
    fixture.detectChanges();
    // then
    for (const absent of output) expect(text()).not.toContain(absent);
  });
});

@Component({ selector: 'sspc-test-home', template: '' })
class Home {}

@Component({ selector: 'sspc-test-root', imports: [RouterOutlet], template: '<router-outlet />' })
class Root {}

describe('AboutPage sign-out', () => {
  const OFFLINE = 'Sem conexão. Para sair da conta é preciso estar online.';
  const FAILED = 'Não foi possível confirmar a saída. Tente de novo.';
  const BLOCKED = 'Não foi possível guardar seu texto. Tente guardar de novo.';
  const BODY =
    'Algumas alterações ainda não foram enviadas. Elas ficam guardadas neste aparelho, mas só aparecem de novo quando você entrar nesta conta.';

  afterEach(() => document.body.replaceChildren());

  async function open(options: { online?: boolean; warn?: boolean } = {}) {
    const auth = new FakeAuth();
    auth.user.set(ME);
    auth.needsWarning = options.warn ?? false;
    const forcing = signal(false);
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        provideRouter([
          { path: '', component: Home },
          { path: 'sobre', children: ABOUT_ROUTES },
          { path: 'entrar', component: Home },
        ]),
        provideLocationMocks(),
        { provide: Auth, useValue: auth },
        { provide: AppUpdate, useValue: { forcing } },
        { provide: Connectivity, useValue: new FakeConnectivity(options.online ?? true) },
        { provide: StoragePersistence, useValue: { state: () => 'granted' } },
        { provide: APP_BUILD_INFO, useValue: { version: '0.0.0+dev', build: 'local' } },
      ],
    });
    const router = TestBed.inject(Router);
    const fixture = TestBed.createComponent(Root);
    const root = fixture.nativeElement as HTMLElement;
    document.body.appendChild(root);
    router.setUpLocationChangeListener();
    await router.navigateByUrl('/');
    await router.navigateByUrl('/sobre');
    await fixture.whenStable();
    const loader = TestbedHarnessEnvironment.loader(fixture);
    const dialog = await loader.getHarness(DialogHarness);
    const action = async () => (await loader.getChildLoader('.sspc-about__account')).getHarness(ButtonHarness);
    const press = async () => {
      await (await action()).click();
      await fixture.whenStable();
    };
    const banners = async () =>
      Promise.all(
        (await loader.getAllHarnesses(BannerHarness)).map(async (banner) => [
          await banner.tone(),
          await banner.message(),
        ]),
      );
    return { auth, forcing, router, fixture, root, loader, dialog, action, press, banners };
  }

  it.each([
    {
      name: 'given the page, when it opens, then "Sair da conta" is offered below the rows',
      input: ListRowHarness,
      output: { label: 'Sair da conta', rows: 5 },
    },
  ])('$name', async ({ input, output }) => {
    // given / when
    const { action, loader, root } = await open();
    // then
    expect(await (await action()).text()).toBe(output.label);
    expect(await loader.getAllHarnesses(input)).toHaveLength(output.rows);
    await expectNoA11yViolations(root);
  });

  it.each([
    {
      name: 'given an offline device, when Sair is pressed, then it says so and opens no dialog',
      input: { online: false, warn: true },
      output: { banners: [['info', OFFLINE]], calls: 0 },
    },
  ])('$name', async ({ input, output }) => {
    // given
    const { press, banners, dialog, auth } = await open(input);
    // when
    await press();
    // then
    expect(await banners()).toEqual(output.banners);
    expect(await dialog.isOpen()).toBe(false);
    expect(auth.signOutCalls).toBe(output.calls);
  });

  it.each([
    {
      name: 'given unsynced work, when Sair is pressed, then the warning opens with "Cancelar" focused',
      input: { warn: true },
      output: { heading: 'Sair mesmo assim?', primary: 'Sair mesmo assim', focused: 'Cancelar' },
    },
  ])('$name', async ({ input, output }) => {
    // given
    const { press, dialog, auth, root } = await open(input);
    // when
    await press();
    // then
    expect(await dialog.heading()).toBe(output.heading);
    expect(root.textContent).toContain(BODY);
    expect(root.querySelector('[data-action="primary"]')?.textContent?.trim()).toBe(output.primary);
    // jsdom cannot show where the focus trap lands; the marked element is what it takes.
    expect(root.querySelector('[cdkFocusInitial]')?.textContent?.trim()).toBe(output.focused);
    expect(auth.signOutCalls).toBe(0);
    await expectNoA11yViolations(root);
  });

  it.each([
    { name: 'given "Cancelar"', input: (d: DialogHarness) => d.clickSecondary(), output: '/sobre' },
    { name: 'given Escape', input: (d: DialogHarness) => d.pressEscape(), output: '/sobre' },
    {
      name: 'given a click outside',
      input: (d: DialogHarness) => d.clickScrim(),
      output: '/sobre',
    },
  ])(
    '$name, when the warning is dismissed, then the person stays signed in on the same screen',
    async ({ input, output }) => {
      // given
      const { press, dialog, auth, router } = await open({ warn: true });
      await press();
      // when
      await input(dialog);
      // then
      expect(await dialog.isOpen()).toBe(false);
      expect(auth.signOutCalls).toBe(0);
      expect(router.url).toBe(output);
    },
  );

  it.each([
    {
      name: 'given the dialog, when going back, then it closes and About stays',
      input: { warn: true },
      output: { url: '/sobre', calls: 0 },
    },
  ])('$name', async ({ input, output }) => {
    // given
    const { press, dialog, router, fixture, auth } = await open(input);
    await press();
    // when
    TestBed.inject(Location).back();
    await new Promise((resolve) => setTimeout(resolve));
    await fixture.whenStable();
    // then
    expect(await dialog.isOpen()).toBe(false);
    expect(router.url).toBe(output.url);
    expect(auth.signOutCalls).toBe(output.calls);
  });

  it.each([
    {
      name: 'given the dialog, when the app navigates, then it is not held back',
      input: '/entrar',
      output: '/entrar',
    },
  ])('$name', async ({ input, output }) => {
    // given
    const { press, router, fixture, root } = await open({ warn: true });
    await press();
    // when
    await router.navigateByUrl(input, { replaceUrl: true });
    await fixture.whenStable();
    // then
    expect(router.url).toBe(output);
    expect(root.querySelector('[role="alertdialog"]')).toBeNull();
  });

  it.each([
    {
      name: 'given the open dialog, when an update is forced, then it closes without signing out',
      input: { warn: true },
      output: { open: false, calls: 0 },
    },
  ])('$name', async ({ input, output }) => {
    // given
    const { press, dialog, forcing, fixture, auth } = await open(input);
    await press();
    // when
    forcing.set(true);
    await fixture.whenStable();
    // then
    expect(await dialog.isOpen()).toBe(output.open);
    await press();
    expect(await dialog.isOpen()).toBe(output.open);
    expect(auth.signOutCalls).toBe(output.calls);
  });

  it.each([
    {
      name: 'given the warning, when "Sair mesmo assim" is chosen, then it signs out',
      input: { warn: true },
      output: { calls: 1, open: false },
    },
  ])('$name', async ({ input, output }) => {
    // given
    const { press, dialog, auth } = await open(input);
    await press();
    // when
    await dialog.clickPrimary();
    // then
    expect(auth.signOutCalls).toBe(output.calls);
    expect(await dialog.isOpen()).toBe(output.open);
  });

  it.each([
    {
      name: 'given nothing unsynced, when Sair is pressed twice, then it signs out at once, busy and only once',
      input: 2,
      output: { open: false, busy: true, calls: 1 },
    },
  ])('$name', async ({ input, output }) => {
    // given
    const { press, dialog, auth, action } = await open();
    // when
    for (let i = 0; i < input; i += 1) await press();
    // then
    expect(await dialog.isOpen()).toBe(output.open);
    expect(await (await action()).isLoading()).toBe(output.busy);
    expect(auth.signOutCalls).toBe(output.calls);
  });

  it.each([
    { name: 'given a failed sign-out', input: 'failed' as const, output: [['error', FAILED]] },
    {
      name: 'given the connection went away',
      input: 'offline' as const,
      output: [['info', OFFLINE]],
    },
    {
      name: 'given text that cannot be saved',
      input: 'save-blocked' as const,
      output: [['info', BLOCKED]],
    },
    { name: 'given a confirmed sign-out', input: 'signed-out' as const, output: [] },
  ])(
    '$name, when sign-out answers, then the message shows and it can be repeated',
    async ({ input, output }) => {
      // given
      const { press, auth, banners, action, fixture, root } = await open();
      await press();
      // when
      auth.finishSignOut(input);
      await fixture.whenStable();
      // then
      expect(await banners()).toEqual(output);
      expect(await (await action()).isLoading()).toBe(false);
      await expectNoA11yViolations(root);
      await press();
      expect(auth.signOutCalls).toBe(2);
      expect(await banners()).toEqual([]);
    },
  );
});
