// Table-driven spec for authInterceptor's header work (contracts/auth-client.md, FR-043).
import { HttpClient, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { APP_BUILD_INFO } from '../app-version';
import { authInterceptor } from './auth-interceptor';

describe('authInterceptor', () => {
  beforeEach(() => {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(withInterceptors([authInterceptor])),
        provideHttpClientTesting(),
        { provide: APP_BUILD_INFO, useValue: { version: '1.2.3+rc.1' } },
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
  ])('$name, then X-App-Version is $output', ({ input, output }) => {
    // given
    const http = TestBed.inject(HttpClient);
    // when
    http.get(input).subscribe();
    const { request } = TestBed.inject(HttpTestingController).expectOne(input);
    // then
    expect(request.headers.get('X-App-Version')).toBe(output);
  });
});
