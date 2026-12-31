# Contract: Authentication Client Behaviour

**Feature**: [spec.md](../spec.md) | **Plan**: [plan.md](../plan.md) | **Data model**: [data-model.md](../data-model.md)

What the app does with each answer of the API, how the interceptor and the guards behave, and what runs at start-up. The API side is `../sspc-api/specs/003-user-auth/contracts/auth-api.md`; types come from the generated `schema.d.ts` (`login`, `logout`, `getMe`, `Me`, `LoginRequest`, `Error`, `UpdateRequired`).

## Requests the app makes

| Request | Body | Notes |
|---------|------|-------|
| `POST /api/v1/auth/login` | `{ email, password }` (email trimmed) | client timeout 20 s; always `Content-Type: application/json` |
| `GET /api/v1/me` | none | timeout 10 s (5 s when the guard is waiting for it) |
| `POST /api/v1/auth/logout` | `{}` | JSON header required even though empty (`415` otherwise); timeout 15 s |

All requests are same-origin, carry the cookie automatically (`withCredentials` is not needed for same-origin), and carry `X-App-Version`. Do not submit login outside a secure context. Reject cross-origin and redirected API responses as auth or update signals.

## Answer to behaviour

Decisions are by HTTP status (research R-03); Use the status and validated wait header only. Never log raw error objects, headers or bodies. Clear the password on every completed, failed, cancelled or timed-out login request before handling its result.

### `POST /auth/login`

| Answer | App behaviour | Spec |
|--------|---------------|------|
| `204` | call `GET /me`; on `200` save `meta.user`, clear `lastEmail`, set `authenticated`, navigate to `returnTo` or `/` | FR-006, FR-010 |
| `204` then `/me` not `200` | leave no saved identity; show "cannot sign in now" banner; stay on the sign-in screen | spec edge case |
| `400` | treated as a form problem the client should have caught: generic "cannot sign in now" banner | FR-005 |
| `401` | **not** an ended session. Banner "E-mail ou senha incorretos."; keep the email, clear the password, focus the password field | FR-004 |
| `403`, `415`, `5xx`, status 0 with the device reporting a connection, timeout | banner "Não foi possível entrar agora. Tente de novo em instantes."; the form keeps the email and clears the password | FR-005 |
| `429` | banner "Muitas tentativas…"; honour a valid positive `Retry-After` in seconds without a client cap; disable submit for the full wait; without a valid header, the "mais tarde" text and no countdown | FR-005 |
| `503` | generic server-failure copy without throttle details | FR-005 |
| no connection (device reports offline) | **no request sent**; banner "Sem conexão. Para entrar é preciso estar online." | FR-012 |

### `GET /me`

| Answer | App behaviour |
|--------|---------------|
| `200` | validate the shape; refresh `meta.user` if different; `confirmed = true` |
| `401` | handled once by the interceptor (`Auth.sessionEnded()`); `confirm()` does not call it again |
| `500`, other `5xx`, status 0, timeout, offline | change nothing |

### `POST /auth/logout`

| Answer | App behaviour |
|--------|---------------|
| `204` | clear `user`, `lastEmail`, `returnTo` and private view state; `unauthenticated`; navigate to `/entrar` with `replaceUrl`; the outbox is untouched |
| `403`, `415`, anything else, status 0 or timeout | retain local state; message "Não foi possível confirmar a saída. Tente de novo."; the action can be repeated |
| device offline | no request; message "Sem conexão. Para sair da conta é preciso estar online." (shown **before** the unsynced warning) |

### Any other request (later features)

| Answer | App behaviour |
|--------|---------------|
| `401` | `Auth.sessionEnded()` (once; FR-018) |
| `426` | `AppUpdate.forceUpdate()` (research R-07), only for non-redirected same-origin API responses |
| others | not this feature's concern |

## Functional interceptor `authInterceptor`

Order of work for every request that goes to `/api/`:

1. Clone with `X-App-Version` = the numeric core of the build version (`APP_VERSION` matched against `^(\d+)\.(\d+)\.(\d+)`; for `0.0.0+dev` it sends `0.0.0`; for `1.2.3+rc.1` it sends `1.2.3`; if nothing matches it sends `0.0.0`).
2. Pass on.
3. On an `HttpErrorResponse`:
   - `401` on a known same-origin protected route for the current local session: `Auth.sessionEnded()`; rethrow the error unchanged for the caller.
   - `status 426` on a non-redirected same-origin API response: `AppUpdate.forceUpdate()`; rethrow.
   - anything else: rethrow untouched.

Rules: it never logs or reads request or response bodies; it never retries; it never touches requests outside `/api/`.

## Functional guards

| Guard | On | Behaviour |
|-------|----|-----------|
| `authGuard` | every route except `/entrar` | `restoring`: wait for the local read only. `authenticated`: allow. `unauthenticated`: if online and nothing was ever cached, wait once for `Auth.identityCheck(5000)` (a `GET /me`, 5 s) and allow on `200`; otherwise save the requested internal path as `returnTo` and redirect to `/entrar` |
| `guestGuard` | `/entrar` | `authenticated`: redirect to `/`; otherwise allow |

