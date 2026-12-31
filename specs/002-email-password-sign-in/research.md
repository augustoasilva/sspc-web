# Research: Email and Password Sign-In

**Feature**: [spec.md](spec.md) | **Plan**: [plan.md](plan.md) | **Date**: 2026-11-22

Each entry gives the decision, the reason and what was rejected. "Verified" means checked in this repository, the sibling `sspc-api` repository or Stitch on 2026-11-22; "To verify on the iPhone" means the quickstart or the validation record settles it.

## Sources read

| Source | Read through | Used for |
|--------|--------------|----------|
| Stitch project "Só Saio Pra Comer Design System" (`projects/14078586146997056175`) | Stitch MCP, read only (`list_screens`, `get_screen`, `download_file`) | R-01 |
| `../sspc-api/api/openapi.yaml` | file | R-03, R-04, R-07 |
| `../sspc-api/specs/003-user-auth/contracts/auth-api.md`, `quickstart.md` §6 and §7 | file | R-04, validation items 3 and 4 |
| `../sspc-api/specs/004-offline-visit-notes-sync/contracts/sync-api.md` and `research.md` | file | R-07 (version gate) |
| `src/app/**`, `ngsw-config.json`, `Caddyfile`, `eslint.config.mjs`, `scripts/policy/*` | file | R-05 to R-12 |
| `node_modules/@angular/service-worker/fesm2022/config.mjs` | file | R-10 |

## R-01 Stitch reading: "2.1 Login" and "1.5 Banner e diálogo" (Verified, read only)

Stitch HTML and CSS were read for measurements and copy and **not copied**. Stitch's generated page also contains a fake client-side check ("authorized creators" matched on the email text) and timed status messages; none of that logic is used, and the real behaviour comes from the API.

### Which Stitch screens correspond

| Request | Stitch screen found | Notes |
|---------|---------------------|-------|
| 2.1 Login | "Entrar no SSPC Studio" (light, `…/screens/4418d15e0149453c95ee07b9e91f76f3`) and "Entrar no SSPC Studio (Dark Theme)" (`…/screens/05042cd4556246ffa42a91e398a74d8f`) | mobile, 780 × 1768 |
| 1.5 Banner e diálogo | No banner or dialog section exists on "Componentes do Design System" (light, 7732 px tall) or its dark twin. The dialog pattern exists on "Confirmação de Atualização (Mobile)" and its dark twin (read for feature 001); the banner pattern on "Visitas (Com Atualização)" and its dark twin | **No sign-out confirmation screen exists in Stitch** (gate G-1c) |
| Field states | "Componentes do Design System", section "Campos de Formulário" | empty, filled (check icon), focus ring (old gold 2 px), error (1.5 px error ring, error icon, label and message in `error`) |

### 2.1 Login: layout (light), top to bottom

1. Background: two organic blobs (top right, `primary` at 90 % opacity; bottom left, `secondary` at 40 %), four old-gold ornaments (a four-point star top left, a plus top right, a dashed circle with a cross bottom right, a small star bottom). Four ornaments, under DESIGN.md's limit of five per viewport; DESIGN.md reserves decoration for the login screen and empty states.
2. Content column: `max-width 24rem` (`max-w-sm`), side padding 24, top padding 24, bottom 32, content spread over the viewport height.
3. Origin pill: "TERESINA · PIAUÍ" (uppercase, `label-sm`), `surface-container` background, `on-surface-variant` text, a 6 px success dot.
4. Medallion: 80 px circle `surface-container-low`, a dashed old-gold ring, a 64 px inner circle `surface-container` with a filled "restaurant_menu" glyph in `primary` (dark: "restaurant" in `on-surface`). To be rendered with the Lucide `Utensils` icon already used on About, not a Material Symbols font.
5. Wordmark: "Só Saio Pra Comer", `headline-lg-mobile` (30 px, 800), uppercase, `primary`, max width 280.
6. Subtitle row: hairline, "SSPC Studio" (`title-md`, `earth`), hairline (`outline-variant` light, old gold dark), max width 220.
7. Tagline: "Caderno digital de curadoria gastronômica", `body-sm`, `earth`.
8. Form card: top margin 24, padding 24 light / 20 dark, background `surface-container-low` at 80 % with blur (light) or `#21271F` with a 1 px `#3A4236` border (dark), radius 12 light (`rounded-xl`) and 28 dark. **DESIGN.md wins**: both themes use the 28 px card radius of the DESIGN.md scale (8/14/20/28); the light 12 px is a Stitch inconsistency to correct in Stitch, not in code.
9. Field "E-mail": label `label-md` in `primary`, with a right-aligned tag "Privado" (`label-sm`, `earth`; dark: boxed chip); input 52 px tall, radius 14, padding 16, `surface-container-lowest` background (dark `#171B15` with 1 px border), `body-md`, placeholder "ex.: ilzy@sosaiopracomer.com" in `outline` at 70 %; email keyboard; `autocomplete="username"`.
10. Field "Senha": label "Senha" with a right-aligned hint "Chave ativa" (`tertiary-ink`) that appears only once something is typed; input 52 px, padding 16 left and 48 right, placeholder "••••••••••••", `autocomplete="current-password"`; a 20 px visibility icon button on the right (a 32 px circle target in Stitch).
11. Button: "Entrar no Studio" with a trailing arrow icon, pill, 48 px tall, full width, top margin 8, `primary` fill with `on-primary` text (dark: sage fill `#8CA87C`, text `#1C211A`), pressed `primary-pressed`, `label-lg` with letter spacing; disabled while working at 80 % opacity.
12. Status line (hidden by default): a small `surface-container` strip under the card; messages in Stitch's mock: "Verificando credenciais...", "Acessando o caderno SSPC...", "Bem-vindo de volta ao Studio. Carregando notas...", "Acesso exclusivo para criadores Só Saio Pra Comer." Only the idea is used (see "Copy" below); the strings of the fake check are not.
13. Exclusivity notice: pill with a filled lock icon, "PWA Restrito · Acesso Interno"; below it "Acesso restrito a Ilzy e Augusto." and (secondary) "Notas, bastidores e roteiros de mesa de Teresina."; then three small old-gold marks (dot, line, dot).
14. No tab bar, no app bar and no back control on this screen. The shell must hide its app bar and tab bar on `/entrar` (route data), and the connection chip is not shown (spec Edge case on layout is silent; the offline banner covers the offline state).

