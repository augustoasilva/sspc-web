// Table-driven spec for the sign-in page (data-model §Validation rules, FR-001 to FR-004, FR-008,
// FR-037, FR-040), driven through the harnesses of the ui components.
import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { Auth, SignInResult } from '@sspc/core/auth/auth';
import { AppUpdate } from '@sspc/core/app-update';
import { authInterceptor } from '@sspc/core/auth/auth-interceptor';
import { SSPC_DB, SspcDb } from '@sspc/core/db/sspc-db';
import { SecureContext } from '@sspc/core/secure-context';
import { useFakeDb } from '@sspc/testing/fake-db';
import { expectNoA11yViolations } from '@sspc/testing/a11y';
import { FakeAuth, FakeSecureContext } from '@sspc/testing/fakes';
import { BannerHarness } from '@sspc/ui/banner/banner.harness';
import { ButtonHarness } from '@sspc/ui/button/button.harness';
import { FormErrorHarness } from '@sspc/ui/form-error/form-error.harness';
import { TextFieldHarness } from '@sspc/ui/text-field/text-field.harness';
import { LoginPage } from './login';
import { LoginHarness } from './login.harness';

const EMAIL = 'nome@example.com';
const PASSWORD = '  synthetic  ';

async function setup(options: { secure?: boolean; ended?: boolean; prefill?: string | null } = {}) {
  const auth = new FakeAuth('unauthenticated');
  auth.sessionExpired = options.ended ?? false;
  auth.prefillEmail.set(options.prefill ?? null);
  const secureContext = new FakeSecureContext();
  secureContext.secure = options.secure ?? true;
  TestBed.configureTestingModule({
    imports: [LoginPage],
    providers: [
      provideRouter([]),
      { provide: Auth, useValue: auth },
      { provide: SecureContext, useValue: secureContext },
    ],
  });
  const navigate = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
  const fixture = TestBed.createComponent(LoginPage);
  const root = fixture.nativeElement as HTMLElement;
  document.body.appendChild(root);
  const loader = TestbedHarnessEnvironment.loader(fixture);
  const [email, password] = await loader.getAllHarnesses(TextFieldHarness);
  const button = await loader.getHarness(ButtonHarness);
  const page = await TestbedHarnessEnvironment.harnessForFixture(fixture, LoginHarness);
  const errors = async () => {
    const all = await loader.getAllHarnesses(FormErrorHarness);
    return Promise.all(all.map((error) => error.message()));
  };
  const fill = async (mail: string, secret: string) => {
    await email.setValue(mail);
    await password.setValue(secret);
  };
  const banners = () => loader.getAllHarnesses(BannerHarness);
  // Submits a valid form and lets the login request end with the given result.
  const submit = async (result: SignInResult, mail = EMAIL) => {
    await fill(mail, PASSWORD);
    await button.click();
    auth.settle();
    auth.answer(result);
    await fixture.whenStable();
  };
  return {
    fixture,
    root,
    loader,
    auth,
    secureContext,
    navigate,
    email,
    password,
    button,
    page,
    errors,
    fill,
    banners,
    submit,
  };
}

