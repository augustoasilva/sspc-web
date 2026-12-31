// Table-driven spec for the route table (T078, T046, T084). The build constants are literals in
// the unit-test build (research R-05), so the catalogue is toggled by the argument instead.
import { Route } from '@angular/router';
import { buildRoutes } from './app.routes';
import { authGuard, guestGuard } from './core/auth/auth-guard';

const catalogRoute: Route = { path: '_ds', loadChildren: () => Promise.resolve([]) };

describe('buildRoutes', () => {
  it.each([
    {
      name: 'given a catalogue route, when the routes are built, then _ds comes before the wildcard',
      input: catalogRoute,
      output: true,
    },
    {
      name: 'given no catalogue route, when the routes are built, then the table has no _ds',
      input: undefined,
      output: false,
    },
  ])('$name', ({ input: route, output: present }) => {
    // given / when
    const paths = buildRoutes(route).map((entry) => entry.path);
    // then
    expect(paths.includes('_ds')).toBe(present);
    if (present) expect(paths.indexOf('_ds')).toBeLessThan(paths.indexOf('**'));
  });

  it.each([
    {
      name: 'given a catalogue route, when the routes are built, then ** redirects to the home page',
      input: catalogRoute,
      output: '',
    },
    {
      name: 'given no catalogue route, when the routes are built, then ** redirects to the home page',
      input: undefined,
      output: '',
    },
  ])('$name', ({ input: route, output }) => {
    // given / when
    const wildcard = buildRoutes(route).find((entry) => entry.path === '**');
    // then
    expect(wildcard?.redirectTo).toBe(output);
  });
});

describe('buildRoutes guards', () => {
  const routes = buildRoutes(catalogRoute);

  it.each([
    {
      name: 'given the route table, when the sign-in route is read, then it is bare, titled Entrar and for guests only',
      input: 'entrar',
      output: { title: 'Entrar', bare: true },
    },
  ])('$name', ({ input, output }) => {
    // given / when
    const entrar = routes.find((entry) => entry.path === input);
    // then
    expect(entrar?.canActivate).toEqual([guestGuard]);
    expect(entrar?.data).toEqual(output);
    expect(entrar?.loadChildren).toBeDefined();
  });

  it.each(
    ['', 'sobre', '_ds'].map((path) => ({
      name: `given the private route "${path}", when the routes are read, then it has authGuard`,
      input: path,
      output: [authGuard],
    })),
  )('$name', ({ input, output }) => {
    // given / when
    const route = routes.find((entry) => entry.path === input);
    // then
    expect(route?.canActivate).toEqual(output);
  });
});
