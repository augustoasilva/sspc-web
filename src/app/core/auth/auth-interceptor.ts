// Interceptor for the app's own API (contracts/auth-client.md). It adds `X-App-Version`, forces
// an update on a `426`, ends the session on a protected `401`, and reads or logs no body.
import { HttpErrorResponse, HttpInterceptorFn, HttpResponse } from '@angular/common/http';
import { Injector, inject } from '@angular/core';
import { catchError, tap, throwError } from 'rxjs';
import { AppUpdate } from '../app-update';
import { AppVersion } from '../app-version';
import { appVersionHeader } from './app-version-header';
import { Auth } from './auth';
import { BEFORE_UPDATE } from './before-update';

// The only route behind the version gate: any other answer from it means the app is accepted.
const GATED = '/api/v1/sync';

// A `401` from these says nothing about the session: wrong credentials, or signing out.
const UNPROTECTED = new Set(['/api/v1/auth/login', '/api/v1/auth/logout']);

export const authInterceptor: HttpInterceptorFn = (request, next) => {
  const url = resolve(request.url);
  if (!isOwnApi(url)) return next(request);
  const version = appVersionHeader(inject(AppVersion).version);
  // Asked for only when needed: the update service starts the sign-in one.
  const injector = inject(Injector);
  const answered = (status: number, redirected: boolean) => {
    // No status means no answer came, and a redirect says nothing about this origin.
    if (!status || redirected) return;
    if (status === 426) {
      request.context.get(BEFORE_UPDATE)();
      void injector.get(AppUpdate).forceUpdate();
    } else if (url.pathname === GATED) injector.get(AppUpdate).gateAnswered();
  };
  const sent = next(request.clone({ setHeaders: { 'X-App-Version': version } })).pipe(
    tap({
      next: (event) => {
        if (event instanceof HttpResponse) answered(event.status, !!event.redirected);
      },
      error: (error: unknown) => {
        if (error instanceof HttpErrorResponse) answered(error.status, !!error.redirected);
      },
    }),
  );
  if (!url.pathname.startsWith('/api/v1/') || UNPROTECTED.has(url.pathname)) return sent;
  const auth = inject(Auth);
  const generation = auth.generation();
  return sent.pipe(
    catchError((error: unknown) => {
      if (error instanceof HttpErrorResponse && error.status === 401 && !error.redirected) {
        void auth.sessionEnded(generation);
      }
      return throwError(() => error);
    }),
  );
};

// The URL is resolved first, so that `..` and protocol-relative forms are judged as sent.
function resolve(url: string): URL {
  return new URL(url, document.baseURI);
}

function isOwnApi(url: URL): boolean {
  return url.origin === location.origin && url.pathname.startsWith('/api/');
}
