// Test doubles for the shell (research R-24). jsdom implements none of
// isSecureContext, navigator.storage and navigator.serviceWorker, so each is faked here.
import { signal, computed, WritableSignal, Signal } from '@angular/core';
import { Subject } from 'rxjs';
import { SwUpdate, UnrecoverableStateEvent, VersionEvent } from '@angular/service-worker';
import { provideRouter } from '@angular/router';
import { Connectivity } from '@sspc/core/connectivity';
import type { AuthStatus, SignInResult, SignOutOutcome } from '@sspc/core/auth/auth';
import type { SavedUser } from '@sspc/core/auth/auth-meta';

// Controllable stand-in for Angular's SwUpdate.
export class FakeSwUpdate {
  readonly isEnabled = true;
  readonly versionUpdates = new Subject<VersionEvent>();
  readonly unrecoverable = new Subject<UnrecoverableStateEvent>();
  checkCount = 0;
  // `false` covers two things in the real worker: nothing newer, which it also reports as an
  // event, and a manifest or download it could not get, which `unreachable` stands for.
  checkResult: boolean | 'reject' | 'unreachable' | 'hang' = true;
  // Settles a `hang` check.
  finishCheck: (found: boolean) => void = () => undefined;
  activateCount = 0;
  activateResult: 'resolve' | 'reject' = 'resolve';

  checkForUpdate(): Promise<boolean> {
    this.checkCount += 1;
    if (this.checkResult === 'reject') return Promise.reject(new Error('update check failed'));
    if (this.checkResult === 'hang') {
      return new Promise((resolve) => (this.finishCheck = resolve));
    }
    if (this.checkResult === 'unreachable') return Promise.resolve(false);
    if (!this.checkResult) {
      this.versionUpdates.next({ type: 'NO_NEW_VERSION_DETECTED' } as VersionEvent);
    }
    return Promise.resolve(this.checkResult);
  }

  activateUpdate(): Promise<boolean> {
    this.activateCount += 1;
    return this.activateResult === 'resolve'
      ? Promise.resolve(true)
      : Promise.reject(new Error('activate failed'));
  }

  emitVersionReady(): void {
    this.versionUpdates.next({
      type: 'VERSION_READY',
      currentVersion: { hash: 'a' },
      latestVersion: { hash: 'b' },
    } as VersionEvent);
  }

  emitUnrecoverable(): void {
    this.unrecoverable.next({
      type: 'UNRECOVERABLE_STATE',
      reason: 'test',
    } as UnrecoverableStateEvent);
  }
}

// Controllable connectivity, with the same public shape as the real service (T031).
export class FakeConnectivity {
  readonly online: WritableSignal<boolean>;
  readonly label: Signal<string>;
  readonly valueLabel: Signal<string>;

  constructor(initial = true) {
    this.online = signal(initial);
    this.label = computed(() => (this.online() ? 'Conectado' : 'Sem conexão'));
    this.valueLabel = computed(() => (this.online() ? 'Online' : 'Offline'));
  }

  setOnline(value: boolean): void {
    this.online.set(value);
  }
}

// Fake secure context: secure by default; set `secure = false` to test the notice.
export class FakeSecureContext {
  secure = true;
  readonly message =
    'Conexão insegura. Abra o endereço HTTPS confiável para instalar e usar offline.';
}

export class FakeUnsavedSource {
  readonly dirty = signal(true);
  flushResult: 'resolve' | 'reject';
  readonly flush?: () => Promise<void>;

  constructor(result: 'resolve' | 'reject' | 'absent' = 'resolve') {
    this.flushResult = result === 'reject' ? 'reject' : 'resolve';
    if (result !== 'absent') {
      this.flush = async () => {
        if (this.flushResult === 'reject') {
          throw new Error('save failed');
        }
        this.dirty.set(false);
      };
    }
  }
}

export class FakeTypingPause {
  private readonly waiters: (() => void)[] = [];

  idle(): Promise<void> {
    return new Promise<void>((resolve) => this.waiters.push(resolve));
  }

  resolve(): void {
    for (const resolve of this.waiters.splice(0)) {
      resolve();
    }
  }
}

export class FakeBroadcast<T = unknown> {
  readonly posted: T[] = [];
  onmessage: ((event: MessageEvent<T>) => void) | null = null;

  postMessage(message: T): void {
    this.posted.push(structuredClone(message));
  }

  receive(message: T): void {
    this.onmessage?.(new MessageEvent('message', { data: structuredClone(message) }));
  }

  close(): void {
    this.onmessage = null;
  }
}

