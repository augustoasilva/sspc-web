# Implementation Plan: Email and Password Sign-In

**Branch**: `feature/002-email-password-sign-in` | **Date**: 2026-11-22 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `specs/002-email-password-sign-in/spec.md`, plus the planning input of 2026-11-22 (Stitch reading, generated API types, `AuthService`, interceptor, guards, login page, logout, service worker rules, tests, quickstart and validation record).

## Summary

The shell of feature 001 gains an identity. A person signs in with email and password against the companion API (`POST /api/v1/auth/login`, a `204` that sets an HttpOnly session cookie the app never sees), stays signed in, and from then on the app opens straight to "Início" with or without connectivity. The app confirms the session in the background with `GET /api/v1/me`; only a current-session protected `401` triggers automatic local session end, and only after a typing pause and a flush of whatever the person was typing. Sign-out needs the server, warns first when something is unsynced, and keeps unsynced work on the device under an internal account reference. A `426` makes the app update itself (check, activate, reload) once, never in a loop. The service worker is configured so that nothing under `/api` is ever stored.

How, in short: a generated OpenAPI type file (`openapi-typescript`), one `Auth` state holder in `core` backed by a Dexie `meta` table, a functional interceptor plus two functional guards, one login page in `features/auth`, two new `ui` components (`SspcTextField`, `SspcFormError`), a "Sair da conta" action on About that reuses `SspcDialog` and `SspcBanner`, and a tools test that proves the service worker configuration keeps the API out of its caches. Review the browser cache and restored views separately under SC-004.

## Technical Context

**Language/Version**: TypeScript 6 on Angular 22 (standalone, zoneless, signals, OnPush), as in feature 001.

**Primary Dependencies**: existing Angular 22, Angular CDK, `@angular/service-worker`, Lucide, RxJS. New runtime dependency: **Dexie 4** (allowed by Principle VIII, first use here). New development dependencies: **openapi-typescript 7** (named in Principle X) and **fake-indexeddb 6** (named in Principle VII). Justification in [research.md](research.md) R-02.

**Storage**: IndexedDB through Dexie, database `sspc`, version 1 with two tables: `meta` (key/value: saved identity, last email, return path) and `outbox` (placeholder owned by later features; this feature declares only `id` and `ownerId`); draft storage for the validation fixture follows the same ownership rule. One `localStorage` key for the forced-update attempt guard. Nothing in Cache Storage under `/api`. See [data-model.md](data-model.md).

**Testing**: Vitest through `ng test` (jsdom), table-driven `it.each` with "given … when … then" names and `// given`, `// when`, `// then` bodies; `HttpTestingController`, `fake-indexeddb`, `vi.useFakeTimers`; harnesses for `ui`; axe on every `ui` component. A node-environment tools test (`npm run test:tools`) for the service worker configuration.

