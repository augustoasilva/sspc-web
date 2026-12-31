// The service worker never stores or answers anything under /api (contracts/service-worker.md,
// research R-10). Table-driven; runs with `npm run test:tools`.
import { Generator } from '@angular/service-worker/config';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { globToRegex, isNavigable, matches, matchesList } from './ngsw-glob.mjs';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const config = JSON.parse(readFileSync(path.join(root, 'ngsw-config.json'), 'utf8'));
const API = ['/api/v1/auth/login', '/api/v1/auth/logout', '/api/v1/me', '/api/v1/sync'];
const groups = config.assetGroups.map((group) => ({ name: group.name, ...group.resources }));

describe('asset and data rules', () => {
  it.each(API)('given %s, when every asset pattern is applied, then none matches', (url) => {
    for (const { files = [], urls = [] } of groups) {
      // given / when
      const listed = matchesList(files, url);
      const runtime = urls.some((glob) => matches(glob, url));
      // then
      expect([listed, runtime]).toEqual([false, false]);
    }
  });

  it.each(groups.map((group) => ({ name: group.name, input: group.files })))(
    'given an API URL with an asset extension, when the $name group is applied, then it is excluded',
    ({ input }) => {
      // given
      const urls = ['/api/v1/example.svg', '/api/v1/a/b.woff2', '/api/example.js'];
      // when
      const listed = urls.filter((url) => matchesList(input, url));
      // then
      expect(listed).toEqual([]);
      expect(input).toContain('!/api/**');
    },
  );

  it('given the config, when read, then it has no data group', () => {
    // given / when / then
    expect('dataGroups' in config).toBe(false);
  });
});

describe('navigation rules', () => {
  it.each([
    ...API.map((input) => ({ input, output: false })),
    { input: '/api/v1/healthz', output: false },
    { input: '/api/', output: false },
    { input: '/', output: true },
    { input: '/sobre', output: true },
    { input: '/entrar', output: true },
    { input: '/api-docs', output: true },
  ])('given $input, when navigated to, then the app answers: $output', ({ input, output }) => {
    // given / when
    const navigable = isNavigable(config.navigationUrls ?? [], input);
    // then
    expect(navigable).toBe(output);
  });

  it('given the config, when read, then the list is the default plus the API exclusion', () => {
    // given / when / then
    expect(config.navigationUrls).toEqual([
      '/**',
      '!/**/*.*',
      '!/**/*__*',
      '!/**/*__*/**',
      '!/api/**',
    ]);
  });
});

describe('the helper', () => {
  it.each([
    { name: 'given /** and /a/b', input: ['/**', '/a/b'], output: true },
    { name: 'given /*.js and /a/b.js', input: ['/*.js', '/a/b.js'], output: false },
    { name: 'given /**/*.* and /a/b.js', input: ['/**/*.*', '/a/b.js'], output: true },
    { name: 'given /*.js and /main-ABC.js', input: ['/*.js', '/main-ABC.js'], output: true },
    { name: 'given an alternation', input: ['/*.(png|svg)', '/a.svg'], output: true },
    { name: 'given ? and a slash', input: ['/a?b', '/a/b'], output: false },
    { name: 'given a literal dot', input: ['/a.js', '/axjs'], output: false },
  ])('$name, then it matches as ngsw does: $output', ({ input: [glob, url], output }) => {
    // given / when
    const matched = matches(glob, url);
    // then
    expect(matched).toBe(output);
    expect(new RegExp(`^${globToRegex(glob)}$`).test(url)).toBe(output);
  });

  it('given a negation before a positive entry, when listed, then the order decides as in ngsw', () => {
    // given / when / then
    expect(matchesList(['!/api/**', '/**'], '/api/a')).toBe(true);
    expect(matchesList(['/**', '!/api/**'], '/api/a')).toBe(false);
  });
});

describe('the generated ngsw.json', () => {
  // The names a build produces, and a hostile one under /api.
  const built = [
    '/index.html',
    '/manifest.webmanifest',
    '/favicon.ico',
    '/main-ABCDEF12.js',
    '/styles-ABCDEF12.css',
    '/media/font-ABCDEF12.woff2',
    '/icons/icon-192.png',
    '/images/photo.webp',
    '/api/v1/example.svg',
    ...API,
  ];
  const filesystem = {
    list: async () => built,
    read: async () => '',
    hash: async () => '0',
    write: async () => undefined,
  };

  it('given the repository config, when generated, then no rule reaches the API', async () => {
    // given
    const manifest = await new Generator(filesystem, '/').process(config);
    // when
    const urls = manifest.assetGroups.flatMap((group) => group.urls);
    const patterns = [...manifest.assetGroups, ...manifest.dataGroups].flatMap(
      (group) => group.patterns,
    );
    const navigable = (url) =>
      manifest.navigationUrls.some((rule) => rule.positive && new RegExp(rule.regex).test(url)) &&
      !manifest.navigationUrls.some((rule) => !rule.positive && new RegExp(rule.regex).test(url));
    // then
    expect(urls.filter((url) => url.startsWith('/api/'))).toEqual([]);
    expect(urls).toContain('/index.html');
    expect(patterns.filter((regex) => API.some((url) => new RegExp(regex).test(url)))).toEqual([]);
    expect(API.filter(navigable)).toEqual([]);
    expect(navigable('/sobre')).toBe(true);
  });
});
