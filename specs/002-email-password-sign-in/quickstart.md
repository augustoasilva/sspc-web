# Quickstart: Email and Password Sign-In

**Feature**: [spec.md](spec.md) | **Plan**: [plan.md](plan.md) | **Contracts**: [contracts/](contracts/) | **iPhone record**: [validation.md](validation.md)

Runnable checks that prove the feature end to end. Sections 1 and 2 need only this repository; 3 to 5 need the companion API's local stack. Commands for the sibling repository are marked **(check)** because that repository is still changing.

## Prerequisites

- Node and npm as in `package.json`; `npm ci` done.
- The sibling repository `../sspc-api` checked out next to this one, with its local stack (`make stack` or the repository's current equivalent **(check)**), the web option enabled so the stack serves this app, and `MIN_APP_VERSION` left at its default `0.0.0` (a higher value makes this build, which reports `0.0.0`, receive `426` on gated routes).
- A **synthetic** account, created for the test only, with the API's command-line tool (`sspc-api user create`, see `../sspc-api/specs/003-user-auth/quickstart.md` §2 **(check)**). Never a real person's account. Choose any throw-away password; do not write it into any file of this repository.
- `STITCH_API_KEY` exported only if you want the agent to read Stitch; nothing here needs it.

## 1. Static checks and tests (this repository only)

| # | Command | Expected |
|---|---------|----------|
| 1.1 | `npm run api:types` then `git diff --exit-code -- src/app/core/api/schema.d.ts` | no diff: the committed types equal the sibling contract |
| 1.2 | `npm run lint` | no errors; the boundary rules pass (login page imports `ui` and `core` by alias only; `ui` imports no `core`, router, HTTP or Dexie) |
| 1.3 | `npm run design:lint && npm run tokens:check` | clean; no new literal colour, size or font in `src/app/ui/text-field` or `form-error` |
| 1.4 | `npm test` | all suites pass, including `Auth`, the interceptor, the guards, `TypingPause`, `AppUpdate` forced path, About sign-out, the login page and both new components with axe |
| 1.5 | `npm run test:tools` | passes, including `tools/ngsw-api-exclusion.test.mjs` (no asset or data pattern matches `/api/v1/auth/login`, `/api/v1/auth/logout`, `/api/v1/me`, `/api/v1/sync`; `navigationUrls` excludes them; helper agrees with the real ngsw generator) |
| 1.6 | `npm run policy` | passes, including this feature’s validation record under §7 |
| 1.7 | `npm run build` | within the initial-bundle budget (warning at 400 kB, error at 600 kB); the login page is a lazy chunk |

## 2. Development server against the local API

| # | Action | Expected |
|---|--------|----------|
| 2.1 | start the API locally and `npm start` (the dev proxy forwards `/api` to `localhost:8080`) | the app opens on the sign-in screen: no app bar, no tab bar, brand header, two fields, "Entrar no Studio" |
| 2.2 | submit empty, then an email without `@`, then an email only | field messages appear next to the fields; the network panel shows no request |
| 2.3 | submit a wrong password for the synthetic account | banner "E-mail ou senha incorretos."; email kept, password cleared, focus on the password field; the same banner for an unknown email |
| 2.4 | submit the right password | "Início" opens; reload the page: it opens on "Início" with no sign-in screen |
| 2.5 | About → "Sair da conta" with nothing unsynced | signed out at once; the sign-in screen is empty (no email prefilled) |
| 2.6 | sign in, type text in the test field of the catalogue (`/_ds`, development builds), then About → "Sair da conta" | the warning dialog appears with "Cancelar" focused; "Cancelar" changes nothing; "Sair mesmo assim" signs out and the draft's `outbox` row (section 5) is still in IndexedDB |
| 2.7 | revoke the account's sessions from the API tool, then bring the app to the foreground | after the typing pause the app shows the sign-in screen with "Sua sessão terminou…", the email prefilled, and after signing in you return to the screen you were on |
| 2.8 | set the browser text zoom to 200% and repeat the sign-in screen, its banners and the sign-out dialog | no clipped text and no lost control (FR-037) |

## 3. Production build over the local stack: nothing under `/api` is cached

Use an image built with `SSPC_CATALOG=false` (the default), so the result describes what ships.

| # | Action | Expected |
|---|--------|----------|
| 3.1 | build the production image/bundle, serve it through the stack (feature 002 of the API), open it on the computer in a browser over the trusted HTTPS address | the app loads; the service worker registers |
| 3.2 | sign in with the synthetic account, open "Sobre", sign out, sign in again | pause for the sign-out checks in 3.7 and then sign in again |
| 3.3 | DevTools → Application → Cache Storage: open every cache, look at the request URLs | no entry whose path starts with `/api/`; only app files |
| 3.4 | DevTools → Network, tick "Offline", then in the console run `fetch('/api/v1/me')` | the call **fails**: a network error, or the worker's own `504` with no identity; it is not answered from a cache |
| 3.5 | with the network back, `fetch('/api/v1/me')` | `200` with the identity, response header `Cache-Control: no-store` |
| 3.6 | navigate the tab to `/api/v1/me` by typing the address | the browser shows the API's JSON (or its `401`), not the app's `index.html` (navigation exclusion) |

| 3.7 | immediately after sign-out, inspect IndexedDB, Local Storage, Session Storage and visible UI. Exercise Back and restore a previously opened private page before signing in again | no prior name, email, return path or credential in application storage and no private frame. Retained work may have an opaque account reference. The browser-managed cookie is cleared |
| 3.8 | with normal caching enabled, inspect login, logout and both identity statuses, including a protected 401. Inspect renew/clear responses when present. Check the network headers and repeat an identity request offline | `Cache-Control: no-store`, no replay from HTTP cache, SW or restored view. Inspect metadata without exporting traffic or recording values |

The reviewer runs this section on desktop and repeats the storage, cache and restore checks in Safari Web Inspector for Validation item 5. Record pass or fail only. Do not capture response bodies or credential-bearing header values.

## 4. Offline and start-up speed (the installed app is verified on the iPhone; see validation.md)

| # | Action | Expected |
|---|--------|----------|
| 4.1 | signed in; stop the API; force-quit and reopen the app (browser: reload) | opens straight to "Início" within 1 second; no sign-in screen, no error page |
| 4.2 | same with the device offline | same result; About shows the saved name and email |
| 4.3 | start the API again and bring the app to the foreground | no sign-in screen; the app keeps working |
| 4.4 | sign out, then open the app offline | the sign-in screen appears; tapping "Entrar no Studio" shows "Sem conexão…" and sends nothing |
| 4.5 | with the session revoked on the server and the device offline, open the app | opens to "Início" as before; the sign-in screen appears only after connectivity returns, after a typing pause, and nothing written is lost |

## 5. Unsynced work stays on the device

The test field of the catalogue saves its draft as an `outbox` row of the signed-in account. Also seed the table with a row owned by the synthetic account (development builds expose a console helper in the catalogue route, `seedOutboxRow()`; production builds do not). On the iPhone this section runs on a local-stack image built with `SSPC_CATALOG=true` (the Dockerfile build argument), because the fixtures exist only there; section 3 runs on an image built with `SSPC_CATALOG=false`. Record the flag in the validation record.

| # | Action | Expected |
|---|--------|----------|
| 5.1 | with the row present, sign out with "Sair mesmo assim" | the row is still in IndexedDB (`sspc` → `outbox`); no name or email remains in `meta` |
| 5.2 | sign in as a second synthetic account | the row is not counted or shown for the second account |
| 5.3 | sign in again as the first account | the row is counted again; the sign-out warning appears again |
| 5.4 | use a test field that cannot save, trigger session end, and blur the field | keep the exact text visible and block navigation. Restore the save routine, retry, then sign in as the same account and compare every character |

## 6. Forced update (fakes only in this feature)

The API gates only `/sync`, and the app has no sync client yet, so a real `426` cannot be provoked on the phone here (plan, Known limits). The behaviour is proved by the `AppUpdate` and interceptor suites (section 1.4): banner at once, restart only at a typing pause, one automatic attempt per version per 10 minutes and a stop on post-reload refusal, failure banner with "Tentar de novo", dialog closed first. The end-to-end check moves to the sync feature.

## 7. Validation record text policy

Extend `scripts/policy/validation-record.mjs` and its table-driven checks to include this file as part of `npm run policy`. Keep feature 001’s rules for IP addresses, local host names, certificate fingerprints, JSON log lines and the Cleanup heading. For this feature also reject case-insensitively:

- Email-shaped text matching ``[A-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Z0-9-]+(?:\.[A-Z0-9-]+)+``.
- Lines with a credential or header assignment matching `\b(?:password|senha|(?:set-)?cookie|authorization|(?:access[_-]?|refresh[_-]?)?token)\s*[:=]\s*\S`.
- Bearer values matching `\bbearer\s+[A-Z0-9._~+/=-]+`, or a standalone 43-character base64url value bounded on both sides by the start/end of line or a character outside `[A-Za-z0-9_-]`, matching the API session credential shape.

Scan the entire validation record. Test positive patterns with synthetic strings and test the blank record as a passing fixture. Reports identify the line number and rule without reprinting the value. Arbitrary unlabeled passwords and screenshot contents require manual review. Record outcomes using pass or fail and short non-sensitive notes.

## Cleanup

Use an isolated disposable local stack from the start. Sign out of the synthetic accounts and reset only that stack’s test data with the API’s `make stack-reset` workflow. Verify against the newly initialized stack that the former fixture accounts can no longer sign in. Record the cleanup outcome as pass or fail without account names, emails, credentials or logs. Clear browser and iPhone site data and remove the installed test app when finished. Review notes and screenshots for secrets before keeping them.
