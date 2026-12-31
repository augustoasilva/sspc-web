// The same-origin channel on which one open view tells the others that the person signed out
// (FR-026). The message carries no identity.
import { DestroyRef, InjectionToken, inject } from '@angular/core';

export type AuthMessage = 'signed-out';

export interface AuthChannel {
  postMessage(message: AuthMessage): void;
  onmessage: ((event: MessageEvent<AuthMessage>) => void) | null;
}

// Null where the browser has no BroadcastChannel; a restored page still checks for itself.
export const AUTH_CHANNEL = new InjectionToken<AuthChannel | null>('AUTH_CHANNEL', {
  providedIn: 'root',
  factory: () => {
    if (typeof BroadcastChannel === 'undefined') return null;
    const channel = new BroadcastChannel('sspc-auth');
    inject(DestroyRef).onDestroy(() => channel.close());
    return channel;
  },
});
