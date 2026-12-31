// Keeps private content off screens that no longer have a right to it (FR-026): another open
// view after a sign-out, and a page restored from the back-forward cache.
import { DOCUMENT, DestroyRef, Injectable, effect, inject } from '@angular/core';
import { Auth } from './auth';
import { AUTH_CHANNEL } from './auth-channel';

// Hides the app (styles.scss). A class, so that it takes effect before the page freezes.
export const VEILED_CLASS = 'sspc-veiled';
// How soon a restored page whose saved identity could not be read asks again.
export const RECHECK_RETRY_MS = 1_000;

@Injectable({ providedIn: 'root' })
export class PrivateView {
  private readonly auth = inject(Auth);
  private readonly root = inject(DOCUMENT).documentElement;

  constructor() {
    const channel = inject(AUTH_CHANNEL);
    if (channel) channel.onmessage = () => void this.auth.recheck();

    const veil = () => this.root.classList.add(VEILED_CLASS);
    const show = () => this.root.classList.remove(VEILED_CLASS);
    // Each restore or freeze makes the checks before it stale.
    let run = 0;
    let retry: ReturnType<typeof setTimeout> | undefined;
    const cancel = () => {
      run += 1;
      clearTimeout(retry);
    };
    // Uncovered only once the saved identity has answered for what is on screen.
    const revalidate = async () => {
      const mine = run;
      const safe = await this.auth.recheck().catch(() => false);
      if (mine !== run) return;
      if (safe) show();
      else retry = setTimeout(() => void revalidate(), RECHECK_RETRY_MS);
    };
    const hide = () => {
      cancel();
      veil();
    };
    const onPageShow = (event: PageTransitionEvent) => {
      cancel();
      if (!event.persisted) return show();
      veil();
      void revalidate();
    };
    window.addEventListener('pagehide', hide);
    window.addEventListener('pageshow', onPageShow);
    inject(DestroyRef).onDestroy(() => {
      cancel();
      window.removeEventListener('pagehide', hide);
      window.removeEventListener('pageshow', onPageShow);
      if (channel) channel.onmessage = null;
    });
    // Text that cannot be saved has to be seen for the person to act on it.
    effect(() => {
      if (this.auth.saveBlocked()) show();
    });
  }
}
