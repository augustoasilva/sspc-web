// Interceptor for the app's own API (contracts/auth-client.md). It adds `X-App-Version`, ends
// the session on a protected `401`, and reads or logs no body.
import { HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { catchError, throwError } from 'rxjs';
import { AppVersion } from '../app-version';
import { appVersionHeader } from './app-version-header';
import { Auth } from './auth';

// A `401` from these says nothing about the session: wrong credentials, or signing out.
const UNPROTECTED = new Set(['/api/v1/auth/login', '/api/v1/auth/logout']);

export const authInterceptor: HttpInterceptorFn = (request, next) => {
  const url = resolve(request.url);
  if (!isOwnApi(url)) return next(request);
  const version = appVersionHeader(inject(AppVersion).version);
  const sent = next(request.clone({ setHeaders: { 'X-App-Version': version } }));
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
