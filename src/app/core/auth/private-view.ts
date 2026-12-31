// Keeps private content off screens that no longer have a right to it (FR-026): another open
// view after a sign-out, and a page restored from the back-forward cache.
import { DOCUMENT, DestroyRef, Injectable, effect, inject } from '@angular/core';
import { Auth } from './auth';
import { AUTH_CHANNEL } from './auth-channel';

// Hides the app (styles.scss). A class, so that it takes effect before the page freezes.
export const VEILED_CLASS = 'sspc-veiled';
// With the veil, leaves only the banner slot visible, where a blocked save is retried.
export const RECOVERY_CLASS = 'sspc-veiled--recovery';
// How soon a restored page whose saved identity could not be read asks again.
export const RECHECK_RETRY_MS = 1_000;

@Injectable({ providedIn: 'root' })
export class PrivateView {
  private readonly auth = inject(Auth);
  private readonly root = inject(DOCUMENT).documentElement;

  constructor() {
    const channel = inject(AUTH_CHANNEL);
    const veil = () => this.root.classList.add(VEILED_CLASS);
    const show = () => this.root.classList.remove(VEILED_CLASS);
    // Each restore, freeze or message makes the checks before it stale.
    let run = 0;
    let frozen = false;
    let retry: ReturnType<typeof setTimeout> | undefined;
    const cancel = () => {
      run += 1;
      clearTimeout(retry);
    };
    // Uncovered only once the saved identity has answered for what is on screen. A check that
    // cannot tell covers the screen and is asked again.
    const revalidate = async () => {
      const mine = run;
      const safe = await this.auth.recheck().catch(() => false);
      if (mine !== run || frozen) return;
      if (safe) return show();
      veil();
      retry = setTimeout(() => void revalidate(), RECHECK_RETRY_MS);
    };
    if (channel) {
      channel.onmessage = () => {
        this.auth.noteSignOutElsewhere();
        cancel();
        // Covered before anything is read or saved; uncovered once the route has answered.
        veil();
        void revalidate();
      };
    }
    const onPageHide = () => {
      cancel();
      frozen = true;
      veil();
    };
    const onPageShow = (event: PageTransitionEvent) => {
      cancel();
      frozen = false;
      if (!event.persisted) return show();
      veil();
      void revalidate();
    };
    window.addEventListener('pagehide', onPageHide);
    window.addEventListener('pageshow', onPageShow);
    inject(DestroyRef).onDestroy(() => {
      cancel();
      window.removeEventListener('pagehide', onPageHide);
      window.removeEventListener('pageshow', onPageShow);
      if (channel) channel.onmessage = null;
    });
    // A blocked save can be retried from a covered screen without uncovering it.
    effect(() => this.root.classList.toggle(RECOVERY_CLASS, this.auth.saveBlocked()));
  }
}
