// The sign-in page (spec Story 1, research R-01). The password lives only in its form control
// until the request ends (FR-008).
import {
  Component,
  DestroyRef,
  ElementRef,
  computed,
  effect,
  inject,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import {
  LucideArrowRight,
  LucideCircleX,
  LucideClock,
  LucideInfo,
  LucideLock,
  LucideTriangleAlert,
  LucideUtensils,
  LucideWifiOff,
} from '@lucide/angular';
import { Auth, SignInResult } from '@sspc/core/auth/auth';
import { SecureContext } from '@sspc/core/secure-context';
import { SspcBanner } from '@sspc/ui/banner/banner';
import { SspcButton } from '@sspc/ui/button/button';
import { SspcFormError } from '@sspc/ui/form-error/form-error';
import { SspcTextField } from '@sspc/ui/text-field/text-field';

type Failure = Exclude<SignInResult['outcome'], 'ok' | 'ignored'> | 'session-ended';

// Copy of research R-01. It names no status code, threshold or limiter (FR-005).
const BANNERS: Record<Failure, { tone: 'info' | 'error'; text: string }> = {
  'session-ended': {
    tone: 'info',
    text: 'Sua sessão terminou. Entre de novo; o que você escreveu foi mantido.',
  },
  'invalid-credentials': { tone: 'error', text: 'E-mail ou senha incorretos.' },
  offline: { tone: 'info', text: 'Sem conexão. Para entrar é preciso estar online.' },
  insecure: { tone: 'error', text: 'Para entrar, use uma conexão segura.' },
  unavailable: {
    tone: 'error',
    text: 'Não foi possível entrar agora. Tente de novo em instantes.',
  },
  throttled: { tone: 'error', text: 'Muitas tentativas. Tente de novo mais tarde.' },
};

const EMAIL_MAX = 254;
const PASSWORD_MAX = 128;
// The local part is dot-separated atoms of the characters an address may carry unquoted (letters,
// digits and a fixed set of signs), or one quoted string; the domain is dot-separated labels
// of letters, digits and inner hyphens.
const ATOM = "[\\p{L}\\p{M}\\p{N}!#$%&'*+/=?^_`{|}~-]+";
const LOCAL = `(?:"[^"\\s@]+"|${ATOM}(\\.${ATOM})*)`;
const LABEL = '[\\p{L}\\p{N}](?:[\\p{L}\\p{M}\\p{N}-]*[\\p{L}\\p{M}\\p{N}])?';
const EMAIL_SHAPE = new RegExp(`^${LOCAL}@${LABEL}(\\.${LABEL})*$`, 'u');

// Messages of data-model §Validation rules; empty when the value is acceptable.
function emailProblem(value: string): string {
  const email = value.trim();
  if (!email) return 'Informe seu e-mail.';
  if (email.length > EMAIL_MAX) return 'O e-mail deve ter até 254 caracteres.';
  return EMAIL_SHAPE.test(email) ? '' : 'Digite um e-mail válido.';
}

function passwordProblem(value: string): string {
  if (!value) return 'Informe sua senha.';
  return value.length > PASSWORD_MAX ? 'A senha deve ter até 128 caracteres.' : '';
}

@Component({
  selector: 'sspc-login',
  imports: [
    ReactiveFormsModule,
    LucideArrowRight,
    LucideCircleX,
    LucideClock,
    LucideInfo,
    LucideLock,
    LucideTriangleAlert,
    LucideUtensils,
    LucideWifiOff,
    SspcBanner,
    SspcButton,
    SspcFormError,
    SspcTextField,
  ],
  templateUrl: './login.html',
  styleUrl: './login.scss',
  host: { '[style.--sspc-keyboard-inset.px]': 'keyboardInset()' },
})
export class LoginPage {
  private readonly auth = inject(Auth);
  private readonly router = inject(Router);
  private readonly element = inject<ElementRef<HTMLElement>>(ElementRef);

  protected readonly form = new FormGroup({
    email: new FormControl('', { nonNullable: true }),
    password: new FormControl('', { nonNullable: true }),
  });
  protected readonly emailError = signal('');
  protected readonly passwordError = signal('');
  protected readonly busy = signal(false);
  protected readonly keyboardInset = signal(0);
  // At most one banner. An insecure origin says so before anything is typed (FR-042).
  private readonly failure = signal<Failure | null>(null);
  // Seconds left of a server-given wait; submit is disabled until it is zero.
  protected readonly waitSeconds = signal(0);
  private countdown: ReturnType<typeof setInterval> | undefined;
  protected readonly banner = computed(() => {
    const kind = this.failure();
    if (!kind) return null;
    const seconds = this.waitSeconds();
    const unit = seconds === 1 ? 'segundo' : 'segundos';
    const text = seconds
      ? `Muitas tentativas. Tente de novo em ${seconds} ${unit}.`
      : BANNERS[kind].text;
    return { kind, tone: BANNERS[kind].tone, text };
  });
  private readonly emailField = viewChild.required<SspcTextField>('emailField');
  private readonly passwordField = viewChild.required<SspcTextField>('passwordField');

  constructor() {
    const { email, password } = this.form.controls;
    email.valueChanges.pipe(takeUntilDestroyed()).subscribe(() => this.emailError.set(''));
    password.valueChanges.pipe(takeUntilDestroyed()).subscribe(() => this.passwordError.set(''));
    const destroyRef = inject(DestroyRef);
    destroyRef.onDestroy(() => {
      password.setValue('');
      clearInterval(this.countdown);
    });
    this.followKeyboard(destroyRef);
    this.explainArrival();
  }

  // Says why the person is here, and fills the address of an ended session while it may be
  // kept: a field the person has not edited follows it, so it empties at expiry (FR-019).
  private explainArrival(): void {
    const ended = this.auth.takeSessionEnded();
    if (!inject(SecureContext).secure) this.failure.set('insecure');
    else if (ended) this.failure.set('session-ended');
    void this.auth.refreshPrefill();
    const { email } = this.form.controls;
    let kept = false;
    effect(() => {
      const prefill = this.auth.prefillEmail();
      // What was kept of the ended session has expired or been removed by another view, and
      // the explanation goes with it.
      if (kept && prefill === null && untracked(this.failure) === 'session-ended') {
        this.failure.set(null);
      }
      kept = prefill !== null;
      if (!email.dirty) email.setValue(prefill ?? '');
    });
  }

  protected async submit(): Promise<void> {
    if (this.busy() || this.waitSeconds()) return;
    const { email, password } = this.form.getRawValue();
    this.emailError.set(emailProblem(email));
    this.passwordError.set(passwordProblem(password));
    if (this.emailError()) return this.emailField().focus();
    if (this.passwordError()) return this.passwordField().focus();

    this.failure.set(null);
    this.busy.set(true);
    const result = await this.auth.signIn(email.trim(), password, () => this.clearPassword());
    this.busy.set(false);
    // A refusal keeps the address that was refused, even if it was edited meanwhile.
    if (result.outcome === 'invalid-credentials') this.form.controls.email.setValue(email);
    await this.handle(result);
  }

  private async handle(result: SignInResult): Promise<void> {
    if (result.outcome === 'ignored') return;
    if (result.outcome === 'ok') {
      await this.router.navigateByUrl(result.returnTo ?? '/', { replaceUrl: true });
      return;
    }
    this.failure.set(result.outcome);
    if (result.outcome === 'invalid-credentials') this.passwordField().focus();
    if (result.outcome === 'throttled' && result.waitSeconds) this.wait(result.waitSeconds);
  }

  // Counts from a deadline, so that time spent in the background is counted too.
  private wait(seconds: number): void {
    const deadline = Date.now() + seconds * 1000;
    this.waitSeconds.set(seconds);
    this.countdown = setInterval(() => {
      const left = Math.max(0, Math.ceil((deadline - Date.now()) / 1000));
      if (!left) {
        clearInterval(this.countdown);
        this.failure.set(null);
      }
      this.waitSeconds.set(left);
    }, 1000);
  }

  private clearPassword(): void {
    this.form.controls.password.setValue('');
    this.passwordField().mask();
  }

  // The on-screen keyboard shrinks the visual viewport and not the layout. Room is added under
  // the form, and the button and the focused field are brought back into view (FR-037).
  private followKeyboard(destroyRef: DestroyRef): void {
    const viewport = window.visualViewport;
    if (!viewport) return;
    const onResize = () => {
      this.keyboardInset.set(
        Math.max(0, window.innerHeight - viewport.height - viewport.offsetTop),
      );
      const host = this.element.nativeElement;
      const focused = document.activeElement;
      if (!focused || !host.contains(focused)) return;
      // The field is last, so that it wins when both do not fit.
      host.querySelector('button[type="submit"]')?.scrollIntoView({ block: 'nearest' });
      focused.scrollIntoView({ block: 'nearest' });
    };
    viewport.addEventListener('resize', onResize);
    destroyRef.onDestroy(() => viewport.removeEventListener('resize', onResize));
  }
}
