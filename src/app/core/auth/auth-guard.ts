// Route guards (contracts/auth-client.md §Functional guards). They read signals and the local
// copy; the one request is `authGuard`'s wait for `/me` when nothing is saved.
import { inject } from '@angular/core';
import { CanActivateFn, CanDeactivateFn, Router } from '@angular/router';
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
// (FR-016a, Principle I). It stays while the session is ending and while any text cannot be
// saved; the only accepted warning is the one of an optional update, which reloads and does not
// navigate.
export const keepTextGuard: CanDeactivateFn<unknown> = (_component, _route, _state, next) => {
  const auth = inject(Auth);
  const work = inject(UnsavedWork);
  const leave = () => {
    work.blockedRoute.set(null);
    return true;
  };
  if (!work.hasUnsaved()) return leave();
  if (auth.ending()) return false;
  // Signed out: the session end or the sign-out has already saved what it could.
  if (auth.status() !== 'authenticated') return leave();
  return work.flushAll().then((blocked) => {
    if (!blocked.length) return leave();
    work.blockedRoute.set(next.url);
    return false;
  });
};