describe('LoginPage', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    Reflect.deleteProperty(window, 'visualViewport');
    document.body.replaceChildren();
  });

  const longEmail = `${'a'.repeat(250)}@example.com`;

  it.each([
    {
      name: 'given an empty form, then both fields say so',
      input: { email: '', password: '' },
      output: ['Informe seu e-mail.', 'Informe sua senha.'],
    },
    {
      name: 'given only spaces as email, then it counts as empty',
      input: { email: '   ', password: PASSWORD },
      output: ['Informe seu e-mail.', ''],
    },
    {
      name: 'given a malformed email, then the email field says so',
      input: { email: 'nome', password: PASSWORD },
      output: ['Digite um e-mail válido.', ''],
    },
    ...['nome@example..com', 'nome@.example.com', 'nome@example.com.'].map((email) => ({
      name: `given the malformed domain of ${email}, then the email field says so`,
      input: { email, password: PASSWORD },
      output: ['Digite um e-mail válido.', ''],
    })),
    {
      name: 'given an email over 254 characters, then it is refused and kept whole',
      input: { email: longEmail, password: PASSWORD },
      output: ['O e-mail deve ter até 254 caracteres.', ''],
    },
    {
      name: 'given a password over 128 characters, then it is refused and kept whole',
      input: { email: EMAIL, password: 'p'.repeat(129) },
      output: ['', 'A senha deve ter até 128 caracteres.'],
    },
  ])('$name', async ({ input, output }) => {
    // given
    const { auth, button, errors, fill, email, password } = await setup();
    await fill(input.email, input.password);
    // when
    await button.click();
    // then
    expect(await errors()).toEqual(output);
    expect(auth.signInCalls).toEqual([]);
    expect(await password.value()).toBe(input.password);
    if (input.email.trim()) expect(await email.value()).toBe(input.email);
    expect(await email.attribute('aria-invalid')).toBe(output[0] ? 'true' : null);
    expect(await password.attribute('aria-invalid')).toBe(output[1] ? 'true' : null);
  });

  it.each([{ name: 'given a field error, when the person edits the field, then the error goes away' }])('$name', async () => {
    // given
    const { button, errors, email } = await setup();
    await button.click();
    // when
    await email.setValue('n');
    // then
    expect((await errors())[0]).toBe('');
  });

  it.each([{ name: 'given valid fields, then the email is trimmed and the password is not' }])('$name', async () => {
    // given
    const { auth, button, fill } = await setup();
    await fill(`  ${EMAIL}  `, PASSWORD);
    // when
    await button.click();
    // then
    expect(auth.signInCalls).toEqual([{ email: EMAIL, password: PASSWORD }]);
  });

  it.each([{ name: 'given a request in flight, then the button is busy, ignores a second submit and keeps the fields' }])('$name', async () => {
    // given
    const { auth, button, fill, email, password } = await setup();
    await fill(EMAIL, PASSWORD);
    await button.click();
    // when
    await button.click();
    await password.pressEnter();
    // then
    expect(await button.isLoading()).toBe(true);
    expect(auth.signInCalls.length).toBe(1);
    expect(await email.value()).toBe(EMAIL);
    expect(await password.value()).toBe(PASSWORD);
  });

  it.each([{ name: 'given the login request has ended, then the password is cleared before any identity step' }])('$name', async () => {
    // given
    const { auth, button, fill, password, navigate } = await setup();
    await fill(EMAIL, PASSWORD);
    await button.click();
    await password.toggleReveal();
    // when
    auth.settle();
    // then
    expect(await password.value()).toBe('');
    expect(await password.inputType()).toBe('password');
    expect(navigate).not.toHaveBeenCalled();
  });

  it.each([
    { name: 'given a saved destination, then it goes there', input: '/sobre', output: '/sobre' },
    { name: 'given no destination, then it goes home', input: null, output: '/' },
  ])('$name', async ({ input, output }) => {
    // given
    const { fixture, auth, button, fill, navigate } = await setup();
    await fill(EMAIL, PASSWORD);
    await button.click();
    // when
    auth.settle();
    auth.answer({ outcome: 'ok', returnTo: input });
    await fixture.whenStable();
    // then
    expect(navigate).toHaveBeenCalledWith(output, { replaceUrl: true });
  });

  it.each([{ name: 'given a typed password, when the person leaves the screen, then it is cleared' }])('$name', async () => {
    // given
    const { fixture, fill, page } = await setup();
    await fill(EMAIL, PASSWORD);
    const input = await page.passwordElement();
    // when
    fixture.destroy();
    // then
    expect((input as HTMLInputElement).value).toBe('');
  });

  it.each([{ name: 'given the page, then the fields are set up for the password manager' }])('$name', async () => {
    // given / when
    const { email, password } = await setup();
    // then
    expect(await email.inputType()).toBe('email');
    expect(await email.attribute('autocomplete')).toBe('username');
    expect(await email.attribute('inputmode')).toBe('email');
    expect(await email.attribute('placeholder')).toBe(EMAIL);
    expect(await password.inputType()).toBe('password');
    expect(await password.attribute('autocomplete')).toBe('current-password');
    expect(await password.hasReveal()).toBe(true);
    expect(await email.attribute('onpaste')).toBeNull();
    expect(await password.attribute('onpaste')).toBeNull();
  });

  it.each([{ name: 'given the page, then it names no account holder and loads nothing from another origin' }])('$name', async () => {
    // given / when
    const { root, page } = await setup();
    // then
    expect(root.textContent).toContain('Acesso restrito.');
    expect(root.textContent).not.toMatch(/ilzy|augusto|@sosaio/i);
    expect(await page.externalReferenceCount()).toBe(0);
    expect(await page.ornamentCount()).toBeLessThanOrEqual(5);
  });

  it.each([{ name: 'given an empty and an invalid form, then axe finds no violation' }])('$name', async () => {
    // given
    const { root, button } = await setup();
    await expectNoA11yViolations(root);
    // when
    await button.click();
    // then
    await expectNoA11yViolations(root);
  });

  it.each([{ name: 'given the keyboard resizes the viewport, then the focused field is scrolled into view' }])('$name', async () => {
    // given
    const viewport = Object.assign(new EventTarget(), { height: 400, offsetTop: 0 });
    Object.defineProperty(window, 'visualViewport', { configurable: true, value: viewport });
    const { password, page } = await setup();
    const scrolled: Element[] = [];
    Element.prototype.scrollIntoView = function (this: Element) {
      scrolled.push(this);
    };
    await password.focus();
    // when
    viewport.dispatchEvent(new Event('resize'));
    // then
    const submit = await page.submitElement();
    expect(scrolled).toEqual([submit, document.activeElement]);
    delete (Element.prototype as Partial<Element>).scrollIntoView;
  });
});

