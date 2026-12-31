// Table-driven spec for authInterceptor's header work (contracts/auth-client.md, FR-043).
import {
  HttpClient,
  HttpErrorResponse,
  HttpInterceptorFn,
  provideHttpClient,
  withInterceptors,
} from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { throwError } from 'rxjs';
import { FakeAuth } from '@sspc/testing/fakes';
import { AppUpdate } from '../app-update';
import { APP_BUILD_INFO } from '../app-version';
import { Auth } from './auth';
import { authInterceptor } from './auth-interceptor';

describe('authInterceptor', () => {
  beforeEach(() => {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(withInterceptors([authInterceptor])),
        provideHttpClientTesting(),
        { provide: APP_BUILD_INFO, useValue: { version: '1.2.3+rc.1' } },
        { provide: Auth, useValue: new FakeAuth() },
      ],
    });
  });

  it.each([
    { name: 'given a relative API URL', input: '/api/v1/me', output: '1.2.3' },
    {
      name: 'given an absolute API URL of this origin',
      input: `${location.origin}/api/v1/me`,
      output: '1.2.3',
    },
    { name: 'given another origin', input: 'https://other.example/api/v1/me', output: null },
    { name: 'given a protocol-relative URL', input: '//other.example/api/v1/me', output: null },
    { name: 'given a path outside /api/', input: '/assets/a.json', output: null },
    { name: 'given a path that only starts like /api', input: '/api-docs', output: null },
    { name: 'given a path that leaves /api/', input: '/api/../assets/a.json', output: null },
  ])('$name, when a request is made, then X-App-Version is $output', ({ input, output }) => {
    // given
    const http = TestBed.inject(HttpClient);
    // when
    http.get(input).subscribe();
    const { request } = TestBed.inject(HttpTestingController).expectOne(input);
    // then
    expect(request.headers.get('X-App-Version')).toBe(output);
  });
});

describe('authInterceptor on 401', () => {
  let auth: FakeAuth;
  let redirected: boolean;

  // Stands for the backend of a redirected answer, which the testing controller cannot give.
  const redirect: HttpInterceptorFn = (request, next) =>
    redirected
      ? throwError(() => new HttpErrorResponse({ status: 401, redirected: true }))
      : next(request);

  beforeEach(() => {
    auth = new FakeAuth();
    redirected = false;
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(withInterceptors([authInterceptor, redirect])),
        provideHttpClientTesting(),
        { provide: APP_BUILD_INFO, useValue: { version: '1.2.3' } },
        { provide: Auth, useValue: auth },
        { provide: AppUpdate, useValue: { forceUpdate: vi.fn(), gateAnswered: vi.fn() } },
      ],
    });
  });

  afterEach(() => vi.restoreAllMocks());

  it.each([
    { name: 'given /me', input: { url: '/api/v1/me', status: 401 }, output: 1 },
    { name: 'given a protected route', input: { url: '/api/v1/sync', status: 401 }, output: 1 },
    { name: 'given login', input: { url: '/api/v1/auth/login', status: 401 }, output: 0 },
    { name: 'given logout', input: { url: '/api/v1/auth/logout', status: 401 }, output: 0 },
    { name: 'given a URL outside the API', input: { url: '/assets/a', status: 401 }, output: 0 },
    {
      name: 'given another origin',
      input: { url: 'https://other.example/api/v1/me', status: 401 },
      output: 0,
    },
    { name: 'given another status', input: { url: '/api/v1/me', status: 403 }, output: 0 },
    {
      name: 'given a redirected answer',
      input: { url: '/api/v1/me', status: 401, redirected: true },
      output: 0,
    },
  ])('$name, when the answer arrives, then the session ends $output times', ({ input, output }) => {
    // given
    redirected = 'redirected' in input;
    const consoles = (['log', 'info', 'warn', 'error', 'debug'] as const).map((method) =>
      vi.spyOn(console, method),
    );
    let failure: unknown;
    // when
    TestBed.inject(HttpClient)
      .get(input.url)
      .subscribe({ error: (error: unknown) => (failure = error) });
    if (!redirected) {
      TestBed.inject(HttpTestingController)
        .expectOne(input.url)
        .flush(null, { status: input.status, statusText: 'x' });
    }
    // then
    expect(auth.sessionEndedCalls).toEqual(Array(output).fill(1));
    expect(failure).toBeInstanceOf(HttpErrorResponse);
    expect((failure as HttpErrorResponse).status).toBe(input.status);
    for (const spy of consoles) expect(spy).not.toHaveBeenCalled();
  });

  it.each([
    {
      name: 'given a call sent in an earlier session, when it is refused, then it carries the session it was sent in',
      input: { later: 2 },
      output: [1],
    },
  ])('$name', ({ input, output }) => {
    // given
    TestBed.inject(HttpClient)
      .get('/api/v1/me')
      .subscribe({ error: () => undefined });
    const request = TestBed.inject(HttpTestingController).expectOne('/api/v1/me');
    // when
    auth.generation.set(input.later);
    request.flush(null, { status: 401, statusText: 'x' });
    // then
    expect(auth.sessionEndedCalls).toEqual(output);
  });
});