A full navigation first shows a neutral shell while resolving local state. Ignore a cross-site navigation’s cookie or status as a session signal. Guard history and restored views before any private frame can appear. Both guards read signals and the Dexie copy only; neither makes a request except the single `/me` wait of `authGuard`.

## Start-up sequence

| Step | What | Waits for the server? |
|------|------|-----------------------|
| 1 | environment initializer starts `Auth.restore()` | no |
| 2 | `restore()` reads `meta.user` (Dexie), sets `authenticated` or `unauthenticated` | no |
| 3 | the router resolves; the guard decides (table above) | no, except the one case above |
| 4 | when `authenticated`, `Auth.confirm()` calls `GET /me` in the background | the screen is already shown |
| 5 | `confirm()` repeats on foreground and on `online`, coalesced to one in flight and at most one start per 30 s, with a trailing check when needed | no |

## Session end sequence (`Auth.sessionEnded()`)

1. If `ending` or status is not `authenticated`: return.
2. Set `ending`.
3. `await TypingPause.idle()` (FR-016a).
4. `await UnsavedWork.flushAll()`. If any dirty source cannot save, preserve the text and block navigation even after blur. Allow retry.
5. After successful durable save, remove `meta.user`. Write `meta.lastEmail` with a 24-hour expiry and `meta.returnTo` with the validated path and opaque owner id. Resume that path only for the matching account.
6. Set `unauthenticated`; navigate to `/entrar` with `replaceUrl`.
7. The sign-in page shows the "session ended" banner and prefills `lastEmail`.
8. Clear `ending` when the navigation finishes.

Changes of person and of screen:

- A `200` from `/me` naming another account than the one shown waits for a typing pause and a durable save under the outgoing account before the saved identity or any draft changes.
- A background `200` that signs a guest in while `/entrar` shows goes to the validated `returnTo` or `/`, unless a sign-in was submitted meanwhile.
- Leaving a private screen saves dirty sources first. It is refused while any text cannot be saved (a failed save or no save routine) and while the session is ending; the shell then offers a retry. The accepted warning applies only to the reload of an optional update, which saves again after activation and before reloading.
- After the logout `204`, the saved identity is removed first; text typed meanwhile is then saved under its writer, with a retry that sends no second logout, before sign-in shows.
- An account change that waited for a save reads the saved copy again. A sign-out or newer account from another view wins over the answer that started it.
- A sign-out in another view also discards any identity answer asked for before it: nothing of it is saved, shown or navigated to, and a sign-in waiting on it fails so that it can be tried again.
- Sign-in opened with nothing saved asks `/me` once when online, without delaying the screen.
- A view told of a sign-out elsewhere is hidden at once, and stays so until its route has been revalidated, on the same terms as a restored page.
- A restored page stays hidden until the saved identity has been read and no transition is pending; a failed read is retried, also after a message from another view. A blocked save leaves the page hidden except the banner that offers the retry.
- Sign-in, sign-out and identity requests refuse redirects; sign-in needs `204` and identity `200`.

Before submitting sign-out, flush each dirty source under FR-016a. If blocked, keep the text and allow retry. On sign-out, propagate the cleared local auth state to other open app views. Hide private content before freezing a page and recheck auth state on restoration.

## Forced update sequence (`AppUpdate.forceUpdate()`)

1. If already forcing: return. Set state `forcing` (non-dismissable banner "Atualizando o app…") and call `Auth.holdSessionEnd()`; call `Auth.releaseSessionEnd()` only if the update ends in `failed` or `failed-no-newer`, so that a `401` waits for the update.
2. If an attempt for this running version is recorded and recent: stop. The state is `failed` if that attempt could not download (one retry stays scheduled for the end of the 10 minutes), otherwise `failed-no-newer` (banner "Ainda não há versão mais nova…", action "Tentar de novo").
3. Close any unsubmitted dialog. Settle any logout already sent through `Auth.settleSignOut()` and apply local cleanup for its 204 before reload. Wait for the typing pause and a successful durable flush; a missing or failed flush blocks the transition and surfaces the retry message in R-01.
4. Record the attempt before fetching an update, and record the pending gate check before reloading.
5. With an enabled service worker: `checkForUpdate()` then `activateUpdate()`; reload. Reload only after a newer same-origin build is available. The check and activation have a 45 s limit, then state `failed`. Without an enabled service worker: state `failed`, no automatic reload; a manual retry reloads after the durable save.
6. On rejection or offline: state `failed` (banner "É preciso atualizar o app…", action "Tentar de novo"); retry on the `online` event subject to FR-031; a reconnection inside the 10 minutes schedules one retry for their end. The first gated response after reload resolves the pending check. If it is still `426`, stop automatic attempts and offer manual retry; the stop is recorded with the build, so reopening it or reconnecting does not resume them.

## What must never happen

- Any credential in storage, logs, error messages, analytics, URL, history state or markup attributes. Console and reporting may include only coarse outcome categories (FR-044).
- A `401` from `login` ending a session.
- Automatic session end without a current-session protected `401`.
- Sign-out clearing the outbox, or clearing the saved identity before the server answered `204`.
- Any `/api/` response written to Cache Storage.
