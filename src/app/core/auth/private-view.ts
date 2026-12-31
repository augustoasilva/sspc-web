// Keeps private content off screens that no longer have a right to it (FR-026): another open
// view after a sign-out, and a page restored from the back-forward cache.
import { DOCUMENT, DestroyRef, Injectable, effect, inject } from '@angular/core';
import { Auth } from './auth';
import { AUTH_CHANNEL } from './auth-channel';

// Hides the app (styles.scss). A class, so that it takes effect before the page freezes.
export const VEILED_CLASS = 'sspc-veiled';

@Injectable({ providedIn: 'root' })
export class PrivateView {
  private readonly auth = inject(Auth);
  private readonly root = inject(DOCUMENT).documentElement;

  constructor() {
    const channel = inject(AUTH_CHANNEL);
    if (channel) channel.onmessage = () => void this.auth.recheck();

    const hide = () => this.root.classList.add(VEILED_CLASS);
    const show = () => this.root.classList.remove(VEILED_CLASS);
    const onPageShow = (event: PageTransitionEvent) => {
      if (event.persisted) void this.auth.recheck().finally(show);
      else show();
    };
    window.addEventListener('pagehide', hide);
    window.addEventListener('pageshow', onPageShow);
    inject(DestroyRef).onDestroy(() => {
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