**Target Platform**: installed PWA on iPhone (primary), desktop browsers (secondary). Same-origin API at `/api/v1` (cookie is `SameSite=Strict`, host-only; the app image's CSP allows `connect-src 'self'`).

**Project Type**: web application (single Angular project) consuming the sibling `sspc-api` contract.

**Performance Goals**: first usable screen within 1 second of launch for a signed-in person, offline or with the server down (FR-009, SC-002); the optimistic restore must not wait for IndexedDB or the network beyond one local read. Sign-in round trip is the server's; the client gives up and explains after 20 seconds (research R-05; the spec leaves the number open).

**Constraints**: offline-first (Principle I): the saved identity and unsynced work are never discarded before the server confirms. No Background Sync. The password lives only in the form control and the request body. Route paths and UI text in Brazilian Portuguese (Principle XIII). Initial bundle budget 400 kB warning, 600 kB error: login and the new `ui` components load lazily; `auth` core code is small; Dexie adds roughly 30 kB gzipped to the initial chunk and must be checked against the budget in the first build task.

**Scale/Scope**: two people, one device each. One new page, two new `ui` components, one new core area (`auth`, `db`, `api`), three modified existing pieces (`AppUpdate`, `UnsavedWork`, About page), one new service worker test.

## Plan decisions that refine the spec or the planning input

These are the points where reading the API contract, the code and Stitch changed or sharpened what was asked. Each is recorded with its reason in [research.md](research.md).

| # | Decision | Why |
|---|----------|-----|
| D-01 | Startup restores the cached person **first** and confirms with `GET /me` in the background; the guard waits for `/me` only when nothing is cached | FR-009 and SC-002 forbid waiting for the server; the input's "on startup GET /me" is kept, but off the critical path (R-05) |
| D-02 | Only a current-session `401` from a same-origin protected API request ends the local session | `login` answers `401 invalid_credentials` for a wrong password; treating that as an ended session would loop (R-04) |
| D-03 | `426` flow is: wait for a typing pause, flush unsaved text, `checkForUpdate()`, `activateUpdate()`, reload; one automatic attempt per version in 10 minutes, with a stop on the first post-reload refusal (FR-031) | `activateUpdate()` alone only switches to a version already downloaded; FR-016a, FR-029, FR-030, FR-031 (R-07) |
| D-04 | The interceptor sends `X-App-Version` as the numeric `MAJOR.MINOR.PATCH` core of the build version | the API accepts only `^[0-9]+\.[0-9]+\.[0-9]+$` and answers `426` to `0.0.0+dev` or `1.2.3+rc.1` as written (R-07) |
| D-05 | Route path is `/entrar` (not `/login`) | Principle XIII: route paths are in Portuguese |
| D-06 | The state holder is the class `Auth` in `core/auth/auth.ts` (not `AuthService`) | Principle III naming: no `.service` suffix, class names as the CLI generates them; the same style as `AppUpdate` and `Connectivity` |
| D-07 | "Outbox" is a Dexie table declared here with only `id` and `ownerId`; "unsynced" is outbox rows of the current account **or** a dirty field | the web app has no outbox yet; later features own the payload; the spec's A-003 and FR-020 to FR-027 apply to both (R-08) |
| D-08 | Signing out while offline is refused **before** the unsynced warning | FR-023: it needs the server, so a warning that leads nowhere would mislead (R-09) |
| D-09 | `POST /auth/logout` and `POST /auth/login` always send a JSON body (`{}` for logout) | the API answers `415` to an unsafe request without `Content-Type: application/json`, even with an empty body (R-04) |
| D-10 | Sign-in button label is the Stitch copy "Entrar no Studio"; the spec has since been aligned to it | A-007 of the spec; Stitch wins for copy (R-01) |
| D-11 | The show/hide password control is a pressed-state toggle ("Mostrar senha"), not Stitch's single "Revelar ou ocultar senha" label | the pressed state is announced by assistive technology; the visual is unchanged (R-01) |
| D-12 | Failures are told apart by HTTP status, never by the `error` code in the body | the API's published `Error.error` enum lacks `too_many_attempts` and `source_unavailable`, which the contract returns; the mismatch is raised with `sspc-api` (R-03) |
| D-13 | The new typed `TypingPause` service in `core` drives FR-016a for both session end and forced update | one rule, one place, one test table (R-06) |
| D-14 | The spec's Story 5 scenario 4 (forced update while on the sign-in screen) cannot occur against the current API, which gates only `/sync`; the interceptor handles trusted same-origin API `426` responses | verified by interceptor tests; no iPhone check for it in this feature (R-07, Known limits) |
| D-15 | A forced update holds the session end (`Auth.holdSessionEnd()`, released only if the update fails) | spec edge case: when "too old" and "session invalid" arrive together, the update goes first (R-07) |
| D-16 | A `canDeactivate` guard on About turns the back gesture into "Cancelar" while the sign-out dialog is open | FR-025; `SspcDialog` handles only Escape and the scrim (R-09) |

## Constitution Check

*GATE: passes before Phase 0 and again after Phase 1, with the open gates below.*

| Principle | Status | How the plan satisfies it |
|-----------|--------|---------------------------|
| I. Offline-First | Pass | The saved identity opens the app offline; unsynced work (outbox rows and dirty fields) is never deleted by sign-out, session end or update (FR-020, FR-026, FR-027); screens read from the cached user, not the network. Sign-in and sign-out require a connection |
| II. iOS Safari Primary | Pass, verified later | No Background Sync; session re-checks run at start-up, foreground and connectivity regained. Done only after the iPhone record in [validation.md](validation.md) |
| III. Modern Angular | Pass | Standalone, zoneless, OnPush, signals; `Auth` state in `signal()`/`computed()`; functional interceptor and guards; typed reactive forms; lazy `/entrar`; class and file names without suffixes (D-06) |
| IV. Structure and Boundaries | Pass | `core/auth`, `core/db`, `core/api`; `features/auth/pages`; `ui` gets two components that import only Angular, CDK, Lucide and tokens (`@angular/forms` for the value accessor is Angular). The login page imports `ui` and `core` by alias, never another feature; About (a different feature) reaches `Auth` through `core`, not through `features/auth` |
| V. Design System with the Screens | Pass, gated | `SspcTextField` and `SspcFormError` ship with README, harness, table tests, axe and catalogue entry before the page uses them ([contracts/ui-components.md](contracts/ui-components.md)); `SspcBanner`, `SspcDialog`, `SspcButton` are reused |
| VI. Design Source | **Gate G-1: decided, screens pending** | Login screens read and recorded (R-01). Three states have **no Stitch screen** yet and must exist before their UI is built: login errors, About with "Sair da conta" and the sign-out confirmation; the owner decided on 2026-11-22 that the agent creates or edits them, with approval of each Stitch call (task T005). The forced-update banner reuses the existing banner design by the owner's approval. See "Design gates" |
| VII. Test Discipline | Pass | Every test table-driven, harness-driven for `ui` and the login page, fakes through TestBed, `HttpTestingController`, `fake-indexeddb`, fake timers; axe on both new components |
| VIII. Dependencies | Pass, justified | Dexie (allowed), openapi-typescript and fake-indexeddb (dev only, named in the constitution). Not added: any form, state or HTTP library |
| IX. Quality Gates | Pass | `api:types` output is committed; whether CI regenerates it and fails on a diff is an open decision for the owner (research Open item 3, task T006); lint, stylelint, tokens, tests, budget, audit as before; the policy script is extended to this feature's record (R-12) |
| X. API Contract | Pass, one note | Types generated and used as-is (camelCase), never edited; `X-App-Version` on every request; `426` handled by forcing an update without losing local data. The `Error` enum mismatch in `openapi.yaml` is a change request to `sspc-api` (D-12) |
| XI. User Experience | Pass | Mobile-first, 48 px targets (Stitch inputs are 52, button 48), light and dark, labelled fields, error text tied to its field, keyboard-safe layout. The sync status indicator of the principle belongs to the sync feature; this feature adds none. The connection chip of feature 001 stays on every private screen and is hidden only on the bare sign-in screen (research R-01) |
| XII. Release Discipline | Pass | Squash-merge into `develop`; the version sent to the API is derived from `APP_VERSION` (D-04) so release candidates are not mistaken for unreadable versions |
| XIII. Language and Naming | Pass | English identifiers and comments; Portuguese UI text and `/entrar` |

### Security acceptance coverage

| Check | Evidence to produce during implementation |
|---|---|
| Sign-in | Compare unknown email and wrong password for rendered state, focus and busy lifecycle. Cover the wait header, input limits, insecure submission, clearing the password on every network outcome, autofill, pasting and masking. |
| Session and data | Cover stale and unrelated 401s, all refresh triggers, eviction at the session cap, offline storage eviction, prefill expiration and account changes during pending reads. Verify cross-site navigation and restored private routes under Validation items 3–5. |
| Logout | Cover idempotent 204, 403, 415 and timeout, logout racing an update, local purge before rendering and durable save before submission. |
| Forced update | Cover redirected and out-of-origin responses, repeated 426s, post-reload refusal, offline retry, every typing pause and missing or failed save routines. Verify each character stays intact across a blocked transition and successful retry. |
| Privacy | Run SC-004, review the R-01 copy, check local-only assets, check diagnostics and run the Quickstart §7 text policy. |

**Post-design re-check (after Phase 1)**: no new violation. Complexity Tracking below is empty. Gate G-1 stays open until the three Stitch screens exist (task T005); it blocks the tasks that build those states (T030, T037, T044, T051), not the rest.

## Design gates (Principle VI)

| Gate | What is missing in Stitch | Blocks | Needed from the owner |
|------|---------------------------|--------|-----------------------|
| G-1a | Sign-in with errors: field error state, error banner, busy, throttled, offline, session-ended | the login page's error states (US1 scenarios 5 to 9, US3 scenario 1; scenario 4's field errors are built from the existing board) | **Decided 2026-11-22**: the agent creates "Entrar no SSPC Studio (Erros)" light and dark, with the owner's approval of each call. The fields' error look is already on the components board ("Campos de Formulário"), so the field part can be built from it |
| G-1b | About with the "Sair da conta" action | the About change (US4) | **Decided 2026-11-22**: the agent edits "Sobre - SSPC Studio" light and dark, with the owner's approval of each call |
| G-1c | Sign-out confirmation dialog (and the unsynced warning copy) | the dialog (US4 scenario 2) | **Decided 2026-11-22**: the agent creates "Confirmação de Saída (Mobile)" light and dark, modelled on "Confirmação de Atualização", with the owner's approval of each call |
| G-1d | Forced-update banner and its failure state | US5 scenarios 1 and 5 | **Decided 2026-11-22**: the owner accepts the existing "Nova versão disponível" banner pattern with the R-01 copy; no Stitch write |