describe('LoginPage failure banners', () => {
  afterEach(() => {
    vi.useRealTimers();
    document.body.replaceChildren();
  });

  const shown = async (banners: () => Promise<BannerHarness[]>) =>
    Promise.all(
      (await banners()).map(async (banner) => ({
        tone: await banner.tone(),
        text: await banner.message(),
        action: await banner.hasAction(),
      })),
    );

  const banner = (tone: 'info' | 'error', text: string) => [{ tone, text, action: false }];

  it.each([
    {
      name: 'given wrong credentials, then an error banner says so',
      input: { outcome: 'invalid-credentials' } as SignInResult,
      output: banner('error', 'E-mail ou senha incorretos.'),
    },
    {
      name: 'given no connection, then an info banner says so',
      input: { outcome: 'offline' } as SignInResult,
      output: banner('info', 'Sem conexão. Para entrar é preciso estar online.'),
    },
    {
      name: 'given an insecure context, then the banner asks for a secure connection',
      input: { outcome: 'insecure' } as SignInResult,
      output: banner('error', 'Para entrar, use uma conexão segura.'),
    },
    {
      name: 'given a failing server, then the banner asks to try again',
      input: { outcome: 'unavailable' } as SignInResult,
      output: banner('error', 'Não foi possível entrar agora. Tente de novo em instantes.'),
    },
    {
      name: 'given throttling with no wait, then the banner says to try later',
      input: { outcome: 'throttled' } as SignInResult,
      output: banner('error', 'Muitas tentativas. Tente de novo mais tarde.'),
    },
    {
      name: 'given a success, then there is no banner',
      input: { outcome: 'ok', returnTo: null } as SignInResult,
      output: [],
    },
  ])('$name', async ({ input, output }) => {
    // given
    const { banners, submit, root, button, page } = await setup();
    // when
    await submit(input);
    // then
    expect(await shown(banners)).toEqual(output);
    expect(await button.isDisabled()).toBe(false);
    expect(await page.hasBannerInItsSlot()).toBe(output.length > 0);
    await expectNoA11yViolations(root);
  });

  it.each([
    { name: 'given a wrong password', input: EMAIL },
    { name: 'given an unknown email', input: 'outro@example.com' },
  ])('$name, then only the email is kept and the password has the focus', async ({ input }) => {
    // given
    const { banners, submit, email, password, button } = await setup();
    await email.focus();
    // when
    await submit({ outcome: 'invalid-credentials' }, input);
    // then
    expect(await shown(banners)).toEqual(banner('error', 'E-mail ou senha incorretos.'));
    expect(await email.value()).toBe(input);
    expect(await password.value()).toBe('');
    expect(await password.inputType()).toBe('password');
    expect(await password.isFocused()).toBe(true);
    expect(await button.isLoading()).toBe(false);
  });

  it.each([{ name: 'given the address is edited while busy, then a refusal keeps the submitted one' }])('$name', async () => {
    // given
    const { fixture, auth, button, fill, email } = await setup();
    await fill(EMAIL, PASSWORD);
    await button.click();
    await email.setValue('outro@example.com');
    // when
    auth.settle();
    auth.answer({ outcome: 'invalid-credentials' });
    await fixture.whenStable();
    // then
    expect(await email.value()).toBe(EMAIL);
  });

  it.each([{ name: 'given a banner, when the form is submitted again, then the banner goes away' }])('$name', async () => {
    // given
    const { banners, submit, fill, button } = await setup();
    await submit({ outcome: 'unavailable' });
    // when
    await fill(EMAIL, PASSWORD);
    await button.click();
    // then
    expect(await shown(banners)).toEqual([]);
  });

  it.each([{ name: 'given an insecure origin, then the notice shows before anything is typed' }])('$name', async () => {
    // given / when
    const { banners } = await setup({ secure: false });
    // then
    expect(await shown(banners)).toEqual(banner('error', 'Para entrar, use uma conexão segura.'));
  });

  it.each([{ name: 'given a wait, then submit is disabled for all of it with a countdown and no retry' }])('$name', async () => {
    // given
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'Date'] });
    const { fixture, auth, banners, submit, fill, button, password } = await setup();
    const text = async () => (await shown(banners))[0]?.text;
    const pass = async (ms: number) => {
      await vi.advanceTimersByTimeAsync(ms);
      await fixture.whenStable();
    };
    // when
    await submit({ outcome: 'throttled', waitSeconds: 3 });
    // then
    expect(await text()).toBe('Muitas tentativas. Tente de novo em 3 segundos.');
    expect(await button.isDisabled()).toBe(true);
    await fill(EMAIL, PASSWORD);
    await password.pressEnter();
    await pass(2000);
    expect(await text()).toBe('Muitas tentativas. Tente de novo em 1 segundo.');
    expect(await button.isDisabled()).toBe(true);
    await pass(1000);
    expect(await shown(banners)).toEqual([]);
    expect(await button.isDisabled()).toBe(false);
    expect(auth.signInCalls.length).toBe(1);
  });
});

