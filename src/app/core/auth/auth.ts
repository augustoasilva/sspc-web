// Who is signed in (contracts/auth-client.md, data-model §AuthStatus). The saved identity is a
// local copy; the password is only an argument and a request body. Nothing is logged, and no
// error object is kept (FR-044).
import { HttpClient, HttpErrorResponse, HttpResponse } from '@angular/common/http';
import { DestroyRef, Injectable, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { firstValueFrom, timeout } from 'rxjs';
import type { components } from '../api/schema';
import { Connectivity } from '../connectivity';
import { SecureContext } from '../secure-context';
import { UnsavedWork } from '../unsaved-work';
import { AuthMeta, SavedUser } from './auth-meta';
import { isRouteIn, validateReturnPath } from './return-path';

type LoginRequest = components['schemas']['LoginRequest'];

export type AuthStatus = 'restoring' | 'authenticated' | 'unauthenticated';

export type SignInResult =
  // `returnTo` is the screen the person had asked for, already validated.
  | { outcome: 'ok'; returnTo: string | null }
  | { outcome: 'invalid-credentials' | 'offline' | 'insecure' | 'unavailable' }
  | { outcome: 'throttled'; waitSeconds?: number }
  // Another sign-in is in flight.
  | { outcome: 'ignored' };

export const LOGIN_TIMEOUT_MS = 20_000;
export const ME_TIMEOUT_MS = 10_000;
// The least time between the starts of two confirmations (FR-011).
export const CONFIRM_SPACING_MS = 30_000;

@Injectable({ providedIn: 'root' })
export class Auth {
  private readonly http = inject(HttpClient);
  private readonly meta = inject(AuthMeta);
  private readonly unsaved = inject(UnsavedWork);
  private readonly connectivity = inject(Connectivity);
  private readonly secureContext = inject(SecureContext);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);

  private readonly statusState = signal<AuthStatus>('restoring');
  private readonly userState = signal<SavedUser | null>(null);
  private readonly confirmedState = signal(false);
  private readonly endingState = signal(false);
  readonly status = this.statusState.asReadonly();
  readonly user = this.userState.asReadonly();
  readonly confirmed = this.confirmedState.asReadonly();
  readonly ending = this.endingState.asReadonly();

  private restoring: Promise<void> | undefined;
  private signingIn = false;
  // Counts changes of account, so that an answer asked for before one is not applied to it.
  private generation = 0;
  private watching = false;
  private checking: Promise<void> | undefined;
  private lastCheckStart = -Infinity;
  private trailingCheck: ReturnType<typeof setTimeout> | undefined;
  private guardCheck: Promise<void> | undefined;

  constructor() {
    this.destroyRef.onDestroy(() => clearTimeout(this.trailingCheck));
  }

  // Reads the saved identity, once. It makes no request.
  restore(): Promise<void> {
    return (this.restoring ??= this.readSaved());
  }

  // Asks the server, in the background, who is signed in. A `200` refreshes the saved copy, or
  // rebuilds it; no other answer changes anything, and a `401` is the interceptor's to act on.
  confirm(): Promise<void> {
    if (!this.connectivity.online()) return Promise.resolve();
    const wait = this.lastCheckStart + CONFIRM_SPACING_MS - Date.now();
    if (this.checking || wait > 0) {
      this.trailingCheck ??= setTimeout(
        () => {
          this.trailingCheck = undefined;
          void this.confirm();
        },
        wait > 0 ? wait : CONFIRM_SPACING_MS,
      );
      return this.checking ?? Promise.resolve();
    }
    return this.check(ME_TIMEOUT_MS);
  }

  // Called once the first screen is shown: confirms a restored identity, then again on each
  // return to the foreground or to the network. There is no periodic check.
  startConfirming(): void {
    if (this.watching) return;
    this.watching = true;
    const onVisibility = () => {
      if (document.visibilityState === 'visible') void this.confirm();
    };
    const onOnline = () => void this.confirm();
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('online', onOnline);
    this.destroyRef.onDestroy(() => {
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('online', onOnline);
    });
    if (this.statusState() === 'authenticated' && !this.confirmedState()) void this.confirm();
  }

  // For the guard, when nothing is saved: the cookie may still be good. It asks once per run.
  identityCheck(timeoutMs: number): Promise<void> {
    if (!this.connectivity.online()) return Promise.resolve();
    return (this.guardCheck ??= this.check(timeoutMs));
  }

  // `onLoginSettled` runs as soon as the login request has ended, before the identity is asked
  // for, so that the caller can clear the password (FR-008).
  async signIn(
    email: string,
    password: string,
    onLoginSettled?: () => void,
  ): Promise<SignInResult> {
    if (this.signingIn) return { outcome: 'ignored' };
    if (!this.secureContext.secure) return { outcome: 'insecure' };
    if (!this.connectivity.online()) return { outcome: 'offline' };
    this.signingIn = true;
    try {
      const failure = await this.logIn({ email: email.trim(), password });
      onLoginSettled?.();
      return failure ?? (await this.identify());
    } finally {
      this.signingIn = false;
    }
  }

  private async readSaved(): Promise<void> {
    try {
      await this.meta.expireStale();
      const user = await this.meta.readUser();
      if (user) {
        this.establish(user);
        return;
      }
    } catch {
      // Storage that cannot be read holds no identity.
    }
    this.statusState.set('unauthenticated');
  }

  // Null when the server accepted the credentials.
  private async logIn(body: LoginRequest): Promise<SignInResult | null> {
    try {
      const response = await firstValueFrom(
        this.http
          .post('/api/v1/auth/login', body, { observe: 'response' })
          .pipe(timeout(LOGIN_TIMEOUT_MS)),
      );
      return isRedirected(response) ? { outcome: 'unavailable' } : null;
    } catch (error) {
      return loginFailure(error);
    }
  }

  // One request at a time: a second caller shares the one in flight.
  private check(timeoutMs: number): Promise<void> {
    return (this.checking ??= this.applyIdentity(timeoutMs).finally(() => {
      this.checking = undefined;
    }));
  }

  private async applyIdentity(timeoutMs: number): Promise<void> {
    this.lastCheckStart = Date.now();
    const generation = this.generation;
    const stale = () => generation !== this.generation || this.signingIn;
    try {
      const user = await this.fetchMe(timeoutMs);
      if (!user || stale()) return;
      if (!isSameUser(this.userState(), user)) await this.meta.saveUser(user);
      if (stale()) return;
      this.establish(user);
      this.confirmedState.set(true);
    } catch {
      // Not an answer about the session: everything stays as it is (FR-015).
    }
  }

  // Null when the answer is not the identity.
  private async fetchMe(timeoutMs: number): Promise<SavedUser | null> {
    const response = await firstValueFrom(
      this.http.get<unknown>('/api/v1/me', { observe: 'response' }).pipe(timeout(timeoutMs)),
    );
    return isRedirected(response) ? null : readMe(response.body);
  }

  // Asks who signed in; only a complete answer saves anything.
  private async identify(): Promise<SignInResult> {
    try {
      const user = await this.fetchMe(ME_TIMEOUT_MS);
      if (!user) return { outcome: 'unavailable' };
      const returnTo = await this.meta.readReturnTo(user.id);
      await this.meta.saveUser(user);
      await this.meta.removeLastEmail();
      await this.meta.removeReturnTo();
      this.establish(user);
      this.confirmedState.set(true);
      return {
        outcome: 'ok',
        returnTo: validateReturnPath(returnTo, (path) => isRouteIn(this.router.config, path)),
      };
    } catch {
      return { outcome: 'unavailable' };
    }
  }

  private establish(user: SavedUser): void {
    if (this.userState()?.id !== user.id) this.generation += 1;
    this.unsaved.setOwner(user.id);
    this.userState.set(user);
    this.statusState.set('authenticated');
  }
}