The login page itself (layout, fields, button, ornaments, both themes) is fully designed and is not blocked. Proposed copy for the missing states is in [research.md](research.md) R-01 for the owner's approval; nothing has been written to Stitch.

## Project Structure

### Documentation (this feature)

```text
specs/002-email-password-sign-in/
├── plan.md              # This file
├── research.md          # Phase 0: Stitch reading, decisions, alternatives
├── data-model.md        # Phase 1: Dexie schema, Auth state, transitions
├── quickstart.md        # Phase 1: runnable validation
├── validation.md        # Phase 1: iPhone checklist to fill in
├── contracts/
│   ├── auth-client.md       # endpoint and status to client behaviour; interceptor; guards; start-up
│   ├── service-worker.md    # ngsw rules and the configuration test
│   └── ui-components.md     # SspcTextField and SspcFormError specifications
├── checklists/requirements.md
└── tasks.md             # Phase 2 (/speckit-tasks)
```

### Source Code (repository root)

```text
package.json                         # + dexie; + openapi-typescript, fake-indexeddb (dev); script api:types
ngsw-config.json                     # exclude /api/** from navigation and assets; still no dataGroups
src/
├── app/
│   ├── app.routes.ts                # + /entrar (guestGuard), authGuard on private routes
│   ├── app.config.ts                # + provideHttpClient(withInterceptors([authInterceptor])), environment initializer for Auth
│   ├── app.html                     # + forced-update banner states
│   ├── core/
│   │   ├── api/schema.d.ts          # generated by openapi-typescript, committed, never edited
│   │   ├── db/sspc-db.ts            # Dexie database `sspc` v1: meta, outbox
│   │   ├── db/outbox.ts             # count of rows per owner; never deletes
│   │   ├── auth/auth.ts             # Auth: user, status; restore, signIn, signOut, sessionEnded
│   │   ├── auth/auth-interceptor.ts # X-App-Version, 401 and 426 handling
│   │   ├── auth/auth-guard.ts       # authGuard, guestGuard
│   │   ├── auth/auth-meta.ts        # typed access to the `meta` keys (user, lastEmail, returnTo) with the 24-hour expiry
│   │   ├── auth/return-path.ts      # validateReturnPath: only recognised internal routes (FR-017)
│   │   ├── auth/private-view.ts     # cross-view sign-out broadcast; pageshow and pagehide handling for private screens (FR-026)
│   │   ├── auth/app-version-header.ts # numeric core of APP_VERSION
│   │   ├── typing-pause.ts          # FR-016a
│   │   ├── unsaved-work.ts          # + flush callbacks, + hasUnsynced combining outbox
│   │   └── app-update.ts            # + forced update (426) path
│   ├── features/
│   │   ├── auth/
│   │   │   ├── auth.routes.ts
│   │   │   └── pages/login.{ts,html,scss,spec.ts}
│   │   ├── about/pages/about.*      # + "Sair da conta", dialog, messages
│   │   └── catalog/                 # + sections for the two new components; development-only `sections/auth-fixtures-section.ts` with `seedOutboxRow()`, the save-capable draft field (kept as an `outbox` row) and the blocked test field (absent from production builds)
│   └── ui/
│       ├── text-field/              # SspcTextField: README, harness, spec, catalogue section
│       └── form-error/              # SspcFormError: README, harness, spec, catalogue section
src/testing/
└── fake-db.ts                       # fresh fake-indexeddb database per test; plus new fakes in fakes.ts
tools/
├── ngsw-glob.mjs                    # applies ngsw's glob rules (small helper)
├── ngsw-api-exclusion.test.mjs      # the service worker configuration test
└── same-origin-assets.test.mjs      # no third-party asset in the new screens; CSP stays same-origin (FR-042)
scripts/policy/
├── validation-record.mjs            # + this feature's validation.md
└── validation-record.test.mjs       # tests of the record text rules
```