// Arriving after the server ended the session (FR-018, FR-019).
describe('LoginPage after an ended session', () => {
  afterEach(() => document.body.replaceChildren());

  const ENDED = 'Sua sessão terminou. Entre de novo; o que você escreveu foi mantido.';

  const texts = async (banners: () => Promise<BannerHarness[]>) =>
    Promise.all((await banners()).map(async (b) => [await b.tone(), await b.message()]));

  it.each([
    {
      name: 'given an ended session, then one banner explains and the email is filled',
      input: { ended: true, prefill: EMAIL },
      output: { banners: [['info', ENDED]], email: EMAIL },
    },
    {
      name: 'given a later opening within the prefill time, then only the email is filled',
      input: { ended: false, prefill: EMAIL },
      output: { banners: [], email: EMAIL },
    },
    {
      name: 'given no ended session, then the screen is empty with no hint',
      input: { ended: false, prefill: null },
      output: { banners: [], email: '' },
    },
  ])('$name', async ({ input, output }) => {
    // given / when
    const { banners, email, password, root, auth, fixture } = await setup(input);
    await fixture.whenStable();
    // then
    expect(await texts(banners)).toEqual(output.banners);
    expect(await email.value()).toBe(output.email);
    expect(await password.value()).toBe('');
    expect(auth.prefillRefreshes).toBe(1);
    await expectNoA11yViolations(root);
  });

  it.each([
    { name: 'given an untouched prefill, then expiry clears it', input: null, output: '' },
    {
      name: 'given an edited prefill, then expiry leaves it',
      input: 'outro@example.com',
      output: 'outro@example.com',
    },
  ])('$name', async ({ input, output }) => {
    // given
    const { auth, email, fixture } = await setup({ prefill: EMAIL });
    await fixture.whenStable();
    if (input) await email.setValue(input);
    // when
    auth.prefillEmail.set(null);
    await fixture.whenStable();
    // then
    expect(await email.value()).toBe(output);
  });

  it.each([{ name: 'given what was kept goes away, then the explanation goes with it' }])('$name', async () => {
    // given
    const { auth, banners, email, fixture } = await setup({ ended: true, prefill: EMAIL });
    await fixture.whenStable();
    // when
    auth.prefillEmail.set(null);
    await fixture.whenStable();
    // then
    expect(await texts(banners)).toEqual([]);
    expect(await email.value()).toBe('');
  });

  it.each([{ name: 'given an insecure origin, then its notice wins over the ended session' }])('$name', async () => {
    // given / when
    const { banners } = await setup({ secure: false, ended: true });
    // then
    expect(await texts(banners)).toEqual([['error', 'Para entrar, use uma conexão segura.']]);
  });
});