function isSameUser(saved: SavedUser | null, user: SavedUser): boolean {
  return saved?.id === user.id && saved.name === user.name && saved.email === user.email;
}

function isRedirected(response: HttpResponse<unknown>): boolean {
  return response.redirected === true;
}

function readMe(body: unknown): SavedUser | null {
  if (typeof body !== 'object' || body === null) return null;
  const { id, name, email } = body as Record<string, unknown>;
  if (typeof id !== 'string' || !id || typeof name !== 'string' || typeof email !== 'string') {
    return null;
  }
  return { id, name, email };
}

// By status only (research R-03).
function loginFailure(error: unknown): SignInResult {
  const status = error instanceof HttpErrorResponse ? error.status : 0;
  if (status === 401) return { outcome: 'invalid-credentials' };
  if (status !== 429) return { outcome: 'unavailable' };
  const waitSeconds = retryAfter((error as HttpErrorResponse).headers.get('Retry-After'));
  return waitSeconds === undefined
    ? { outcome: 'throttled' }
    : { outcome: 'throttled', waitSeconds };
}

// A positive number of seconds, rounded up; anything else is no wait.
function retryAfter(header: string | null): number | undefined {
  if (!header || !/^\d+(\.\d+)?$/.test(header.trim())) return undefined;
  const seconds = Math.ceil(Number(header));
  return seconds > 0 && Number.isFinite(seconds) ? seconds : undefined;
}
