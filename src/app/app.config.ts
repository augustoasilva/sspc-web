import { ApplicationConfig, provideBrowserGlobalErrorListeners, provideEnvironmentInitializer, inject, isDevMode } from '@angular/core';
import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { provideRouter, withRouterConfig } from '@angular/router';
import { routes } from './app.routes';
import { Auth } from './core/auth/auth';
import { authInterceptor } from './core/auth/auth-interceptor';
import { PrivateView } from './core/auth/private-view';
import { provideServiceWorker } from '@angular/service-worker';
import { isSecureOrigin } from './core/secure-context';
import { StoragePersistence } from './core/storage-persistence';

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    // `computed`, so that a refused back navigation leaves the history as it was.
    provideRouter(routes, withRouterConfig({ canceledNavigationResolution: 'computed' })),
    provideHttpClient(withInterceptors([authInterceptor])),
    // Reads the saved identity, locally; bootstrap does not wait for it (FR-009).
    provideEnvironmentInitializer(() => {
      void inject(Auth).restore();
    }),
    // Clears or rechecks private views after a sign-out (FR-026).
    provideEnvironmentInitializer(() => {
      inject(PrivateView);
    }),
    // Asks once for persistent storage at start-up; never blocks the app (SEC-012).
    provideEnvironmentInitializer(() => {
      void inject(StoragePersistence).request();
    }),
    // The worker runs only outside development and only in a secure context (SEC-001).
    provideServiceWorker('ngsw-worker.js', {
      enabled: !isDevMode() && isSecureOrigin(),
      registrationStrategy: 'registerWhenStable:5000',
    }),
  ],
};