**Structure Decision**: single Angular project, extending the layout of feature 001. Auth state and HTTP plumbing are singletons, so they live in `core` (Principle IV); the page is a feature; the two new input components are generic and live in `ui`. About stays in its feature and reaches `Auth` through `core`.

## Phases

**Phase 0 (research)**: done: [research.md](research.md). No `NEEDS CLARIFICATION` remains; two cross-repository items are tracked there as requests (R-03, R-07).

**Phase 1 (design)**: done: [data-model.md](data-model.md), [contracts/](contracts/), [quickstart.md](quickstart.md), [validation.md](validation.md).

**Next**: `tasks.md` is written. Resolve gate G-1 with the owner (T005) before the tasks that build the four missing states start; the other tasks are unblocked.

## Known limits of this feature's verification

- The forced update (US5) cannot be provoked on the iPhone yet: the API gates only `/sync`, and the web app has no sync client until a later feature. It is covered by interceptor and update tests with fakes; the iPhone check moves to the sync feature, and the validation record says so.
- "Send what was waiting to be sent" after a forced update (FR-029, US5 scenario 3) has nothing to send until a sync client exists; this feature only keeps the work on the device, and the sending moves to the sync feature.
- Unsynced work is exercised through a test field and a seeded `outbox` row (spec A-003) until notes exist.

## Complexity Tracking

No constitution violation to justify.