// Fake navigator.storage for StoragePersistence.
export class FakeStorage {
  persistedValue = false;
  persistResult = true;
  persistCalls = 0;

  persisted(): Promise<boolean> {
    return Promise.resolve(this.persistedValue);
  }

  persist(): Promise<boolean> {
    this.persistCalls += 1;
    return Promise.resolve(this.persistResult);
  }
}

// Installs a fake navigator.storage for one test; returns the fake to inspect.
export function installFakeStorage(): FakeStorage {
  const fake = new FakeStorage();
  Object.defineProperty(navigator, 'storage', { value: fake, configurable: true });
  return fake;
}

// Providers for a shell test. Pass overrides to change the defaults.
export function provideShellFakes(
  overrides: { swUpdate?: FakeSwUpdate; connectivity?: FakeConnectivity } = {},
) {
  return [
    provideRouter([]),
    { provide: SwUpdate, useValue: overrides.swUpdate ?? new FakeSwUpdate() },
    { provide: Connectivity, useValue: overrides.connectivity ?? new FakeConnectivity() },
  ];
}

// Stand-in for Auth: the test sets the status and the answer of the next sign-in.
export class FakeAuth {
  readonly status: WritableSignal<AuthStatus>;
  readonly user = signal<SavedUser | null>(null);
  restored: Promise<void> = Promise.resolve();
  readonly signInCalls: { email: string; password: string }[] = [];
  // The login request settles when the test calls this, as Auth does before asking for /me.
  settle: () => void = () => undefined;
  answer: (result: SignInResult) => void = () => undefined;
  readonly identityChecks: number[] = [];
  identityConfirms = false;
  confirmStarts = 0;
  readonly prefillEmail = signal<string | null>(null);
  readonly saveBlocked = signal(false);
  readonly ending = signal(false);
  readonly generation = signal(1);
  sessionExpired = false;
  readonly sessionEndedCalls: number[] = [];
  retryCalls = 0;
  prefillRefreshes = 0;

  constructor(status: AuthStatus = 'authenticated') {
    this.status = signal(status);
  }

  restore(): Promise<void> {
    return this.restored;
  }

  identityCheck(timeoutMs: number): Promise<void> {
    this.identityChecks.push(timeoutMs);
    if (this.identityConfirms) this.status.set('authenticated');
    return Promise.resolve();
  }

  startConfirming(): void {
    this.confirmStarts += 1;
  }

  sessionEnded(generation: number): Promise<void> {
    this.sessionEndedCalls.push(generation);
    return Promise.resolve();
  }

  retrySessionEnd(): void {
    this.retryCalls += 1;
  }

  takeSessionEnded(): boolean {
    const ended = this.sessionExpired;
    this.sessionExpired = false;
    return ended;
  }

  refreshPrefill(): Promise<void> {
    this.prefillRefreshes += 1;
    return Promise.resolve();
  }

  needsWarning = false;
  signOutCalls = 0;
  recheckCalls = 0;
  holds = 0;
  releases = 0;
  // Settles when the test calls `finishSettle`, once `pendingSignOut` is set.
  pendingSignOut = false;
  finishSettle: () => void = () => undefined;

  holdSessionEnd(): void {
    this.holds += 1;
  }

  releaseSessionEnd(): void {
    this.releases += 1;
  }

  settleSignOut(): Promise<void> {
    if (!this.pendingSignOut) return Promise.resolve();
    return new Promise((resolve) => (this.finishSettle = resolve));
  }
  // Settles when the test calls this.
  finishSignOut: (outcome: SignOutOutcome) => void = () => undefined;

  signOutNeedsWarning(): Promise<boolean> {
    return Promise.resolve(this.needsWarning);
  }

  signOut(): Promise<SignOutOutcome> {
    this.signOutCalls += 1;
    return new Promise<SignOutOutcome>((resolve) => (this.finishSignOut = resolve));
  }

  // What the next recheck answers; false keeps a restored page covered.
  recheckSafe = true;

  signOutsElsewhere = 0;

  noteSignOutElsewhere(): void {
    this.signOutsElsewhere += 1;
  }

  recheck(): Promise<boolean> {
    this.recheckCalls += 1;
    return Promise.resolve(this.recheckSafe);
  }

  signIn(email: string, password: string, onLoginSettled?: () => void): Promise<SignInResult> {
    this.signInCalls.push({ email, password });
    this.settle = () => onLoginSettled?.();
    return new Promise<SignInResult>((resolve) => (this.answer = resolve));
  }
}
