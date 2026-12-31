// Table-driven spec for authGuard and guestGuard (contracts/auth-client.md §Functional guards).
import { TestBed } from '@angular/core/testing';
import {
  ActivatedRouteSnapshot,
  GuardResult,
  Router,
  RouterStateSnapshot,
  UrlTree,
  provideRouter,
} from '@angular/router';
import { useFakeDb } from '@sspc/testing/fake-db';
import { AppUpdate } from '../app-update';
import { FakeAuth } from '@sspc/testing/fakes';
import { SSPC_DB, SspcDb } from '../db/sspc-db';
import { Auth } from './auth';
import { authGuard, guestGuard, keepTextGuard } from './auth-guard';
import { UnsavedWork } from '../unsaved-work';
import { FakeUnsavedSource } from '@sspc/testing/fakes';

describe('guards', () => {
  const db = useFakeDb((options) => new SspcDb(options));
  let auth: FakeAuth;

  beforeEach(() => {
    auth = new FakeAuth('unauthenticated');
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        provideRouter([
          { path: '', children: [] },
          { path: 'sobre', children: [] },
          { path: 'entrar', children: [], data: { bare: true } },
          { path: '**', redirectTo: '' },
        ]),
        { provide: Auth, useValue: auth },
        { provide: SSPC_DB, useFactory: db },
      ],
    });
  });

  const run = (guard: typeof authGuard, url: string) =>
    TestBed.runInInjectionContext(
      () =>
        guard({} as ActivatedRouteSnapshot, { url } as RouterStateSnapshot) as Promise<GuardResult>,
    );

  const shown = (result: GuardResult) =>
    result instanceof UrlTree ? TestBed.inject(Router).serializeUrl(result) : result;

  it.each([
    {
      name: 'given a signed-in person, then the route is allowed',
      input: { status: 'authenticated' as const, url: '/sobre' },
      output: { result: true as boolean | string, saved: undefined as string | undefined },
    },
    {
      name: 'given a signed-out person, then they go to sign-in and the path is saved',
      input: { status: 'unauthenticated' as const, url: '/sobre?x=1#y' },
      output: { result: '/entrar', saved: '/sobre' },
    },
    {
      name: 'given the start page, then there is nothing to save',
      input: { status: 'unauthenticated' as const, url: '/' },
      output: { result: '/entrar', saved: undefined },
    },
    ...['//evil.example', '/entrar', '/api/v1/me', '/zzz'].map((url) => ({
      name: `given the refused path ${url}, then it is not saved`,
      input: { status: 'unauthenticated' as const, url },
      output: { result: '/entrar' as boolean | string, saved: undefined },
    })),
  ])('authGuard: $name', async ({ input, output }) => {
    // given
    auth.status.set(input.status);
    // when
    const result = await run(authGuard, input.url);
    // then
    expect(shown(result)).toBe(output.result);
    const saved = (await db().meta.get('returnTo'))?.value as { path: string } | undefined;
    expect(saved?.path).toBe(output.saved);
  });

  it.each([{ name: 'authGuard: given the local read is pending, then it waits for it' }])('$name', async () => {
    // given
    auth.status.set('restoring');
    let finish: () => void = () => undefined;
    auth.restored = new Promise<void>((resolve) => (finish = resolve));
    let result: GuardResult | undefined;
    const pending = run(authGuard, '/sobre').then((value) => (result = value));
    await Promise.resolve();
    expect(result).toBeUndefined();
    // when
    auth.status.set('authenticated');
    finish();
    await pending;
    // then
    expect(result).toBe(true);
  });

  it.each([
    {
      name: 'given nothing cached and me confirms, then the route is allowed',
      input: { status: 'unauthenticated' as const, confirms: true },
      output: { result: true as boolean | string, checks: [5_000] },
    },
    {
      name: 'given nothing cached and me does not confirm, then they go to sign-in',
      input: { status: 'unauthenticated' as const, confirms: false },
      output: { result: '/entrar', checks: [5_000] },
    },
    {
      name: 'given a cached person, then no check is made',
      input: { status: 'authenticated' as const, confirms: false },
      output: { result: true, checks: [] },
    },
  ])('$name', async ({ input, output }) => {
    // given
    auth.status.set(input.status);
    auth.identityConfirms = input.confirms;
    // when
    const result = await run(authGuard, '/sobre');
    // then
    expect(shown(result)).toBe(output.result);
    expect(auth.identityChecks).toEqual(output.checks);
  });

  it.each([
    {
      name: 'given a signed-in person, then sign-in goes home',
      input: 'authenticated',
      output: '/',
    },
    {
      name: 'given a signed-out person, then sign-in is allowed',
      input: 'unauthenticated',
      output: true,
    },
  ] as const)('guestGuard: $name', async ({ input, output }) => {
    // given
    auth.status.set(input);
    // when
    const result = await run(guestGuard, '/entrar');
    // then
    expect(shown(result)).toBe(output);
  });

  it.each([
    { name: 'given no session end, then leaving is allowed', input: [false, true], output: true },
    {
      name: 'given a session end and saved text, then leaving is allowed',
      input: [true, false],
      output: true,
    },
    {
      name: 'given a session end and unsaved text, then leaving is refused',
      input: [true, true],
      output: false,
    },
  ])('keepTextGuard: $name', async ({ input: [ending, dirty], output }) => {
    // given
    auth.status.set('authenticated');
    // given
    auth.status.set('authenticated');
    // given
    auth.ending.set(ending);
    const source = new FakeUnsavedSource();
    source.dirty.set(dirty);
    TestBed.runInInjectionContext(() => TestBed.inject(UnsavedWork).register(source));
    // when
    const result = await TestBed.runInInjectionContext(() =>
      keepTextGuard(
        null,
        {} as ActivatedRouteSnapshot,
        {} as RouterStateSnapshot,
        {} as RouterStateSnapshot,
      ),
    );
    // then
    expect(result).toBe(output);
  });

  it.each([
    {
      name: 'given unsaved text that can be saved, then it is saved and the screen is left',
      input: { save: 'resolve' as const, forced: false },
      output: { left: true, dirty: false, blocked: null as string | null },
    },
    {
      name: 'given a save that fails, then the screen is kept and the retry remembered',
      input: { save: 'reject' as const, forced: false },
      output: { left: false, dirty: true, blocked: '/sobre' },
    },
    {
      name: 'given a field with no save routine, then ordinary navigation leaves it',
      input: { save: 'absent' as const, forced: false },
      output: { left: true, dirty: true, blocked: null },
    },
    {
      name: 'given a required update and a field with no save routine, then the screen is kept',
      input: { save: 'absent' as const, forced: true },
      output: { left: false, dirty: true, blocked: '/sobre' },
    },
    {
      name: 'given a required update and a failing save, then the screen is kept',
      input: { save: 'reject' as const, forced: true },
      output: { left: false, dirty: true, blocked: '/sobre' },
    },
  ])('keepTextGuard: $name', async ({ input, output }) => {
    // given
    auth.status.set('authenticated');
    TestBed.overrideProvider(AppUpdate, { useValue: { forced: () => input.forced } });
    const source = new FakeUnsavedSource(input.save);
    const work = TestBed.inject(UnsavedWork);
    TestBed.runInInjectionContext(() => work.register(source));
    // when
    const left = await TestBed.runInInjectionContext(() =>
      keepTextGuard(
        null,
        {} as ActivatedRouteSnapshot,
        {} as RouterStateSnapshot,
        { url: '/sobre' } as RouterStateSnapshot,
      ),
    );
    // then
    expect(left).toBe(output.left);
    expect(source.dirty()).toBe(output.dirty);
    expect(work.blockedRoute()).toBe(output.blocked);
  });
});