// A `426` on the login request itself, through the real Auth and interceptor (FR-008).
describe('LoginPage when sign-in is refused as too old', () => {
  const db = useFakeDb((options) => new SspcDb(options));

  afterEach(() => document.body.replaceChildren());

  it.each([{ name: 'given a 426, then the password is cleared and masked before the update starts' }])('$name', async () => {
    // given
    const seen: { value: string; type: string }[] = [];
    let pending: Promise<void> | undefined;
    const update = {
      forceUpdate: () => {
        const input = passwordInput as HTMLInputElement;
        seen.push({ value: input.value, type: input.type });
        return (pending = Promise.resolve());
      },
    };
    TestBed.configureTestingModule({
      imports: [LoginPage],
      providers: [
        provideRouter([]),
        provideHttpClient(withInterceptors([authInterceptor])),
        provideHttpClientTesting(),
        { provide: SSPC_DB, useFactory: db },
        { provide: SecureContext, useValue: new FakeSecureContext() },
        { provide: AppUpdate, useValue: update },
      ],
    });
    const fixture = TestBed.createComponent(LoginPage);
    document.body.appendChild(fixture.nativeElement);
    const loader = TestbedHarnessEnvironment.loader(fixture);
    const [email, password] = await loader.getAllHarnesses(TextFieldHarness);
    await email.setValue(EMAIL);
    await password.setValue(PASSWORD);
    await password.toggleReveal();
    const page = await TestbedHarnessEnvironment.harnessForFixture(fixture, LoginHarness);
    const passwordInput = await page.passwordElement();
    await (await loader.getHarness(ButtonHarness)).click();
    // when
    TestBed.inject(HttpTestingController)
      .expectOne('/api/v1/auth/login')
      .flush(null, { status: 426, statusText: 'x' });
    await pending;
    // then
    expect(seen).toEqual([{ value: '', type: 'password' }]);
  });
});