describe('authInterceptor and the version gate', () => {
  let update: { forceUpdate: ReturnType<typeof vi.fn>; gateAnswered: ReturnType<typeof vi.fn> };
  let redirected: boolean;

  const redirect: HttpInterceptorFn = (request, next) =>
    redirected
      ? throwError(() => new HttpErrorResponse({ status: 426, redirected: true }))
      : next(request);

  beforeEach(() => {
    update = { forceUpdate: vi.fn(() => Promise.resolve()), gateAnswered: vi.fn() };
    redirected = false;
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(withInterceptors([authInterceptor, redirect])),
        provideHttpClientTesting(),
        { provide: APP_BUILD_INFO, useValue: { version: '1.2.3' } },
        { provide: Auth, useValue: new FakeAuth() },
        { provide: AppUpdate, useValue: update },
      ],
    });
  });

  const send = (url: string, status: number) => {
    let caught: unknown;
    TestBed.inject(HttpClient)
      .post(url, {})
      .subscribe({ error: (error: unknown) => (caught = error) });
    const request = TestBed.inject(HttpTestingController).expectOne(url);
    if (status === 0) request.error(new ProgressEvent('error'));
    else {
      request.flush(status === 426 ? { url: 'https://other.example/app' } : null, {
        status,
        statusText: 'x',
      });
    }
    return () => caught as HttpErrorResponse | undefined;
  };

  it.each([
    { name: 'given a 426 from sync', input: '/api/v1/sync', output: 1 },
    { name: 'given a 426 on the sign-in screen', input: '/api/v1/auth/login', output: 1 },
    { name: 'given a 426 from logout', input: '/api/v1/auth/logout', output: 1 },
    {
      name: 'given a 426 from another origin',
      input: 'https://other.example/api/v1/sync',
      output: 0,
    },
    { name: 'given a 426 outside the API', input: '/assets/a', output: 0 },
  ])(
    '$name, when the answer arrives, then $output update is forced and the error rethrown',
    ({ input, output }) => {
      // given / when
      const error = send(input, 426);
      // then
      expect(update.forceUpdate).toHaveBeenCalledTimes(output);
      if (output) expect(update.forceUpdate).toHaveBeenCalledWith();
      expect(update.gateAnswered).not.toHaveBeenCalled();
      expect(error()?.status).toBe(426);
    },
  );

  it.each([
    {
      name: 'given a redirected answer, when it is a 426, then it is ignored',
      input: true,
      output: 0,
    },
  ])('$name', ({ input, output }) => {
    // given
    redirected = input;
    // when
    TestBed.inject(HttpClient)
      .get('/api/v1/sync')
      .subscribe({ error: () => undefined });
    // then
    expect(update.forceUpdate).toHaveBeenCalledTimes(output);
    expect(update.gateAnswered).toHaveBeenCalledTimes(output);
  });

  it.each([
    { name: 'given sync answers 200', input: { url: '/api/v1/sync', status: 200 }, output: 1 },
    { name: 'given sync answers 401', input: { url: '/api/v1/sync', status: 401 }, output: 1 },
    { name: 'given sync answers 500', input: { url: '/api/v1/sync', status: 500 }, output: 1 },
    { name: 'given sync is unreachable', input: { url: '/api/v1/sync', status: 0 }, output: 0 },
    {
      name: 'given an ungated route answers',
      input: { url: '/api/v1/me', status: 200 },
      output: 0,
    },
  ])(
    '$name, when the answer arrives, then the gate check is resolved $output times',
    ({ input, output }) => {
      // given / when
      send(input.url, input.status);
      // then
      expect(update.gateAnswered).toHaveBeenCalledTimes(output);
      expect(update.forceUpdate).not.toHaveBeenCalled();
    },
  );
});
