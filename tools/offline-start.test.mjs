// Static check for the offline start (FR-005, T062): the app sources make no HTTP request
// at startup. Feature 002 registers the HTTP client in app.config.ts (T015) and calls the API
// only from Auth, on a person's action; no other file under src/app may use HttpClient until it
// is listed here. Runs in CI with `npm run test:tools`.
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

// The files that may name the client: its registration, and Auth (T023).
const REGISTRATION = path.join('src', 'app', 'app.config.ts');
const AUTH = path.join('src', 'app', 'core', 'auth', 'auth.ts');

// Every non-spec TypeScript file under a directory.
function listSources(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return listSources(full);
    return entry.name.endsWith('.ts') && !entry.name.endsWith('.spec.ts') ? [full] : [];
  });
}

describe('offline start (src/app)', () => {
  it.each([
    {
      name: 'given the app sources, then only the registration and Auth reference HttpClient',
      token: 'HttpClient',
      allowed: [REGISTRATION, AUTH],
    },
    {
      name: 'given the app sources, then only the registration provides HttpClient',
      token: 'provideHttpClient',
      allowed: [REGISTRATION],
    },
  ])('$name', ({ token, allowed }) => {
    // given the non-spec sources under src/app
    const sources = listSources(path.join(root, 'src', 'app'));
    // when they are searched for the token
    const hits = sources.filter((file) => readFileSync(file, 'utf8').includes(token));
    // then only the listed files use it
    expect(hits.map((file) => path.relative(root, file)).sort()).toEqual([...allowed].sort());
  });
});
