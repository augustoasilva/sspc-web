import { Route, Routes } from '@angular/router';
import { authGuard, guestGuard, keepTextGuard } from './core/auth/auth-guard';

// Lazy routes (data-model §Navigation). `data.title` is the app-bar title; `data.back`
// shows the back control; `data.bare` hides the bars. Every route but sign-in is private. `buildRoutes` takes the optional catalogue route (T084), and
// it is the seam the route spec tests (T078).
export function buildRoutes(catalogRoute?: Route): Routes {
  return [
    {
      path: '',
      canActivate: [authGuard],
      canDeactivate: [keepTextGuard],
      data: { title: 'Início' },
      loadChildren: () => import('./features/home/home.routes').then((m) => m.HOME_ROUTES),
    },
    {
      path: 'sobre',
      canActivate: [authGuard],
      canDeactivate: [keepTextGuard],
      data: { title: 'Sobre', back: true },
      loadChildren: () => import('./features/about/about.routes').then((m) => m.ABOUT_ROUTES),
    },
    {
      path: 'entrar',
      canActivate: [guestGuard],
      data: { title: 'Entrar', bare: true },
      loadChildren: () => import('./features/auth/auth.routes').then((m) => m.AUTH_ROUTES),
    },
    ...(catalogRoute ? [{ ...catalogRoute, canActivate: [authGuard], canDeactivate: [keepTextGuard] }] : []),
    { path: '**', redirectTo: '' },
  ];
}

// The catalogue exists only in builds with SSPC_CATALOG (development and test builds). The
// import sits in the branch on the build-time constant, so a production build drops the
// lazy chunk with it (research R-15, proved by the build assertion in T118).
export const routes: Routes = buildRoutes(
  SSPC_CATALOG
    ? { path: '_ds', loadChildren: () => import('./features/catalog/catalog.routes').then((m) => m.CATALOG_ROUTES) }
    : undefined,
);
