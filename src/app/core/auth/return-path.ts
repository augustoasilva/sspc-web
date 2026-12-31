// Where the app may send a person after sign-in (FR-017, research R-11): only a recognised
// internal route. The answer is the canonical pathname, without query or fragment, or null.

import type { Routes } from '@angular/router';

// Stands for the app's own origin; any path that resolves elsewhere is refused.
const CANONICAL_ORIGIN = 'https://app.invalid';

// Plain segments only: this refuses backslashes, percent encodings, dots (so also `..`),
// matrix parameters, auxiliary outlets, whitespace and doubled separators.
const PLAIN_PATH = /^(\/[A-Za-z0-9_-]+)*\/?$/;

// The guest route and the API are never a destination.
const RESERVED = /^\/(entrar|api)(\/|$)/;

export function validateReturnPath(
  raw: unknown,
  isKnownRoute: (pathname: string) => boolean,
): string | null {
  if (typeof raw !== 'string') return null;
  const path = raw.split(/[?#]/, 1)[0];
  if (!path.startsWith('/') || !PLAIN_PATH.test(path)) return null;
  const url = new URL(path, CANONICAL_ORIGIN);
  if (url.origin !== CANONICAL_ORIGIN) return null;
  const pathname = url.pathname.replace(/(?<=.)\/$/, '');
  if (RESERVED.test(pathname) || !isKnownRoute(pathname)) return null;
  return pathname;
}

// Whether the route table has a page at this path: no redirect, no wildcard.
export function isRouteIn(routes: Routes, pathname: string): boolean {
  return routes.some(
    (route) =>
      route.path !== undefined &&
      route.path !== '**' &&
      route.redirectTo === undefined &&
      `/${route.path}` === pathname,
  );
}
