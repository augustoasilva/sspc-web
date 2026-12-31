// The sign-in screen loads nothing from another origin (FR-042), and the server's policy keeps
// it so. A failure names the file and the line, never the value. Runs with `npm run test:tools`.
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

const REMOTE = [
  // An absolute URL, anywhere.
  /https?:\/\//i,
  // A protocol-relative one, quoted, in `url(…)` or as an attribute value.
  /(?:["'`(]|=)\s*\/\/[\w-]+\./,
  // A style sheet imported from another origin.
  /@import\s+(?:url\(\s*)?["']?\s*(?:https?:)?\/\//i,
];

// The 1-based numbers of the lines that point to another origin.
const remoteLines = (text) =>
  text
    .split('\n')
    .flatMap((line, index) => (REMOTE.some((pattern) => pattern.test(line)) ? [index + 1] : []));

const filesIn = (folder) =>
  readdirSync(path.join(root, folder), { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile() && /(?<!\.spec)\.(ts|html|scss|css|svg)$/.test(entry.name))
    .map((entry) => path.relative(root, path.join(entry.parentPath, entry.name)));

const scanned = [
  'src/index.html',
  ...['src/app/features/auth', 'src/app/ui/text-field', 'src/app/ui/form-error'].flatMap(filesIn),
];

describe('same-origin assets', () => {
  it.each(scanned)('given %s, when scanned, then nothing points to another origin', (file) => {
    // given
    const text = readFileSync(path.join(root, file), 'utf8');
    // when
    const found = remoteLines(text).map((line) => `${file}:${line}`);
    // then
    expect(found).toEqual([]);
  });

  it('given the folders, when listed, then the sign-in templates and styles are scanned', () => {
    // given / when / then
    expect(scanned).toEqual(
      expect.arrayContaining([
        'src/app/features/auth/pages/login.html',
        'src/app/features/auth/pages/login.scss',
      ]),
    );
  });

  it.each([
    { name: 'a script', input: '<script src="https://cdn.example/a.js"></script>', output: [1] },
    { name: 'a font link', input: '\n<link href="//fonts.example/f" />', output: [2] },
    { name: 'a style url', input: 'a { background: url(//img.example/a.png); }', output: [1] },
    { name: 'an imported sheet', input: "@import url('http://x.example/a.css');", output: [1] },
    { name: 'an unquoted attribute', input: '<img src=//img.example/a.png>', output: [1] },
    { name: 'a comment', input: '// The page. See features/auth.', output: [] },
    { name: 'a local path', input: '<img src="/icons/a.png" />', output: [] },
  ])('given $name, then the scanner reports lines $output', ({ input, output }) => {
    // given / when / then
    expect(remoteLines(input)).toEqual(output);
  });
});

describe('Caddyfile content security policy', () => {
  const policy = /Content-Security-Policy "([^"]*)"/.exec(
    readFileSync(path.join(root, 'Caddyfile'), 'utf8'),
  )?.[1];
  const directives = (policy ?? '').split(';').map((directive) => directive.trim());

  it.each(["default-src 'self'", "connect-src 'self'"])(
    'given the policy, then it has %s',
    (directive) => {
      // given / when / then
      expect(directives).toContain(directive);
    },
  );
});