### 2.1 Login: dark theme

Same structure. Page `#1C211A`, card `#21271F`, inputs `#171B15`, text `#F4EDE3`, secondary text `#CFC6B6`, old gold `#C9A35A`, focus ring and border `#8CA87C`, blobs `#2E3A29` and `#252B22` at 50 % and 40 %. All these map to the dark tokens already in `DESIGN.md`/`tokens.css`; any value that has no token is a design-source gap to settle in `DESIGN.md`, not a literal in code (Principle V, stylelint).

### States present in Stitch and states missing

| State | In Stitch? | Plan |
|-------|-----------|------|
| Empty, filled, focused field | Yes (board "Campos de Formulário"; login screens) | `SspcTextField` states |
| Field with error (ring `error` 1.5 px, error icon, label in `error`, message `label-sm` in `error`, e.g. "Informe o nome do local") | Yes (board) | `SspcTextField` `invalid` plus `SspcFormError` |
| Password hidden / shown (icon swap) | Yes | reveal control in `SspcTextField` |
| Submit busy (button disabled at 80 %, status line) | Partly (status line in the mock) | `SspcButton` `loading` plus `aria-busy`; no status strip |
| Wrong credentials, no connection, server problem, too many attempts, session ended (banners on the sign-in screen) | Yes, since 2026-12-30 (error states screens) | `SspcBanner` (`error` and `info` tones); gate G-1a resolved, see "Gate screens" |
| About "Sair da conta" row | Yes: the action was already on both About screens; the identity rows were added 2026-12-30 | gate G-1b resolved |
| Sign-out dialog | Yes, since 2026-12-30 | `SspcDialog`; gate G-1c resolved |
| Forced-update banner and its failure state | **No** | `SspcBanner`, gate G-1d settled: existing banner design with this copy (owner's approval, 2026-11-22) |

### Banner and dialog components (existing, from feature 001)

`SspcBanner`: tones `info` and `error`, one optional action, `busy`, `role="status"`, no close control, radius 20, padding 16. `SspcDialog`: `role="alertdialog"`, primary action above secondary, initial focus on the secondary action, Escape and scrim act as secondary, focus returns to the opener, radius 28, padding 20, heading `headline-md`. Both meet the needs of this feature without change; the sign-out dialog's initial focus on "Cancelar" (FR-024) is exactly the existing behaviour.

### Gate screens (task T005, 2026-12-30, Verified)

The agent wrote to Stitch in five calls, each approved by the owner, then read the results (screenshots). Ids are under `projects/14078586146997056175/screens/`. The new screens can be read by id but `list_screens` and the project canvas do not include them.

| Gate | Screen | Light | Dark |
|------|--------|-------|------|
| G-1a | "Entrar no SSPC Studio (Erros)" | `3b68343f27f048158dc5c013b425a038` | `77376ad489ab47a2b47ec2401b064cf0` |
| G-1b | "Sobre - SSPC Studio" (edited copy) | `847b4d9700384c0aa2465c3f233efbe0` | `2e86b79f04584f238399fccdc3b49396` |
| G-1c | "Confirmação de Saída (Mobile)" | `aeb49c27f7b541f6b5d839cec9f6b0e7` | `fad2f9012b094fccafca65dbbbb57ac8` |

The pre-edit About screens (`67004c01a58e4d5395368b7d5169140d`, `506594cad8004e9b979333c240625c64`) still exist and are what the canvas shows.

**G-1a, sign-in states** (a state board, not a page layout; the page layout stays the one of the login screens above):

- Field error: error ring and error-colour label on the input, then an error icon and the message below. Messages "Informe seu e-mail." and "Informe sua senha.".
- Busy: the button at 80 % opacity, a leading spinner, "Entrar no Studio", no trailing arrow.
- Banners: radius 20, padding 16, a leading line icon, no close control and no action. Each goes above the form card. `SspcBanner` takes the icon through its `[icon]` slot.

| Banner | Tone | Icon (Lucide) |
|--------|------|---------------|
| Wrong credentials | `error` | circle with a cross |
| No connection | `info` | wifi off |
| Server unreachable or failing | `error` | warning triangle |
| Too many attempts | `error` | clock |
| Session ended | `info` | circle with an "i" |

**G-1b, About**: the information card starts with "Conta" (user icon) and "E-mail" (mail icon), values right-aligned, same row style and dividers as the other rows. "Sair da conta" (log-out icon) sits below the card, centred: a borderless text button in light, a full-width outlined pill in dark. That light and dark difference was in Stitch before this edit and is to be settled against `DESIGN.md` in T044. The other rows are unchanged and are not part of this feature.

**G-1c, sign-out dialog**: over the dimmed About screen; heading "Sair mesmo assim?", the body below, primary "Sair mesmo assim" above secondary "Cancelar", which shows the old-gold focus ring; no close control. This is the existing `SspcDialog`.

**Copy**: the screens carry the proposed copy below without change, so it is final for the states they show. The messages that are on no screen (malformed email, oversized input, insecure sign-in, draft save, offline and failed sign-out, forced update) keep the proposed copy. "N segundos" is drawn with N = 30.

### Proposed copy for the states with no design (approved for the gate screens on 2026-12-30)

| Where | Text (pt-BR) |
|-------|--------------|
| Field error, empty email | "Informe seu e-mail." |
| Field error, malformed email | "Digite um e-mail válido." |
| Field error, empty password | "Informe sua senha." |
| Field error, oversized input | "O e-mail deve ter até 254 caracteres." / "A senha deve ter até 128 caracteres." |
| Insecure sign-in | "Para entrar, use uma conexão segura." |
| Banner, transition blocked on draft save (`info` tone, not `error`, action "Tentar de novo") | "Não foi possível guardar seu texto. Tente guardar de novo." |
| Banner, wrong credentials (`error`) | "E-mail ou senha incorretos." |
| Banner, no connection (`info`) | "Sem conexão. Para entrar é preciso estar online." |
| Banner, server unreachable or failing (`error`) | "Não foi possível entrar agora. Tente de novo em instantes." |
| Banner, too many attempts (`error`) | "Muitas tentativas. Tente de novo em N segundos." / "…tente de novo mais tarde." when no wait is given |
| Banner, session ended (`info`) | "Sua sessão terminou. Entre de novo; o que você escreveu foi mantido." |
| Button | "Entrar no Studio" (Stitch) |
| Password toggle (pressed state) | "Mostrar senha" |
| About row/button | "Sair da conta" |
| Dialog, unsynced warning | heading "Sair mesmo assim?"; body "Algumas alterações ainda não foram enviadas. Elas ficam guardadas neste aparelho, mas só aparecem de novo quando você entrar nesta conta."; primary "Sair mesmo assim"; secondary "Cancelar" |
| Message, offline sign-out | "Sem conexão. Para sair da conta é preciso estar online." |
| Message, sign-out failed | "Não foi possível confirmar a saída. Tente de novo." |
| Banner, forced update in progress (`info`, busy, no action) | "Atualizando o app…" |
| Banner, forced update not finished (`error`, action "Tentar de novo") | "É preciso atualizar o app. Seu texto está guardado." / "Ainda não há versão mais nova. Tente de novo mais tarde." |

**Production privacy overrides (FR-040, FR-042)**

Use `nome@example.com`, generic restricted-access copy, and local fonts, icons and scripts. The descriptions above document the Stitch reference. Public brand, product description and public location are permitted.

### Differences between Stitch and DESIGN.md (DESIGN.md wins)

Card radius (Stitch 12 light, 28 dark → 28 both); tap target of the reveal button (Stitch 32 px circle → 48 px target with the 20 px glyph); the "Chave ativa" hint and the status strip are decorative or mock behaviour and are not built; the light card's backdrop blur is not built (no blur token). To be noted for correction in Stitch when the owner next edits these screens.

### Implementation notes (tasks Phase 3, 2026-12-30)

- The owner approved the G-1a screens before T030 was built.
- Generic restricted-access copy (FR-040): "Acesso restrito." replaces the line that named the account holders.
- On an insecure origin the sign-in page shows its own notice from the start and the shell hides its notice there, so the screen carries one banner.
- The invalid email field keeps the error icon of the component contract; the G-1a screen draws none.
- `authGuard` does not save `/` as `returnTo`: it is the fallback anyway, and saving it at a relaunch would overwrite the path kept after a server-ended session.
- The development catalogue `/_ds` is a private route like the others, so it needs a signed-in person.
- Quickstart §2.1 to §2.4 passed on 2026-12-30 in headless Chromium (390 × 844, light and dark) against the API built from `../sspc-api`, in a disposable Compose project with its own database volume and a synthetic account, removed afterwards. Not checked there: the iPhone keyboard, password-manager filling and screen-reader announcements.

## R-02 New dependencies (Decision)

| Package | Kind | Why | Alternatives rejected |
|---------|------|-----|-----------------------|
| `dexie` 4 | runtime | Principle I and VIII name Dexie as the client's source of truth; this feature is the first to need a table (`meta`, `outbox`) | `localStorage` (synchronous, 5 MB, no transactions, cannot hold the outbox later); raw IndexedDB (verbose, more code to test) |
| `openapi-typescript` 7 | dev | Principle X requires generated types; it emits a single `.d.ts` | hand-written types (drift); a client generator (adds runtime code the constitution does not allow) |
| `fake-indexeddb` 6 | dev | Principle VII: Dexie is tested only through it | mocking Dexie (tests would stop checking real behaviour) |

No form, state-management, HTTP or utility library is added. The generator declares a TypeScript 5 peer range. A package-scoped npm override uses the project’s TypeScript 6 version, verified by generating the declaration and checking it for drift.

**Bundle cost (measured 2026-12-30, end of tasks Phase 2)**: the initial bundle went from 332.95 kB to 455.87 kB raw (estimated transfer 77.80 kB to 112.77 kB) with Dexie and the HTTP client loaded by the shell. This is over the 400 kB warning budget and under the 600 kB error budget; task T070 decides whether Dexie moves behind a lazy boundary.

**Bundle cost (measured 2026-12-30, end of tasks Phase 3)**: 497.51 kB raw (117.63 kB estimated transfer). Most of the 42 kB growth is Lucide (+33 kB): it is one module, so icons used only by the lazy sign-in page still land in the initial chunk. T070 should weigh this along with Dexie.

## R-03 API types and the `Error` enum mismatch (Verified, cross-repository)

`npm run api:types` runs `openapi-typescript ../sspc-api/api/openapi.yaml -o src/app/core/api/schema.d.ts`; the file is committed and a CI step regenerates it and fails on a diff (Principle IX), but only when the sibling file is available, so the CI step is a task to design with the pipeline (the sibling repository is not checked out in this repository's workflow today); until then `api:types` is a developer script and the review compares the diff.

`openapi.yaml` publishes `Error.error` as an enum of `invalid_request, invalid_credentials, unauthenticated, internal, too_many_requests, update_required`, while `contracts/auth-api.md` and the handlers return `too_many_attempts` (login `429`) and `source_unavailable` (login `503`), and `429` carries `Retry-After`. Generated types would therefore not describe those two bodies. **Decision**: the client decides by HTTP status and `Retry-After`, never by the `error` code of `429` and `503`; the generated types are used as they are (never edited, Principle X); a request to `sspc-api` to add the two codes to the enum is recorded for the owner.

## R-04 Authentication behaviour of the API (Verified)

- Session is an HttpOnly cookie: `__Host-sspc_session` in production (`Secure; SameSite=Strict; Path=/`, no `Domain`), `sspc_session` without `Secure` in local development. The app never reads or stores it.
- `POST /auth/login`: body `{email, password}` (1 to 254 and 1 to 128 characters). `204` sets the cookie; no body, so the person's name and email come from `GET /me` straight after. `400` shape, `401 invalid_credentials` (wrong password or unknown email, identical), `403` cross-site (empty), `415`, `429` with `Retry-After`, `503` with `Retry-After`.
- `POST /auth/logout`: always `204` and clears the cookie, **even when the session was already gone or invalid** (so a `204` does not prove the server revoked a live session; only that nothing remains). `403` cross-site, `415`. Requires `Content-Type: application/json`, so the app sends `{}`.
- `GET /me`: `200 {id, name, email}` (`name` may be `""`), `401 unauthenticated` plus a cookie-clearing `Set-Cookie`, `500 internal` without clearing ("not treated as sign-out", FR-025 of the API).
- Every authentication response carries `Cache-Control: no-store` (FR-030 of the API); the service worker must not keep them (R-10).
- The cross-site guard refuses unsafe requests marked cross-site or same-site by the browser; the app is same-origin with the API, so it passes. A cross-site navigation can arrive without the strict cookie. Treat it as a shell entry under FR-041 and use a fresh same-origin request for identity. See Validation item 4.
- `401` also comes from any protected route (later `/sync`), with the cookie cleared.

**Consequences**: (a) `401` from `POST /auth/login` is a credential failure, not an ended session (D-02); (b) the app can read the person's identity only through `/me`, and caches `{id, name, email}` itself (D-06 of the plan, R-05); (c) logout's `204` is treated as "the server no longer has a session for this device" (R-09); (d) an empty-body `POST` still needs the JSON header (D-09).

## R-05 Start-up, restore and re-check (Decision)

The spec requires that a signed-in person's app opens within one second with no waiting for the server (FR-009, SC-002), and the input asks for `GET /me` on start-up with a cache fallback. Both hold if the restore is **optimistic and the check is background**:

1. A `provideEnvironmentInitializer` starts `Auth.restore()`; it reads `meta.user` from Dexie (one local read) and sets `status` to `authenticated` with the cached person, or to `unauthenticated` when nothing is cached.
2. `authGuard` waits only for that local read. With a cached person it lets the route load at once; with none and a connection it waits for `GET /me` (timeout 5 s) once, in case the cookie is valid but the cache is gone (cleared site data), then decides; with none and no connection it redirects to `/entrar`.
3. In the background, `GET /me` confirms: `200` refreshes the cache (name or email may have changed on the server); `401` calls `Auth.sessionEnded()` (typing pause, flush, clear, redirect: FR-014 to FR-019); network failure, timeout (10 s) or `5xx` leave everything as it is (FR-011, FR-015).
4. The same confirmation runs again when the app returns to the foreground or connectivity returns, with one request in flight, at most one start every 30 seconds, and a trailing check for a deferred trigger. It never runs while offline, and no code path ends a session because it could not reach the server.
5. Sign-in: `POST /auth/login` (client timeout 20 s, an unspecified number in the spec; the API's own request cutoff is 15 s), then `GET /me`; only when `/me` answers `200` is `meta.user` written and the status set to `authenticated`. If the app is closed between the two, nothing is saved and an offline open goes to sign-in. Online, a fresh identity check can rebuild the saved identity. The password never leaves the form control and the request body, and the password clears on every request outcome before the identity fetch.

Rejected: awaiting `/me` before the first route (a stopped server would delay opening, or hang on a captive network); trusting the cookie alone (the app cannot read it and has no identity to show offline); an `APP_INITIALIZER` that blocks bootstrap.

To verify on the iPhone: that the first IndexedDB open after a cold launch stays inside the one-second budget (a known iOS cold-start slowness); quickstart section 4 records the measured launch time.

### Implementation notes (tasks Phase 4, 2026-12-30)

- The owner reviewed the G-1b screens and approved the "Conta" and "E-mail" rows (T037). Both carry the icons of the design; the rows of feature 001 below them have none, and are unchanged. "Sair da conta" is T051.
- The first confirmation starts after the first routed screen is drawn (`RouterOutlet` `activate`, then `afterNextRender`), and only for a restored identity. The listeners for foreground and `online` are attached at the same moment, whoever is signed in.
- With nothing saved, `authGuard` asks `GET /me` at most once per run. An identity rebuilt by a later trigger while the sign-in screen is open does not navigate anywhere; the next navigation goes to "Início".
- Cold launch, desktop production build in headless Chromium 390×844 with the service worker active and the identity in IndexedDB, navigation start to "Início" in the DOM, 5 launches each: API stopped 72 to 112 ms, device offline 72 to 77 ms. All are far inside the 1-second budget, so no breach to note. This says nothing about the first IndexedDB open on iOS, which is still to be timed on the iPhone.
- Quickstart 4.1 to 4.3 passed there: no sign-in screen or error page, the saved name and email on About, no `/api/` entry in Cache Storage, no request while idle, one `GET /me` on return to the foreground.

## R-06 Typing pause and flush (Decision)

FR-016a defines a pause as the first of: three seconds with no keystroke in the field, the field losing focus, or the app going to the background; with nothing being typed, act at once. `TypingPause` (core) listens on the document for `input`, `focusin`, `focusout` and `visibilitychange` (capture phase, passive) and exposes `idle(): Promise<void>`. `UnsavedWork` gains an optional flush callback per registered source (`track(dirty, flush?)`) and `flushAll()`, so that a field that keeps drafts can persist them before the app navigates or reloads. Continuous typing can defer the pause indefinitely. A dirty-only or failing source blocks the transition even after blur. The test asserts the exact text remains and the transition resumes only after durable save succeeds. This applies to sign-out as well. The optional update of feature 001 runs `flushAll()` before reloading and stops only for a failed save routine; a dirty source with no routine keeps the 001 warning. The wording of that dialog ("o texto que você ainda não salvou será perdido") is accepted as it is: for text with a working save routine it errs on the side of caution, and changing it would need a Stitch change.

Rejected: acting immediately and restoring afterwards (the clarified answer is to wait); a fixed timer unrelated to the field (it would cut a sentence in half).

### Implementation notes (tasks Phase 5, 2026-12-30)

- A session end waits for the typing pause and the save, removes the identity, then checks the gate once more before it navigates, so that text typed while the records were written is saved too.
- "Block navigation" also covers the person's own navigation: `keepTextGuard` (`canDeactivate` on every private route) refuses to leave a screen while a session is ending and a field is unsaved. Without it a tab tap would destroy the field and the retry would succeed over lost text.
- The save-blocked message did not fit the one-line banner with an action (001 ui contract), so `SspcBanner` gained `wrap`, off by default. No Stitch screen draws this banner; it is the existing `info` banner with the data-model copy.
- The "session ended" banner is kept in memory and shown once. After the app is closed and reopened within 24 hours the email is still filled, with no banner.
- The fixtures are on `/_ds`, above the component sections. `tools/catalog-fixtures.test.mjs` proves that only the catalogue imports them and only the `SSPC_CATALOG` branch imports the catalogue; the production build holds none of them.
- Quickstart 2.7 and 5.4 passed in headless Chromium against the development server and a throwaway API (sessions revoked with `user revoke-sessions`); 4.5 passed there on the production build with the service worker. Every character of both test fields came back after signing in again. Not checked: the iPhone.

## R-07 Forced update on `426` (Decision, Verified against the API)

- The API gates **only `/sync`** with a version check; sign-in, sign-out, `/me` and health are not gated (sync contract, "Version gate"). It answers `426 {"error":"update_required","minVersion":"X.Y.Z"}` with `no-store` for a lower, missing or **unreadable** `X-App-Version`. Unreadable means anything other than `^[0-9]+\.[0-9]+\.[0-9]+$` (no `v`, no pre-release, no build suffix).
- The app's `APP_VERSION` is `0.0.0+dev` for local builds and `X.Y.Z+rc.N` for release candidates (Principle XII), which the API would call unreadable and answer `426`. **Decision D-04**: the interceptor sends the numeric core (`0.0.0`, `1.2.3`). A local stack at its default `MIN_APP_VERSION` of `0.0.0` admits it.
- Flow on trusted same-origin API `426`: mark `forced` in `AppUpdate`; show the non-dismissable banner at once; await `TypingPause.idle()`; `flushAll()`; `swUpdate.checkForUpdate()` then `activateUpdate()`; reload. The check and activation have a 45 s limit (inside SC-006's 60 s), after which the state is failed and a late result is ignored. Without an enabled service worker there is no way to know that a newer build exists, so nothing reloads by itself: the failure banner shows and a manual retry reloads after the durable save.
- Loop guard (FR-031): before the first attempt for a given running version, write `{version, at}` to `localStorage` key `sspc.update.attempt`. If after the reload the running version equals the stored one and a `426` arrives again, do not retry automatically: show the failure banner "Ainda não há versão mais nova" with "Tentar de novo" (a manual tap clears the guard for one more attempt). The rate limit is per version for 10 minutes. A pending post-reload check also stops automatic attempts if the first gated response still refuses the app, even after a version change.
- Failure (FR-030): `checkForUpdate` or `activateUpdate` rejects, or the device is offline: the banner "É preciso atualizar o app" with "Tentar de novo"; automatic retry on the `online` event subject to FR-031; the app stays readable with local data intact.
- Open dialog or pending sign-out (FR-032): close an unsubmitted dialog without a logout request, and settle a sent logout before reload.
- Rejected: reloading blindly after `activateUpdate()` (it can resolve false when no newer version is downloaded, giving a reload loop); the 001 dialog ("Atualizar agora?") for this case (the spec says the app updates itself, and the old dialog warns that unsaved text will be lost, which is the opposite of what is promised here).

**Known limit**: the spec's Story 5 scenario 4 (forced update on the sign-in screen) cannot happen against this API, and the web app has no `/sync` client yet, so the iPhone cannot provoke a real `426` in this feature. The handler is generic (it reacts to a trusted, non-redirected same-origin API `426`) and covered by interceptor tests; the end-to-end check belongs to the sync feature and is listed as "not run" in the validation record.

### Implementation notes (tasks Phase 7, 2026-12-31)

- The Angular worker's `checkForUpdate()` does not reject when the manifest or the download fails: it answers `false`, as it does when nothing is newer and when the newer build is already downloaded. So `false` is "no newer version" only after its `NO_NEW_VERSION_DETECTED` event, a `VERSION_READY` seen earlier is activated, and any other `false` is a failure.
- A session end held by the forced update must not be waited for by a sign-out confirmation, or the two would wait for each other. The confirmation waits only for the session end's writes.
- `SspcBanner` shows a spinner when `busy` has no action, for "Atualizando o app…", and keeps its action label on one line.
- The first gated answer after a reload that is still `426` stops automatic attempts until the app is next opened; the 10-minute limit still applies then.
- Checked in headless Chromium with the real service worker and a local server handing out successive builds and `426`: restart into the newer build, no loop on a refusal after it, the no-newer and not-finished banners with their retries, and a build already downloaded. Quickstart section 6 and the "Not run in this feature" row of `validation.md` stand: nothing gated was called, and the iPhone was not checked.

## R-08 Unsynced work and the account reference (Decision)

The web app has no outbox and no notes. Spec A-003 defines unsynced work today as typed, unsaved text; the input speaks of an outbox. This feature therefore:

- declares Dexie database `sspc` version 1 with `meta` (`&key`) and `outbox` (`&id, ownerId`), the latter only as the place later features write to; later versions add fields without touching `id` and `ownerId`;
- adds `Outbox.countFor(ownerId)` and never any delete;
- defines `hasUnsynced = (dirty field registered) OR (outbox rows with ownerId = current account) > 0`, asked through `UnsavedWork.hasUnsynced()`, which queries the outbox when called so that a row written a moment earlier is counted (the optional update dialog of feature 001 keeps reading `hasUnsaved`, dirty fields only). A draft that has been saved on the device is kept as an outbox row, so it still counts until the server confirms it;
- uses `outbox.ownerId` as the **account reference** of the spec (FR-020, FR-021, FR-026): an opaque user id the API issues; it is the only identifying value that survives sign-out and holds no name or email. Rows of another account are invisible to the signed-in one (every read filters by owner) and are never changed or deleted.

Rejected: a separate "owner" table (needless); storing the email next to kept work (the clarified answer is an internal reference only).

## R-09 Sign-out (Decision)

Order: (1) offline or no connection reported → message, nothing else (D-08); (2) unsynced work → dialog; "Cancelar", Escape or scrim keep everything; (3) confirmed or nothing unsynced → finish any required durable save, then send `POST /auth/logout` with `{}`; (4) only on `204` clear `meta.user`, `meta.lastEmail`, `meta.returnTo`, set `unauthenticated`, `navigateByUrl('/entrar', {replaceUrl: true})`; on any other outcome the person stays signed in, with the "could not sign out" message and a retry (FR-023). `204` is accepted as "no live session remains" because logout answers `204` in every case (R-04). The `outbox` is untouched. While the dialog is open, a `canDeactivate` guard on the About route turns the back gesture into "Cancelar" (FR-025), because `SspcDialog` handles only Escape and the scrim. Rejected: clearing the cache first and calling the server after (a failed call would leave a signed-in cookie with no saved identity).

### Implementation notes (tasks Phase 6, 2026-12-31)

- The owner approved the G-1c dialog, and chose the borderless `ghost` button for "Sair da conta" in both themes, as `DESIGN.md` has it, over the outlined pill of the dark Stitch screen.
- The sign-out messages are `SspcBanner`s with no action above the button; the button itself repeats. The save-blocked one has the data-model copy.
- `AppUpdate.forcing` exists and About obeys it; T056 sets it.
- The router uses `canceledNavigationResolution: 'computed'`, so that a back gesture refused by the open dialog leaves the history as it was.
- A sign-out tells the other open views over a `BroadcastChannel`; each saves its typed text before it clears. A page restored from the back-forward cache checks the saved identity itself, and is hidden from `pagehide` until then.
- Quickstart 2.5, 2.6 and 5.1 to 5.3 passed in headless Chromium against the development server and a throwaway API, 3.7 on the production build. That browser did not use its back-forward cache, so the restored-page case is proved by `private-view.spec.ts` only. Not checked: the iPhone, its back gesture included.

## R-10 Service worker and the API (Decision, Verified)

- `ngsw-config.json` has no `dataGroups` today and keeps none (an existing test asserts the key is absent; it stays). The Angular worker caches only `GET` and `HEAD`, so the login and logout `POST`s are never stored; the real risk is a broad `dataGroup` for `GET /api/v1/me`.
- `navigationUrls` is added explicitly: the default list `['/**', '!/**/*.*', '!/**/*__*', '!/**/*__*/**']` plus `'!/api/**'`, so a navigation to an API URL reaches the network instead of being answered with `index.html`. (The app image's Caddy also falls back to `index.html` for extension-less paths, so the edge must route `/api` to the API; nothing in this repository changes for that.)
- The offline identity is only the Dexie copy; the response is never stored.
- Test: `tools/ngsw-api-exclusion.test.mjs` (node environment, `npm run test:tools`) with the helper `tools/ngsw-glob.mjs`, which applies ngsw's rules from `config.mjs` (`globToRegex`: segments split on `/`, `**` as a wildcard segment or `.*` at the end, `*` within a segment, `?` single character, `(a|b)` groups, `!` prefix for negative `navigationUrls`). For `/api/v1/auth/login`, `/api/v1/auth/logout`, `/api/v1/me` and `/api/v1/sync` it asserts that no `assetGroups[].resources.files|urls` and no `dataGroups[].urls` pattern matches, and that `navigationUrls` excludes them. A drift guard runs the real `Generator` from `@angular/service-worker/config` over a fake filesystem and asserts that the generated `ngsw.json` has no pattern matching those URLs and that its `navigationUrls` exclude them, so the helper cannot silently disagree with ngsw.

### Implementation notes (tasks Phase 8, 2026-12-31)

- `navigationUrls` and the two asset groups exclude `/api/**`; `tools/ngsw-api-exclusion.test.mjs` also runs the real generator.
- With the server unreachable, the Angular worker answers a passed-through request with its own `504`, so `fetch` resolves instead of rejecting. Nothing comes from a cache. Quickstart 3.4 says so now.

Working notes for validation item 5, desktop: quickstart §3 on the `SSPC_CATALOG=false` app image behind the local stack's HTTPS edge, headless Chromium.

| Step | Result |
|------|--------|
| 3.1 to 3.3 loads, signs in and out, no `/api/` entry in Cache Storage | pass |
| 3.4 identity request with the server stopped fails (`504`) | pass |
| 3.5 `200` with `Cache-Control: no-store` | pass |
| 3.6 the address bar shows the API's answer, not the app | pass |
| 3.7 storage, cookie, Back and an earlier private page after sign-out | pass |
| 3.8 login, logout, identity and protected `401` are `no-store`; no replay | pass |

Not checked: the certificate was the stack's own, accepted by flag and not trusted by the system; renewal of the session cookie was not provoked; the browser did not use its back-forward cache; Safari and the iPhone.

## R-11 Routes, guards and return path (Decision)

`/entrar` (guest only), everything else behind `authGuard`. `authGuard` on an unauthenticated person redirects to `/entrar` and saves the requested internal path as `meta.returnTo`; after sign-in the app navigates there (default `/`), after validating a recognized internal route at capture and use (FR-017). Store only the canonical pathname. After a server-ended session `returnTo` holds the screen the person was on, with its opaque owner id and the same expiry as the prefill. `guestGuard` sends a signed-in person from `/entrar` to `/`. The unmatched route (`**`) stays a redirect to `/`, which the guard then handles. The shell hides the app bar, tab bar and connection chip on `/entrar` through route data.

## R-12 Tests and the policy check (Decision)

Table-driven suites: `Auth` (restore with cache, restore without cache and online or offline, `/me` 200, 401, 500, network error; signIn 204 then `/me`, 401, 429 with and without `Retry-After`, 503, status 0, timeout; signOut each order of R-09; `sessionEnded` single-flight; persistence of `lastEmail` and `returnTo`), `authInterceptor` (header value from each version shape, 401 on login versus other routes, 401 while already ending, 426 with and without typing, loop guard), guards, `TypingPause`, `UnsavedWork` flush, `Outbox`, `AppUpdate` forced path, About's sign-out flow through harnesses, the login page through `SspcTextField`, `SspcButton`, `SspcBanner` harnesses, and the tools test of R-10. `scripts/policy/validation-record.mjs` checks only feature 001's record today; a task extends it to also check this feature's `validation.md` (no IP, host, fingerprint or JSON line; the "Cleanup" section) and applies the supplemental patterns and manual evidence review specified in Quickstart §7 and Validation item 6.

## Open items for the owner

1. Stitch gate G-1: the screens of G-1a, G-1b and G-1c exist since 2026-12-30 (task T005, R-01 "Gate screens"); G-1d is settled without a Stitch write. The owner's review of the screens is still to be confirmed before T030, T037, T044 and T051.
2. Request to `sspc-api`: add `too_many_attempts` and `source_unavailable` to the `Error.error` enum in `api/openapi.yaml` (R-03). The client decides by HTTP status regardless of when the enum is updated.
3. Decide whether CI should regenerate the API types and fail on drift. That check requires the workflow to check out `sspc-api` at `../sspc-api` (R-03).

## Polish (tasks Phase 9, 2026-12-31)

**Bundle (T070)**. Initial 522.36 kB raw, 121.20 kB estimated transfer (`main` 512.67 kB, `styles` 9.69 kB): over the 400 kB warning, under the 600 kB error. The login page is a lazy chunk (`auth-routes`, 59 kB). Largest shares of the initial bundle: `@angular/core` 179 kB, Dexie 131 kB, `@lucide/angular` 111 kB, `@angular/router` 94 kB, the app 66 kB.

- Dexie stays in the initial chunk. Start-up reads the saved identity before any route shows, online or offline (Principle I), so it cannot go behind the lazy `auth` route.
- Lucide is tree-shaken (only the 27 icons in use are kept), but each is its own component of about 4 kB, and those of lazy screens land in the shared chunk. If the 78 kB left before the error limit runs short, the first lever is `LucideDynamicIcon` with `provideLucideIcons` in place of one component per icon.

**Security checklist recheck (T068)**. All 43 items were already `[x]`. The decisions hold in the code and its tests, and the record policy of CHK042 is now implemented (T067). The device checks they point to are in `validation.md`, still to be run. Nothing new is left open.

**Quickstart (T071)**, desktop, headless Chromium, throwaway local stack with synthetic accounts.

| Section | Result | How |
|---------|--------|-----|
| 1 | pass | `api:types` gives no diff; lint, design lint, tokens, tests, tool tests, policy, audit, build |
| 2.1 to 2.7 | pass | development server |
| 2.8 | pass after a fix | browser zoom 200% as a 640x400 viewport, and text doubled by script at 390x844 and 375x667. The dialog was cut off at 375x667 with "Cancelar" out of reach; its panel now scrolls |
| 3 | pass | `SSPC_CATALOG=false` image over HTTPS |
| 4 | pass | same image; start-up 62 to 131 ms |
| 5 | pass | development server |
| 6 | matches | the forced update is proved by the `AppUpdate` and interceptor suites (Phase 7 notes) |

The API's sign-in throttle refused a run that signed in many times in a minute; the throwaway API was restarted between sign-ins. Not checked: the insecure-connection banner at large text (everything ran on `localhost`), Safari and the iPhone.
