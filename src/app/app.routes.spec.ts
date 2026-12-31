// Table-driven spec for the route table (T078, T046, T084). The build constants are literals in
// the unit-test build (research R-05), so the catalogue is toggled by the argument instead.
import { Route } from '@angular/router';
import { buildRoutes } from './app.routes';
import { authGuard, guestGuard } from './core/auth/auth-guard';

const catalogRoute: Route = { path: '_ds', loadChildren: () => Promise.resolve([]) };

describe('buildRoutes', () => {
  it.each([
    { name: 'given a catalogue route, then _ds comes before the wildcard', route: catalogRoute, present: true },
    { name: 'given no catalogue route, then the table has no _ds', route: undefined, present: false },
  ])('$name', ({ route, present }) => {
    // given / when
    const paths = buildRoutes(route).map((entry) => entry.path);
    // then
    expect(paths.includes('_ds')).toBe(present);
    if (present) expect(paths.indexOf('_ds')).toBeLessThan(paths.indexOf('**'));
  });

  it.each([
    { name: 'given a catalogue route, then ** redirects to the home page', route: catalogRoute },
    { name: 'given no catalogue route, then ** redirects to the home page', route: undefined },
  ])('$name', ({ route }) => {
    // given / when
    const wildcard = buildRoutes(route).find((entry) => entry.path === '**');
    // then
    expect(wildcard?.redirectTo).toBe('');
  });
});

describe('buildRoutes guards', () => {
  const routes = buildRoutes(catalogRoute);

  it.each([{ name: 'given the sign-in route, then it is bare, titled Entrar and for guests only' }])('$name', () => {
    // given / when
    const entrar = routes.find((entry) => entry.path === 'entrar');
    // then
    expect(entrar?.canActivate).toEqual([guestGuard]);
    expect(entrar?.data).toEqual({ title: 'Entrar', bare: true });
    expect(entrar?.loadChildren).toBeDefined();
  });

  it.each([{ path: '' }, { path: 'sobre' }, { path: '_ds' }])(
    'given the private route "$path", then it has authGuard',
    ({ path }) => {
      // given / when
      const route = routes.find((entry) => entry.path === path);
      // then
      expect(route?.canActivate).toEqual([authGuard]);
    },
  );
});
