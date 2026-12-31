// Route guards (contracts/auth-client.md §Functional guards). They read signals and the local
// copy; the one request is `authGuard`'s wait for `/me` when nothing is saved.
import { Injector, inject } from '@angular/core';
import { CanActivateFn, CanDeactivateFn, Router } from '@angular/router';
import { AppUpdate } from '../app-update';
import { UnsavedWork } from '../unsaved-work';
import { Auth } from './auth';
import { AuthMeta } from './auth-meta';
import { isRouteIn, validateReturnPath } from './return-path';

export const GUARD_CHECK_TIMEOUT_MS = 5_000;

export const authGuard: CanActivateFn = async (_route, state) => {
  const auth = inject(Auth);
  const meta = inject(AuthMeta);
  const router = inject(Router);
  await auth.restore();
  if (auth.status() !== 'authenticated') await auth.identityCheck(GUARD_CHECK_TIMEOUT_MS);
  if (auth.status() === 'authenticated') return true;
  const path = validateReturnPath(state.url, (pathname) => isRouteIn(router.config, pathname));
  // The start page is the fallback anyway, and saving it would overwrite the path kept for the
  // owner of a session that ended, when the app is opened again.
  if (path && path !== '/') await meta.saveReturnTo(path).catch(() => undefined);
  return router.createUrlTree(['/entrar']);
};

export const guestGuard: CanActivateFn = async () => {
  const auth = inject(Auth);
  const router = inject(Router);
  await auth.restore();
  return auth.status() === 'authenticated' ? router.createUrlTree(['/']) : true;
};

// A screen with unsaved text is saved before it is left, so that the text is not dropped with it
// (FR-016a, Principle I). It stays while the session is ending, when a save fails, and, once the
// server requires an update, while any text is unsaved.
export const keepTextGuard: CanDeactivateFn<unknown> = (_component, _route, _state, next) => {
  const auth = inject(Auth);
  const work = inject(UnsavedWork);
  const injector = inject(Injector);
  const leave = () => {
    work.blockedRoute.set(null);
    return true;
  };
  if (!work.hasUnsaved()) return leave();
  if (auth.ending()) return false;
  // Signed out: the session end or the sign-out has already saved what it could.
  if (auth.status() !== 'authenticated') return leave();
  return work.flushAll().then((blocked) => {
    const forced = blocked.length > 0 && injector.get(AppUpdate).forced();
    if (!blocked.some(({ reason }) => forced || reason === 'save-failed')) return leave();
    work.blockedRoute.set(next.url);
    return false;
  });
};
