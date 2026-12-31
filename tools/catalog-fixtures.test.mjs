// The fixtures that write the placeholder `outbox` table (research R-08) must stay out of
// production builds: they are reachable only through the catalogue, and the catalogue only
// through the build-time constant SSPC_CATALOG.
import { readFileSync, readdirSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';

const app = join(process.cwd(), 'src', 'app');
const sources = readdirSync(app, { recursive: true })
  .map((file) => join(app, file.toString()))
  .filter((file) => file.endsWith('.ts') && !file.endsWith('.spec.ts'))
  .map((file) => ({ name: relative(app, file), text: readFileSync(file, 'utf8') }));

const importers = (module) =>
  sources
    .filter(({ text }) => new RegExp(`(from|import\\()\\s*'[^']*/${module}'`).test(text))
    .map(({ name }) => name);

describe('development fixtures', () => {
  it.each([
    {
      name: 'the fixtures are used by the catalogue page only',
      input: 'auth-fixtures-section',
      output: ['features/catalog/pages/catalog.ts'],
    },
    {
      name: 'the catalogue page is used by its routes only',
      input: 'catalog',
      output: ['features/catalog/catalog.routes.ts'],
    },
    {
      name: 'the catalogue routes are used by the route table only',
      input: 'catalog.routes',
      output: ['app.routes.ts'],
    },
  ])('$name', ({ input, output }) => {
    // given / when / then
    expect(importers(input)).toEqual(output);
  });

  it('the route table imports the catalogue only when SSPC_CATALOG is set', () => {
    // given
    const routes = sources.find(({ name }) => name === 'app.routes.ts').text;
    // when / then
    expect(routes).toMatch(/SSPC_CATALOG\s*\?\s*\{[^}]*catalog\.routes/);
  });
});
