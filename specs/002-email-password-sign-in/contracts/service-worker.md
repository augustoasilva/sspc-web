# Contract: Service Worker and the API

**Feature**: [spec.md](../spec.md) | **Plan**: [plan.md](../plan.md) | **Research**: R-10 | **API requirement**: `sspc-api` feature 003, FR-030

Authentication and identity responses, and every response that sets or clears the session cookie, including renewal and protected `401` responses, must carry `Cache-Control: no-store`. The app's service worker must never store them. This feature makes that a configuration rule with an automated test.

## `ngsw-config.json`

| Rule | Value |
|------|-------|
| `dataGroups` | **absent**. No pattern may cover `/api`. The existing test "there is no dataGroups key" stays and is the first line of defence |
| `assetGroups` | keep the current positive patterns: `app` (prefetch: shell, manifest, favicon, `/*.css`, `/*.js`, `/media/*.woff2`, `/icons/*.png`, `/images/*.webp`) and `assets` (lazy: `/**/*.(svg\|jpg\|jpeg\|png\|webp\|avif\|gif\|woff2)`). Add `!/api/**` to each asset file group and no runtime asset URL pattern matching the API |
| `navigationUrls` | `["/**", "!/**/*.*", "!/**/*__*", "!/**/*__*/**", "!/api/**"]` (the worker's default list plus the API exclusion) |
| `navigationRequestStrategy` | unchanged (default `performance`) |

Why it is safe even without the rules: the Angular worker caches only `GET` and `HEAD` requests, so `POST /auth/login` and `POST /auth/logout` are never stored. The residual risk is a `GET` such as `/me` being matched by a pattern; the rules above and the test below remove it.

## Test: `tools/ngsw-api-exclusion.test.mjs`

Runs with `npm run test:tools` (node environment). Table-driven; names "given …, when …, then …"; bodies marked `// given`, `// when`, `// then`.

### Helper `tools/ngsw-glob.mjs`

Exports `globToRegex(glob)` and `matches(glob, url)` implementing ngsw's rules as in `@angular/service-worker/fesm2022/config.mjs` (`globToRegex`, `urlToRegex`, `processNavigationUrls`): the pattern is split on `/`; a `**` segment before the end matches any number of segments, a trailing `**` matches the rest; `*` matches within one segment (no `/`); `?` matches one character (not `/`); `(a|b)` groups; everything else literal; the whole URL must match (`^…$`); a leading `!` marks a negative `navigationUrls` entry, evaluated after positives (a URL is navigable if it matches a positive entry and no negative one).

### Cases

| Given | When | Then |
|-------|------|------|
| each of `/api/v1/auth/login`, `/api/v1/auth/logout`, `/api/v1/me`, `/api/v1/sync` | every pattern of every `assetGroups[].resources.files` and `.urls` is applied | none matches |
| an API-shaped URL with an asset extension, such as `/api/v1/example.svg` | apply asset rules including negations | excluded |
| the same four URLs | every `dataGroups[].urls` is applied (there are none) | none matches, and the config has no `dataGroups` key |
| the same four URLs | `navigationUrls` is evaluated | the URL is **not** navigable (excluded by `!/api/**`) |
| `/api/v1/healthz` and `/api/` | `navigationUrls` is evaluated | not navigable |
| `/`, `/sobre`, `/entrar` | `navigationUrls` is evaluated | navigable (the exclusion does not catch app routes) |
| `/api-docs` (a path that only starts with `api`) | `navigationUrls` is evaluated | navigable (the exclusion is `/api/**`, not a prefix of the word) |
| the helper | known pairs `/**` vs `/a/b`, `/*.js` vs `/a/b.js`, `/**/*.*` vs `/a/b.js`, `/*.js` vs `/main-ABC.js` | match results equal the ngsw behaviour listed in the test (guards the helper itself) |
| the real `Generator` (`@angular/service-worker/config`) run on the repository's config over a fake filesystem holding the built file names | the generated `ngsw.json` is read | no `assetGroups[].patterns`, `dataGroups[].patterns` entry matches the four URLs, and `navigationUrls` rejects them (guards helper drift against the real generator) |

## Verification beyond the test

Quickstart section 3 inspects Cache Storage in the production build after signing in (nothing under `/api/`), and shows that offline `GET /api/v1/me` fails instead of being answered from a cache. Validation item 5 repeats the cache inspection on the iPhone.

Validate the HTTP cache and restored pages under Quickstart §3 and Validation item 5. No API response may be persisted in app-managed stores. Restored views must also satisfy FR-026.
