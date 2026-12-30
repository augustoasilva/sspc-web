import { ApplicationConfig, provideBrowserGlobalErrorListeners, provideEnvironmentInitializer, inject, isDevMode } from '@angular/core';
import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { provideRouter } from '@angular/router';
import { routes } from './app.routes';
import { Auth } from './core/auth/auth';
import { authInterceptor } from './core/auth/auth-interceptor';
import { provideServiceWorker } from '@angular/service-worker';
import { isSecureOrigin } from './core/secure-context';
import { StoragePersistence } from './core/storage-persistence';

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    provideRouter(routes),
    provideHttpClient(withInterceptors([authInterceptor])),
    // Reads the saved identity, locally; bootstrap does not wait for it (FR-009).
    provideEnvironmentInitializer(() => {
      void inject(Auth).restore();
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
