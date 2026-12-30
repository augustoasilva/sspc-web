// Interceptor for the app's own API (contracts/auth-client.md). It adds `X-App-Version` and
// reads or logs no body.
import { HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { AppVersion } from '../app-version';
import { appVersionHeader } from './app-version-header';

export const authInterceptor: HttpInterceptorFn = (request, next) => {
  if (!isOwnApi(request.url)) return next(request);
  const version = appVersionHeader(inject(AppVersion).version);
  return next(request.clone({ setHeaders: { 'X-App-Version': version } }));
};

// The URL is resolved first, so that `..` and protocol-relative forms are judged as sent.
function isOwnApi(url: string): boolean {
  const resolved = new URL(url, document.baseURI);
  return resolved.origin === location.origin && resolved.pathname.startsWith('/api/');
}
