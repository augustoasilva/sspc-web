// Who is signed in (contracts/auth-client.md, data-model §AuthStatus). The saved identity is a
// local copy; the password is only an argument and a request body. Nothing is logged, and no
// error object is kept (FR-044).
import { HttpClient, HttpErrorResponse, HttpResponse } from '@angular/common/http';
import { Injectable, inject, signal } from '@angular/core';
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

@Injectable({ providedIn: 'root' })
export class Auth {
  private readonly http = inject(HttpClient);
  private readonly meta = inject(AuthMeta);
  private readonly unsaved = inject(UnsavedWork);
  private readonly connectivity = inject(Connectivity);
  private readonly secureContext = inject(SecureContext);
  private readonly router = inject(Router);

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

  // Reads the saved identity, once. It makes no request.
  restore(): Promise<void> {
    return (this.restoring ??= this.readSaved());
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

  // Asks who signed in; only a complete answer saves anything.
  private async identify(): Promise<SignInResult> {
    try {
      const response = await firstValueFrom(
        this.http.get<unknown>('/api/v1/me', { observe: 'response' }).pipe(timeout(ME_TIMEOUT_MS)),
      );
      const user = isRedirected(response) ? null : readMe(response.body);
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
    this.unsaved.setOwner(user.id);
    this.userState.set(user);
    this.statusState.set('authenticated');
  }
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
