// Update flow (data-model §UpdateState, contracts/pwa-and-update.md §Update contract, FR-009 to
// FR-013, SC-003 to SC-005). A newer version is downloaded in the background; the user applies it
// with a tap. A dialog appears only when a text field holds unsaved text. Activation needs no
// network: it switches to the version already in the cache.
//
// A forced update (`426`, research R-07) asks nothing: it waits for a typing pause and a durable
// save, fetches the newer build and reloads, once per running version in ten minutes.
import { DestroyRef, Injectable, InjectionToken, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { SwUpdate } from '@angular/service-worker';
import { fromEvent, filter } from 'rxjs';
import { AppVersion } from './app-version';
import { Auth } from './auth/auth';
import { Connectivity } from './connectivity';
import { TypingPause } from './typing-pause';
import { UnsavedSource, UnsavedWork } from './unsaved-work';

export type UpdateState =
  'idle' | 'ready' | 'confirming' | 'applying' | 'forcing' | 'failed' | 'failed-no-newer';

// The loop guard, in `localStorage` so that it outlives the reload (FR-031).
export const ATTEMPT_KEY = 'sspc.update.attempt';
export const ATTEMPT_WINDOW_MS = 10 * 60_000;
export const DOWNLOAD_TIMEOUT_MS = 45_000;

interface Attempt {
  version: string;
  at: number;
  // Set before the reload, until the server has answered the new build once.
  awaitingGatedResponse: boolean;
  // This build was refused after its own reload: only a retry by hand may try again.
  stopped?: boolean;
}

type Download = 'newer' | 'failed' | 'failed-no-newer';

// The page reload after activation. The default reloads the document; tests replace it.
export const RELOAD_PAGE = new InjectionToken<() => void>('RELOAD_PAGE', {
  providedIn: 'root',
  factory: () => () => document.location.reload(),
});

// Minimum time between two checks for a new version. It is the SC-004 budget: a trigger that falls
// inside the window is not dropped, it runs a check at the end of the window, so the check starts at
// most 5 s after the trigger (contract: notice visible within 5 s of the trigger).
export const CHECK_INTERVAL_MS = 5_000;

@Injectable({ providedIn: 'root' })
export class AppUpdate {
  readonly state = signal<UpdateState>('idle');
  // A forced update is under way; an open confirmation closes without submitting (FR-032).
  readonly forcing = computed(() => this.state() === 'forcing');
  // The server has refused this build: the banners speak of a required update.
  readonly forced = signal(false);
  // An update is held up because typed text could not be saved (FR-016a).
  readonly saveBlocked = signal(false);

  private readonly swUpdate = inject(SwUpdate);
  private readonly unsaved = inject(UnsavedWork);
  private readonly reload = inject(RELOAD_PAGE);
  private readonly destroyRef = inject(DestroyRef);
  private readonly auth = inject(Auth);
  private readonly typingPause = inject(TypingPause);
  private readonly connectivity = inject(Connectivity);
  private readonly version = inject(AppVersion).version;
  private running: Promise<void> | undefined;
  private reloading = false;
  // A reload has already been refused: nothing more starts by itself.
  private stopped = false;
  private lastFailure: 'failed' | 'failed-no-newer' = 'failed';
  private retrySave: (() => void) | undefined;
  private scheduled: ReturnType<typeof setTimeout> | undefined;
  private attemptInMemory: Attempt | null = null;
  private unwritten = false;
  // What the worker said: a build is downloaded and waiting, or there is none newer.
  private newerReady = false;
  private noNewer = false;
  private lastCheck: number | undefined;
  private pendingCheck: ReturnType<typeof setTimeout> | undefined;

  constructor() {
    this.destroyRef.onDestroy(() => {
      clearTimeout(this.pendingCheck);
      clearTimeout(this.scheduled);
    });
    fromEvent(window, 'online')
      .pipe(takeUntilDestroyed())
      .subscribe(() => this.retryOnline());

    // In development, and on a non-secure origin, the worker is disabled and the state stays idle.
    if (!this.swUpdate.isEnabled) return;

    this.swUpdate.versionUpdates.pipe(takeUntilDestroyed()).subscribe((event) => {
      if (event.type === 'NO_NEW_VERSION_DETECTED') this.noNewer = true;
      if (event.type !== 'VERSION_READY') return;
      this.newerReady = true;
      if (this.state() === 'idle') this.state.set('ready');
    });
    this.swUpdate.unrecoverable.pipe(takeUntilDestroyed()).subscribe(() => {
      if (!this.running) this.state.set('failed');
    });

    fromEvent(document, 'visibilitychange')
      .pipe(
        filter(() => document.visibilityState === 'visible'),
        takeUntilDestroyed(),
      )
      .subscribe(() => this.check());
    fromEvent(window, 'online')
      .pipe(takeUntilDestroyed())
      .subscribe(() => this.check());

    this.check();
  }

  // "Atualizar" in the banner, or "Tentar de novo" after a failure.
  tap(): void {
    const current = this.state();
    if (this.forced() || (current !== 'ready' && current !== 'failed')) return;
    this.saveBlocked.set(false);
    if (this.unsaved.hasUnsaved()) {
      this.state.set('confirming');
    } else {
      this.apply();
    }
  }

  // "Atualizar agora" in the dialog. What can be saved is saved first; a source that cannot be
  // was covered by the warning.
  confirm(): void {
    if (this.state() !== 'confirming') return;
    this.state.set('applying');
    void this.unsaved.flushAll().then((blocked) => {
      // A forced update may have taken over meanwhile.
      if (this.state() !== 'applying') return;
      if (blocked.some(({ reason }) => reason === 'save-failed')) {
        this.saveBlocked.set(true);
        this.state.set('ready');
        return;
      }
      this.apply(new Set(blocked.map(({ source }) => source)));
    });
  }

  // "Agora não" in the dialog, or a dismissal: the text, cursor and focus are left alone.
  dismiss(): void {
    if (this.state() === 'confirming') this.state.set('ready');
  }

  // `warned` are the fields with no save routine whose loss the person has accepted.
  private apply(warned: ReadonlySet<UnsavedSource> = new Set()): void {
    this.state.set('applying');
    // A `426` that arrived meanwhile owns the restart, which waits for the text to be saved.
    this.swUpdate.activateUpdate().then(
      () => void this.reloadWhenSaved(warned),
      () => {
        if (!this.forced()) this.state.set('failed');
      },
    );
  }

  // Text typed while the version was being activated is saved, or asked about, first. A forced
  // update that arrived meanwhile owns the restart.
  private async reloadWhenSaved(warned: ReadonlySet<UnsavedSource>): Promise<void> {
    if (this.forced()) return;
    if (this.unsaved.hasUnsaved()) {
      await this.typingPause.idle();
      const blocked = await this.unsaved.flushAll();
      if (this.forced()) return;
      if (blocked.some(({ reason }) => reason === 'save-failed')) {
        this.saveBlocked.set(true);
        this.state.set('ready');
        return;
      }
      if (blocked.some(({ source }) => !warned.has(source))) {
        this.state.set('confirming');
        return;
      }
    }
    this.reload();
  }

  // The server answered `426`: update without asking. Calls made meanwhile share the one run.
  forceUpdate(): Promise<void> {
    if (this.running) return this.running;
    if (this.reloading) return Promise.resolve();
    this.forced.set(true);
    const record = this.readAttempt();
    if (record?.awaitingGatedResponse) {
      // The first answer to the new build still refuses it.
      this.stopped = true;
      this.writeAttempt(false, true);
    } else if (record?.stopped && record.version === this.version) {
      this.stopped = true;
    }
    if (this.stopped) {
      this.state.set('failed-no-newer');
      return Promise.resolve();
    }
    const wait = record ? record.at + ATTEMPT_WINDOW_MS - Date.now() : 0;
    if (record?.version === this.version && wait > 0) {
      this.state.set(this.lastFailure);
      if (this.lastFailure === 'failed') this.scheduleRetry(wait);
      return Promise.resolve();
    }
    return this.start(false);
  }

  // "Tentar de novo" of the forced update: resumes a blocked save, or starts one more attempt.
  retryForcedUpdate(): void {
    if (this.retrySave) {
      this.retrySave();
      this.retrySave = undefined;
      return;
    }
    const current = this.state();
    if (this.running || (current !== 'failed' && current !== 'failed-no-newer')) return;
    this.stopped = false;
    void this.start(true);
  }

  // A gated request was answered without `426`: the build is accepted.
  gateAnswered(): void {
    const record = this.readAttempt();
    if (record?.awaitingGatedResponse) {
      this.saveAttempt({ ...record, awaitingGatedResponse: false });
    }
  }

  private start(manual: boolean): Promise<void> {
    clearTimeout(this.scheduled);
    this.scheduled = undefined;
    this.saveBlocked.set(false);
    this.state.set('forcing');
    this.auth.holdSessionEnd();
    return (this.running = this.attempt(manual)
      .catch(() => 'failed' as const)
      .then((result) => {
        this.running = undefined;
        // The page is going away: the hold stays and the banner stays.
        if (result === 'newer') return;
        this.lastFailure = result;
        this.state.set(result);
        this.auth.releaseSessionEnd();
      }));
  }

  private async attempt(manual: boolean): Promise<Download> {
    await this.auth.settleSignOut();
    await this.saveTypedText();
    const worker = this.swUpdate.isEnabled;
    // Nothing is fetched, so no attempt is counted; reconnecting tries at once.
    if (worker && !this.connectivity.online()) return 'failed';
    this.writeAttempt(false);
    if (worker) {
      const found = await this.download();
      if (found !== 'newer') return found;
    } else if (!manual) {
      // With no worker nothing can tell that a newer build exists.
      return 'failed';
    }
    // What was typed during the download, and a logout sent during it.
    await this.saveTypedText();
    await this.auth.settleSignOut();
    // And what was typed while that logout was waited for.
    if (this.unsaved.hasUnsaved()) await this.saveTypedText();
    this.writeAttempt(true);
    this.reloading = true;
    this.reload();
    return 'newer';
  }

  private async saveTypedText(): Promise<void> {
    for (;;) {
      await this.typingPause.idle();
      if (!(await this.unsaved.flushAll()).length) break;
      this.saveBlocked.set(true);
      await new Promise<void>((resolve) => (this.retrySave = resolve));
    }
    this.saveBlocked.set(false);
  }

  // The worker answers `false` both for "nothing newer" and for a manifest or download it could
  // not get; only its "no new version" event tells them apart. A late answer changes nothing.
  private async download(): Promise<Download> {
    let expired = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const limit = new Promise<Download>((resolve) => {
      timer = setTimeout(() => {
        expired = true;
        resolve('failed');
      }, DOWNLOAD_TIMEOUT_MS);
    });
    const fetched = async (): Promise<Download> => {
      this.noNewer = false;
      const found = await this.swUpdate.checkForUpdate();
      if (expired) return 'failed';
      // A build downloaded earlier is newer too, though the check finds nothing to fetch.
      if (!found && !this.newerReady) return this.noNewer ? 'failed-no-newer' : 'failed';
      await this.swUpdate.activateUpdate();
      return 'newer';
    };
    try {
      return await Promise.race([fetched(), limit]);
    } finally {
      clearTimeout(timer);
    }
  }

  // After a failed download: at once outside the window, else once at its end (FR-031).
  private retryOnline(): void {
    if (this.state() !== 'failed' || !this.forced() || !this.swUpdate.isEnabled) return;
    void this.forceUpdate();
  }

  private scheduleRetry(wait: number): void {
    if (this.scheduled !== undefined || !this.swUpdate.isEnabled) return;
    this.scheduled = setTimeout(() => {
      this.scheduled = undefined;
      if (this.connectivity.online()) this.retryOnline();
    }, wait);
  }

  // The copy in memory stands in where storage is refused. After a refused write it is the
  // latest one, whatever storage still holds.
  private readAttempt(): Attempt | null {
    if (this.unwritten) return this.attemptInMemory;
    try {
      const saved = JSON.parse(localStorage.getItem(ATTEMPT_KEY) ?? 'null') as Attempt | null;
      return typeof saved?.version === 'string' && typeof saved.at === 'number' ? saved : null;
    } catch {
      return this.attemptInMemory;
    }
  }

  private writeAttempt(awaitingGatedResponse: boolean, stopped = false): void {
    this.saveAttempt({
      version: this.version,
      at: Date.now(),
      awaitingGatedResponse,
      ...(stopped && { stopped }),
    });
  }

  private saveAttempt(attempt: Attempt): void {
    this.attemptInMemory = attempt;
    try {
      localStorage.setItem(ATTEMPT_KEY, JSON.stringify(attempt));
      this.unwritten = false;
    } catch {
      // Kept in memory only.
      this.unwritten = true;
    }
  }

  // A trigger inside the window is deferred to the end of the window; further triggers inside the
  // same window share that one pending check.
  private check(): void {
    if (this.pendingCheck !== undefined) return;
    const now = Date.now();
    const wait = this.lastCheck === undefined ? 0 : this.lastCheck + CHECK_INTERVAL_MS - now;
    if (wait <= 0) {
      this.runCheck();
      return;
    }
    this.pendingCheck = setTimeout(() => {
      this.pendingCheck = undefined;
      this.runCheck();
    }, wait);
  }

  private runCheck(): void {
    this.lastCheck = Date.now();
    this.swUpdate.checkForUpdate().catch(() => undefined);
  }
}
