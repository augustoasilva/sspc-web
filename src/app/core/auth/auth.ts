// Who is signed in (contracts/auth-client.md, data-model §AuthStatus). The saved identity is a
// local copy; the password is only an argument and a request body. Nothing is logged, and no
// error object is kept (FR-044).
import { HttpClient, HttpContext, HttpErrorResponse, HttpResponse } from '@angular/common/http';
import { DestroyRef, Injectable, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { firstValueFrom, timeout } from 'rxjs';
import type { components } from '../api/schema';
import { Connectivity } from '../connectivity';
import { SecureContext } from '../secure-context';
import { TypingPause } from '../typing-pause';
import { UnsavedWork } from '../unsaved-work';
import { AUTH_CHANNEL } from './auth-channel';
import { AuthMeta, PREFILL_TTL_MS, SavedUser } from './auth-meta';
import { BEFORE_UPDATE } from './before-update';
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

// `signed-out` only when the server confirmed it; `ignored` while another is under way.
export type SignOutOutcome = 'signed-out' | 'offline' | 'save-blocked' | 'failed' | 'ignored';

export const LOGIN_TIMEOUT_MS = 20_000;
export const LOGOUT_TIMEOUT_MS = 15_000;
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
  // Injected at start-up with this service, so that it sees every keystroke.
  private readonly typingPause = inject(TypingPause);
  private readonly channel = inject(AUTH_CHANNEL);

  private readonly statusState = signal<AuthStatus>('restoring');
  private readonly userState = signal<SavedUser | null>(null);
  private readonly confirmedState = signal(false);
  private readonly endingState = signal(false);
  // Counts local sessions, so that an answer asked for in an earlier one is not applied.
  private readonly generationState = signal(0);
  private readonly saveBlockedState = signal(false);
  private readonly prefillState = signal<string | null>(null);
  readonly status = this.statusState.asReadonly();
  readonly user = this.userState.asReadonly();
  readonly confirmed = this.confirmedState.asReadonly();
  readonly ending = this.endingState.asReadonly();
  readonly generation = this.generationState.asReadonly();
  // A session end or a sign-out is held up because typed text could not be saved (FR-016a).
  readonly saveBlocked = this.saveBlockedState.asReadonly();
  // The address of the session the server ended, while its 24 hours last (FR-019).
  readonly prefillEmail = this.prefillState.asReadonly();

  private restoring: Promise<void> | undefined;
  private signingIn = false;
  private signingOut = false;
  // The records a session end is writing, and the logout that has been sent.
  private forgetting: Promise<void> = Promise.resolve();
  // Settles when the transition under way, if any, is over.
  private ended: Promise<void> = Promise.resolve();
  private sentSignOut: Promise<unknown> | undefined;
  private sessionExpired = false;
  private held = false;
  private releaseWaiters: (() => void)[] = [];
  private retries: (() => void)[] = [];
  // Transitions under way; a sign-out can finish while a session end is still held.
  private transitions = 0;
  private signOutsElsewhere = 0;
  // The identity being written, if any, so that a recheck reads what is left of it.
  private identityWrite: Promise<unknown> = Promise.resolve();
  private expiryTimer: ReturnType<typeof setTimeout> | undefined;
  private watching = false;
  private checking: Promise<void> | undefined;
  private lastCheckStart = -Infinity;
  private trailingCheck: ReturnType<typeof setTimeout> | undefined;
  private guardCheck: Promise<void> | undefined;

  constructor() {
    this.destroyRef.onDestroy(() => {
      clearTimeout(this.trailingCheck);
      clearTimeout(this.expiryTimer);
    });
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
      if (document.visibilityState !== 'visible') return;
      void this.refreshPrefill();
      void this.confirm();
    };
    const onOnline = () => void this.confirm();
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('online', onOnline);
    this.destroyRef.onDestroy(() => {
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('online', onOnline);
    });
    if (this.statusState() === 'authenticated') {
      if (!this.confirmedState()) void this.confirm();
    } else {
      // Sign-in opened directly, with nothing saved: the cookie may still be good (FR-007).
      // A guard that has already asked is not asked again.
      void this.identityCheck(ME_TIMEOUT_MS);
    }
  }

  // For the guard, when nothing is saved: the cookie may still be good. It asks once per run.
  identityCheck(timeoutMs: number): Promise<void> {
    if (!this.connectivity.online()) return Promise.resolve();
    return (this.guardCheck ??= this.check(timeoutMs));
  }

  // The server no longer accepts the session: save what was typed, drop the identity and ask
  // to sign in again. `generation` is the session the refused request was sent in.
  sessionEnded(generation = this.generationState()): Promise<void> {
    if (this.endingState() || this.statusState() !== 'authenticated') return Promise.resolve();
    if (generation !== this.generationState()) return Promise.resolve();
    return this.end(() => this.endSession());
  }

  // Asked when another view signed out or this page came back from the back-forward cache:
  // does the saved copy still name the person shown? It makes no request. False when that
  // cannot be told, so that nothing private is uncovered.
  async recheck(): Promise<boolean> {
    await this.restore();
    await this.identityWrite;
    await this.ended;
    const shown = this.userState();
    if (!shown) {
      // A guest screen: what was kept for an ended session may have gone meanwhile.
      await this.refreshPrefill();
      if (this.prefillState() === null) this.sessionExpired = false;
      return true;
    }
    let saved: SavedUser | null;
    try {
      saved = await this.meta.readUser();
    } catch {
      return false;
    }
    // A transition that started during the read is waited for, and the question asked again.
    if (this.endingState() || this.userState()?.id !== shown.id) return this.recheck();
    if (saved?.id !== shown.id) await this.end(() => this.leave());
    return true;
  }

  // Another view signed out: identity answers already asked for, and an account change waiting
  // here for a save, are out of date.
  noteSignOutElsewhere(): void {
    this.signOutsElsewhere += 1;
  }

  // Queried at the moment of the request (FR-024).
  signOutNeedsWarning(): Promise<boolean> {
    return this.unsaved.hasUnsynced();
  }

  // Signs out only with the server's confirmation; the outbox is never touched (FR-023).
  async signOut(): Promise<SignOutOutcome> {
    if (this.signingOut || this.endingState() || this.statusState() !== 'authenticated') {
      return 'ignored';
    }
    if (!this.connectivity.online()) return 'offline';
    this.signingOut = true;
    try {
      this.saveBlockedState.set(false);
      await this.typingPause.idle();
      if ((await this.unsaved.flushAll()).length) {
        this.saveBlockedState.set(true);
        return 'save-blocked';
      }
      const sent = this.logOut();
      this.sentSignOut = sent;
      return await sent;
    } finally {
      this.sentSignOut = undefined;
      this.signingOut = false;
    }
  }

  // Resolves once a logout already sent has finished and its cleanup has run (FR-032).
  async settleSignOut(): Promise<void> {
    await this.sentSignOut?.catch(() => undefined);
  }

  retrySessionEnd(): void {
    for (const resolve of this.retries.splice(0)) resolve();
  }

  // While held, a session end removes nothing and goes nowhere: a forced update goes first.
  holdSessionEnd(): void {
    this.held = true;
  }

  releaseSessionEnd(): void {
    this.held = false;
    for (const resolve of this.releaseWaiters.splice(0)) resolve();
  }

  // True once after a session end, for the sign-in screen to explain it once.
  takeSessionEnded(): boolean {
    const ended = this.sessionExpired;
    this.sessionExpired = false;
    return ended;
  }

  // Deletes what has expired and sets one timer for what expires next; there is no poll.
  async refreshPrefill(): Promise<void> {
    try {
      await this.meta.expireStale();
      const last = await this.meta.readLastEmail();
      const next = await this.meta.nextExpiry();
      clearTimeout(this.expiryTimer);
      this.prefillState.set(last?.email ?? null);
      if (next !== null) {
        this.expiryTimer = setTimeout(() => void this.refreshPrefill(), next - Date.now());
      }
    } catch {
      this.prefillState.set(null);
    }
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
      const failure = await this.logIn({ email: email.trim(), password }, onLoginSettled);
      onLoginSettled?.();
      return failure ?? (await this.identify());
    } finally {
      this.signingIn = false;
    }
  }

  // The identity is read first, so that a signed-in person waits for nothing else (FR-009).
  private async readSaved(): Promise<void> {
    try {
      const user = await this.meta.readUser();
      if (user) {
        this.establish(user);
        void this.refreshPrefill();
        return;
      }
    } catch {
      // Storage that cannot be read holds no identity.
    }
    // A guest sees nothing that has expired.
    await this.refreshPrefill();
    this.statusState.set('unauthenticated');
  }

  // Null when the server accepted the credentials.
  private async logIn(
    body: LoginRequest,
    beforeUpdate: () => void = () => undefined,
  ): Promise<SignInResult | null> {
    try {
      const response = await firstValueFrom(
        this.http
          .post('/api/v1/auth/login', body, {
            observe: 'response',
            redirect: 'error',
            context: new HttpContext().set(BEFORE_UPDATE, beforeUpdate),
          })
          .pipe(timeout(LOGIN_TIMEOUT_MS)),
      );
      return response.status !== 204 || isRedirected(response) ? { outcome: 'unavailable' } : null;
    } catch (error) {
      return loginFailure(error);
    }
  }

  // Everything that ends or changes the local session; `ending` while any of it is under way.
  private end(steps: () => Promise<void>): Promise<void> {
    this.transitions += 1;
    this.endingState.set(true);
    const run = steps().finally(() => {
      this.transitions -= 1;
      if (!this.transitions) this.endingState.set(false);
    });
    this.ended = Promise.all([this.ended, run.catch(() => undefined)]).then(() => undefined);
    return run;
  }

  private async endSession(): Promise<void> {
    const started = this.generationState();
    await this.saveTypedText();
    // A sign-out confirmed meanwhile has already removed everything.
    if (this.statusState() !== 'authenticated' || this.generationState() !== started) return;
    const user = this.userState();
    this.generationState.update((current) => current + 1);
    const ended = this.generationState();
    this.forgetting = (async () => {
      if (user) await this.forget(user);
      await this.refreshPrefill();
    })();
    await this.forgetting;
    // What was typed while the records were written.
    await this.saveTypedText();
    if (this.generationState() !== ended) return;
    this.sessionExpired = true;
    await this.showSignIn();
  }

  // The saved copy no longer names the person shown. Who it names is read again after the
  // save, which may have waited through further changes.
  private async leave(): Promise<void> {
    const started = this.generationState();
    const latest = await this.saveThenRead();
    // A sign-out confirmed meanwhile has already done the rest.
    if (this.generationState() === started) await this.follow(latest);
  }

  // Saves what was typed and reads who is saved, until nothing was typed during the read.
  private async saveThenRead(): Promise<SavedUser | null> {
    for (;;) {
      await this.saveTypedText();
      const saved = await this.meta.readUser();
      if (!this.unsaved.hasUnsaved()) return saved;
    }
  }

  private async follow(saved: SavedUser | null): Promise<void> {
    if (saved) {
      this.establish(saved);
      return;
    }
    this.generationState.update((current) => current + 1);
    await this.refreshPrefill();
    await this.showSignIn();
  }

  private async showSignIn(): Promise<void> {
    this.unsaved.setOwner(null);
    this.userState.set(null);
    this.confirmedState.set(false);
    this.statusState.set('unauthenticated');
    await this.router.navigateByUrl('/entrar', { replaceUrl: true });
  }

  private async logOut(): Promise<SignOutOutcome> {
    try {
      const response = await firstValueFrom(
        this.http
          .post('/api/v1/auth/logout', {}, { observe: 'response', redirect: 'error' })
          .pipe(timeout(LOGOUT_TIMEOUT_MS)),
      );
      if (response.status !== 204 || isRedirected(response)) return 'failed';
    } catch {
      return 'failed';
    }
    await this.end(() => this.clearSignedOut());
    return 'signed-out';
  }

  // After the server's `204`: nothing that names the person stays on the device (FR-026).
  private async clearSignedOut(): Promise<void> {
    // The session end itself may be held by a forced update that is waiting for this sign-out,
    // so only its writes are waited for. The new generation stops the rest of it.
    this.generationState.update((current) => current + 1);
    await this.forgetting.catch(() => undefined);
    // A removal that fails stays pending in `AuthMeta`, which hides the record until it goes.
    await this.meta.removeUser();
    await this.meta.removeLastEmail();
    await this.meta.removeReturnTo();
    await this.refreshPrefill();
    this.sessionExpired = false;
    this.channel?.postMessage('signed-out');
    // What was typed while the logout was on its way stays on screen until it is saved under
    // its writer. A hold is not waited for: the forced update is waiting for this sign-out.
    if (this.unsaved.hasUnsaved()) await this.saveTypedText({ honourHold: false });
    await this.showSignIn();
  }

  // One request at a time: a second caller shares the one in flight.
  private check(timeoutMs: number): Promise<void> {
    return (this.checking ??= this.applyIdentity(timeoutMs).finally(() => {
      this.checking = undefined;
    }));
  }

  private async applyIdentity(timeoutMs: number): Promise<void> {
    this.lastCheckStart = Date.now();
    const generation = this.generationState();
    const signOuts = this.signOutsElsewhere;
    const stale = () =>
      generation !== this.generationState() ||
      signOuts !== this.signOutsElsewhere ||
      this.signingIn ||
      this.signingOut ||
      this.endingState();
    try {
      const user = await this.fetchMe(timeoutMs);
      if (!user || stale()) return;
      const shown = this.userState();
      if (shown && shown.id !== user.id) {
        await this.end(() => this.switchTo(user, generation, signOuts));
        return;
      }
      if (!isSameUser(shown, user) && (await this.saveIdentity(user, signOuts)) === null) return;
      if (stale()) return;
      this.establish(user);
      this.confirmedState.set(true);
      if (!shown) await this.leaveSignIn(user, signOuts);
    } catch {
      // Not an answer about the session: everything stays as it is (FR-015).
    }
  }

  // Another account answers for the cookie: what the person shown typed is saved under their
  // own account before anything changes hands (FR-020, FR-021). The new account is written only
  // if nothing happened to the saved copy in the meantime.
  private async switchTo(next: SavedUser, generation: number, signOuts: number): Promise<void> {
    const shown = this.userState()?.id;
    const current = () =>
      generation === this.generationState() && this.statusState() === 'authenticated';
    let saved = await this.saveThenRead();
    if (!current()) return;
    if (saved?.id === shown && signOuts === this.signOutsElsewhere) {
      await this.saveIdentity(next, signOuts);
      saved = await this.saveThenRead();
      if (!current()) return;
    }
    await this.follow(saved);
    if (saved?.id === next.id && signOuts === this.signOutsElsewhere) this.confirmedState.set(true);
  }

  // A background answer signed a guest in while the sign-in screen showed (FR-007).
  private async leaveSignIn(user: SavedUser, signOuts: number): Promise<void> {
    const onSignIn = () =>
      !this.router.currentNavigation() && this.router.url.split(/[?#]/)[0] === '/entrar';
    if (!onSignIn()) return;
    const generation = this.generationState();
    const returnTo = await this.readReturnPath(user.id).catch(() => null);
    const overtaken = () =>
      this.signingIn ||
      generation !== this.generationState() ||
      signOuts !== this.signOutsElsewhere;
    if (overtaken()) return;
    await this.forgetArrival();
    if (overtaken() || !onSignIn()) return;
    await this.router.navigateByUrl(returnTo ?? '/', { replaceUrl: true });
  }

  // Where this account asked to go, if it is still a screen of the app.
  private async readReturnPath(userId: string): Promise<string | null> {
    const returnTo = await this.meta.readReturnTo(userId);
    return validateReturnPath(returnTo, (path) => isRouteIn(this.router.config, path));
  }

  // Once someone is in, what was kept to get them in goes.
  private async forgetArrival(): Promise<void> {
    await this.meta.removeLastEmail();
    await this.meta.removeReturnTo();
    this.sessionExpired = false;
    await this.refreshPrefill();
  }

  // Null when the answer is not the identity.
  private async fetchMe(timeoutMs: number): Promise<SavedUser | null> {
    const response = await firstValueFrom(
      this.http
        .get<unknown>('/api/v1/me', { observe: 'response', redirect: 'error' })
        .pipe(timeout(timeoutMs)),
    );
    return response.status !== 200 || isRedirected(response) ? null : readMe(response.body);
  }

  // Asks who signed in; only a complete answer saves anything.
  private async identify(): Promise<SignInResult> {
    const signOuts = this.signOutsElsewhere;
    try {
      const user = await this.fetchMe(ME_TIMEOUT_MS);
      if (!user) return { outcome: 'unavailable' };
      const returnTo = await this.readReturnPath(user.id);
      const written = await this.saveIdentity(user, signOuts);
      if (written === null) return { outcome: 'unavailable' };
      await this.forgetArrival();
      if (signOuts !== this.signOutsElsewhere) {
        await this.meta.removeUser(written);
        return { outcome: 'unavailable' };
      }
      this.establish(user);
      this.confirmedState.set(true);
      return { outcome: 'ok', returnTo };
    } catch {
      return { outcome: 'unavailable' };
    }
  }

  // Saves an identity unless another view has signed out since it was asked for. Null when it
  // has, and then nothing of it is left, even if the sign-out arrived during the write; else the
  // mark of the write.
  private saveIdentity(user: SavedUser, signOuts: number): Promise<string | null> {
    const current = () => signOuts === this.signOutsElsewhere;
    const write = (async () => {
      if (!current()) return null;
      const written = await this.meta.saveUser(user);
      if (current()) return written;
      await this.meta.removeUser(written);
      return null;
    })();
    this.identityWrite = write.catch(() => undefined);
    return write;
  }

  // Waits for a typing pause and for every dirty field to be saved. A field that cannot be
  // saved blocks until a retry succeeds.
  private async saveTypedText({ honourHold = true } = {}): Promise<void> {
    const held = () => honourHold && this.held;
    for (;;) {
      if (honourHold) await this.released();
      await this.typingPause.idle();
      if (held()) continue;
      const blocked = await this.unsaved.flushAll();
      if (held()) continue;
      if (!blocked.length) break;
      this.saveBlockedState.set(true);
      await new Promise<void>((resolve) => this.retries.push(resolve));
    }
    this.saveBlockedState.set(false);
  }

  private released(): Promise<void> {
    if (!this.held) return Promise.resolve();
    return new Promise((resolve) => this.releaseWaiters.push(resolve));
  }

  // The name goes at once. The address and the screen are kept, for this account and 24 hours.
  private async forget(user: SavedUser): Promise<void> {
    const path = validateReturnPath(this.router.url, (pathname) =>
      isRouteIn(this.router.config, pathname),
    );
    try {
      await this.meta.removeUser();
      // Both records live for the same 24 hours.
      const expiresAt = Date.now() + PREFILL_TTL_MS;
      await this.meta.saveLastEmail(user.email, expiresAt);
      if (path) await this.meta.saveReturnTo(path, user.id, expiresAt);
      else await this.meta.removeReturnTo();
    } catch {
      // The session is over even when storage fails; a later 401 removes what stayed.
    }
  }

  private establish(user: SavedUser): void {
    if (this.userState()?.id !== user.id) this.generationState.update((current) => current + 1);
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
