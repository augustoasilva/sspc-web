// Table-driven spec for validateReturnPath (FR-017).
import { validateReturnPath } from './return-path';

// `/entrar` and `/api/v1/me` count as known here, to show they are refused all the same.
const known = new Set(['/', '/sobre', '/entrar', '/api/v1/me']);
const isKnownRoute = (path: string) => known.has(path);

describe('validateReturnPath', () => {
  it.each([
    {
      name: 'given an internal route, when it is validated, then it is kept',
      input: '/sobre',
      output: '/sobre',
    },
    {
      name: 'given the start page, when it is validated, then it is kept',
      input: '/',
      output: '/',
    },
    {
      name: 'given a query and a fragment, when it is validated, then both are stripped',
      input: '/sobre?x=1#y',
      output: '/sobre',
    },
    {
      name: 'given a trailing slash, when it is validated, then it is removed',
      input: '/sobre/',
      output: '/sobre',
    },
    {
      name: 'given a protocol-relative URL, when it is validated, then null',
      input: '//evil.example',
      output: null,
    },
    {
      name: 'given a doubled separator, when it is validated, then null',
      input: '/sobre//x',
      output: null,
    },
    { name: 'given a backslash, when it is validated, then null', input: '/\\evil', output: null },
    {
      name: 'given an encoded slash, when it is validated, then null',
      input: '/%2fevil',
      output: null,
    },
    {
      name: 'given an encoded backslash, when it is validated, then null',
      input: '/%5Cevil',
      output: null,
    },
    {
      name: 'given a parent segment, when it is validated, then null',
      input: '/sobre/../sobre',
      output: null,
    },
    {
      name: 'given a tab inside the path, when it is validated, then null',
      input: '/\t/evil.example',
      output: null,
    },
    {
      name: 'given matrix parameters, when it is validated, then null',
      input: '/sobre;x=1',
      output: null,
    },
    {
      name: 'given an API route, when it is validated, then null',
      input: '/api/v1/me',
      output: null,
    },
    {
      name: 'given the guest route, when it is validated, then null',
      input: '/entrar',
      output: null,
    },
    {
      name: 'given an unknown route, when it is validated, then null',
      input: '/zzz',
      output: null,
    },
    {
      name: 'given an external URL, when it is validated, then null',
      input: 'https://evil.example/sobre',
      output: null,
    },
    {
      name: 'given a relative path, when it is validated, then null',
      input: 'sobre',
      output: null,
    },
    { name: 'given an empty string, when it is validated, then null', input: '', output: null },
    {
      name: 'given a value that is not a string, when it is validated, then null',
      input: 42,
      output: null,
    },
  ])('$name', ({ input, output }) => {
    // given / when
    const path = validateReturnPath(input, isKnownRoute);
    // then
    expect(path).toBe(output);
  });
});
