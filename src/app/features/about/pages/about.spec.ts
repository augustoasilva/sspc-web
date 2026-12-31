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
    { name: 'given the page, then it shows the name and the description', check: (t: string) => t.includes('SSPC Studio') && t.includes(DESCRIPTION) },
    { name: 'given the page, then it shows the version with its build reference', check: (t: string) => t.includes('Versão') && t.includes('0.0.0+dev (local)') },
  ])('$name', ({ check }) => {
    // given / when
    const { text } = render({ online: true, storage: 'granted' });
    // then
    expect(check(text())).toBe(true);
  });

  it.each([
    { name: 'given the device is online, then the connection reads Online', online: true, value: 'Online' },
    { name: 'given the device is offline, then the connection reads Offline', online: false, value: 'Offline' },
  ])('$name', ({ online, value }) => {
    // given / when
    const { text } = render({ online, storage: 'granted' });
    // then
    expect(text()).toContain('Conexão');
    expect(text()).toContain(value);
  });

  it.each([
    { name: 'given storage is granted, then it reads Protegido no aparelho', storage: 'granted' as StorageState, value: 'Protegido no aparelho' },
    { name: 'given storage is denied, then it reads Não protegido', storage: 'denied' as StorageState, value: 'Não protegido' },
    { name: 'given storage is unsupported, then it reads Não protegido', storage: 'unsupported' as StorageState, value: 'Não protegido' },
  ])('$name', ({ storage, value }) => {
    // given / when
    const { text } = render({ online: true, storage });
    // then
    expect(text()).toContain('Armazenamento');
    expect(text()).toContain(value);
  });

  it.each([{ name: 'given the device goes offline, when the page is checked again, then the connection changes to Offline within the same render' }])('$name', () => {
    // given
    const { fixture, connectivity, text } = render({ online: true, storage: 'granted' });
    // when
    connectivity.setOnline(false);
    fixture.detectChanges();
    // then
    expect(text()).toContain('Offline');
    expect(text()).not.toContain('Online');
  });

  it.each([{ name: 'given the storage is still pending, then no storage value is drawn and no loading text is shown' }])('$name', () => {
    // given / when
    const { text } = render({ online: true, storage: 'pending' });
    // then
    expect(text()).not.toContain('Protegido no aparelho');
    expect(text()).not.toContain('Não protegido');
    expect(text().toLowerCase()).not.toContain('carregando');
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
      name: 'given the device is online, then the saved name and email come first',
      input: { online: true },
      output: [account, email],
    },
    {
      name: 'given the device is offline, then the same saved name and email are shown',
      input: { online: false },
      output: [account, email],
    },
    {
      name: 'given an empty name, then the account row is hidden',
      input: { online: true, name: '' },
      output: [email, { label: 'Versão', value: '0.0.0+dev (local)' }],
    },
  ])('$name', ({ input, output }) => {
    // given / when
    const { fixture } = render({ storage: 'granted', ...input });
    // then
    expect(rows(fixture.nativeElement).slice(0, 2)).toEqual(output);
  });

  it.each([{ name: 'given no saved identity, then neither identity row is drawn' }])('$name', () => {
    // given
    const { fixture, auth, text } = render({ online: true, storage: 'granted' });
    // when
    auth.user.set(null);
    fixture.detectChanges();
    // then
    expect(text()).not.toContain('Conta');
    expect(text()).not.toContain('E-mail');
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

  it.each([{ name: 'given the page, then "Sair da conta" is offered below the rows' }])('$name', async () => {
    // given / when
    const { action, loader, root } = await open();
    // then
    expect(await (await action()).text()).toBe('Sair da conta');
    expect(await loader.getAllHarnesses(ListRowHarness)).toHaveLength(5);
    await expectNoA11yViolations(root);
  });

  it.each([{ name: 'given the device is offline, then it says so and opens no dialog' }])('$name', async () => {
    // given
    const { press, banners, dialog, auth } = await open({ online: false, warn: true });
    // when
    await press();
    // then
    expect(await banners()).toEqual([['info', OFFLINE]]);
    expect(await dialog.isOpen()).toBe(false);
    expect(auth.signOutCalls).toBe(0);
  });

  it.each([{ name: 'given unsynced work, then the warning opens with "Cancelar" focused' }])('$name', async () => {
    // given
    const { press, dialog, auth, root } = await open({ warn: true });
    // when
    await press();
    // then
    expect(await dialog.heading()).toBe('Sair mesmo assim?');
    expect(root.textContent).toContain(BODY);
    expect(root.querySelector('[data-action="primary"]')?.textContent?.trim()).toBe(
      'Sair mesmo assim',
    );
    // jsdom cannot show where the focus trap lands; the marked element is what it takes.
    expect(root.querySelector('[cdkFocusInitial]')?.textContent?.trim()).toBe('Cancelar');
    expect(auth.signOutCalls).toBe(0);
    await expectNoA11yViolations(root);
  });

  it.each([
    { name: 'given "Cancelar"', input: (d: DialogHarness) => d.clickSecondary() },
    { name: 'given Escape', input: (d: DialogHarness) => d.pressEscape() },
    { name: 'given a click outside', input: (d: DialogHarness) => d.clickScrim() },
  ])('$name, then the person stays signed in on the same screen', async ({ input }) => {
    // given
    const { press, dialog, auth, router } = await open({ warn: true });
    await press();
    // when
    await input(dialog);
    // then
    expect(await dialog.isOpen()).toBe(false);
    expect(auth.signOutCalls).toBe(0);
    expect(router.url).toBe('/sobre');
  });

  it.each([{ name: 'given the dialog, when going back, then it closes and About stays' }])('$name', async () => {
    // given
    const { press, dialog, router, fixture, auth } = await open({ warn: true });
    await press();
    // when
    TestBed.inject(Location).back();
    await new Promise((resolve) => setTimeout(resolve));
    await fixture.whenStable();
    // then
    expect(await dialog.isOpen()).toBe(false);
    expect(router.url).toBe('/sobre');
    expect(auth.signOutCalls).toBe(0);
  });

  it.each([{ name: 'given the dialog, when the app navigates, then it is not held back' }])('$name', async () => {
    // given
    const { press, router, fixture, root } = await open({ warn: true });
    await press();
    // when
    await router.navigateByUrl('/entrar', { replaceUrl: true });
    await fixture.whenStable();
    // then
    expect(router.url).toBe('/entrar');
    expect(root.querySelector('[role="alertdialog"]')).toBeNull();
  });

  it.each([{ name: 'given a forced update, then the open dialog closes without signing out' }])('$name', async () => {
    // given
    const { press, dialog, forcing, fixture, auth } = await open({ warn: true });
    await press();
    // when
    forcing.set(true);
    await fixture.whenStable();
    // then
    expect(await dialog.isOpen()).toBe(false);
    await press();
    expect(await dialog.isOpen()).toBe(false);
    expect(auth.signOutCalls).toBe(0);
  });

  it.each([{ name: 'given "Sair mesmo assim", then it signs out' }])('$name', async () => {
    // given
    const { press, dialog, auth } = await open({ warn: true });
    await press();
    // when
    await dialog.clickPrimary();
    // then
    expect(auth.signOutCalls).toBe(1);
    expect(await dialog.isOpen()).toBe(false);
  });

  it.each([{ name: 'given nothing unsynced, then it signs out at once, busy and only once' }])('$name', async () => {
    // given
    const { press, dialog, auth, action } = await open();
    // when
    await press();
    await press();
    // then
    expect(await dialog.isOpen()).toBe(false);
    expect(await (await action()).isLoading()).toBe(true);
    expect(auth.signOutCalls).toBe(1);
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
  ])('$name, then the message shows and it can be repeated', async ({ input, output }) => {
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
  });
});
