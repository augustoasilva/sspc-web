# Data Model: Email and Password Sign-In

**Feature**: [spec.md](spec.md) | **Plan**: [plan.md](plan.md) | **Research**: [research.md](research.md)

Everything here lives on the device. The server's account and session records belong to `sspc-api`; the app sees them only through the generated types in `src/app/core/api/schema.d.ts`.

## Device storage

### Dexie database `sspc`, version 1

| Table | Primary key | Indexes | Owner of the row shape |
|-------|-------------|---------|------------------------|
| `meta` | `key` (string) | none | this feature |
| `outbox` | `id` (string, assigned by the writer) | `ownerId` | `id` and `ownerId`: this feature; everything else: the sync feature, through later Dexie versions |

### `meta` keys

| Key | Value | Written | Removed |
|-----|-------|---------|---------|
| `user` | `{ id: string, name: string, email: string }` (the `Me` schema; `name` may be empty); the row also carries an opaque `write` mark, so that undoing an obsolete sign-in removes only its own write | after a successful sign-in, once `GET /me` answered `200`; refreshed by each later `200` | at sign-out confirmed by the server (`204`); at session end (the saved identity is replaced by `lastEmail` only) |
| `lastEmail` | email and expiry timestamp, the same as that of the `returnTo` written with it | at server-ended session, to prefill re-entry | successful sign-in, sign-out or 24-hour expiry, whichever comes first |
| `returnTo` | validated internal pathname, with an opaque owner id for a server-ended session | at a guarded redirect or at session end, for resuming the requested screen | after the next successful sign-in, at sign-out or when a session-ended path reaches the prefill expiry |

Classification and minimisation: id and owner references are pseudonymous personal data for ownership checks. Name and email are direct identifiers for offline display. The prefill is a direct identifier retained only as a re-entry convenience. The pathname is private navigation metadata used only to resume and carries no query, fragment or personal data in path segments. Authored drafts are private content.

Never stored: the password, the session cookie or any token (the app cannot read the cookie), the full `Me` response object as received, any response body from `login`, `logout` or `me`.

### `outbox`

Placeholder for the sync feature. The application code of this feature reads it and never writes or deletes. The only writer is the development-only catalogue fixture (absent from production builds): it seeds a row for verification and keeps its draft field as the row `fixture-draft:<ownerId>` with a `text` field, deleting that row when the field is emptied. Contract:

| Field | Type | Meaning |
|-------|------|---------|
| `id` | string | unique row id |
| `ownerId` | string | the `id` of the account that wrote the change (the **account reference**, FR-020) |
| *other fields* | defined later | payload, status, timestamps |

Rules: every read filters by `ownerId`; rows of another account are not counted, shown, sent, changed or deleted by anything in this feature (FR-021).

### `localStorage`

| Key | Value | Purpose |
|-----|-------|---------|
| `sspc.update.attempt` | `{ version: string, at: number, awaitingGatedResponse: boolean, stopped?: boolean }` | forced-update loop guard (FR-031); rate limit expires after 10 minutes. Preserve a separate pending post-reload check in this record across version changes until a gated response is processed under FR-031. `stopped` keeps the build that was refused after its reload from retrying by itself |
| `sspc.auth.cleanup` | array of `meta` key names (`user`, `lastEmail`, `returnTo`), or `user:<write mark>` for a failed undo of one identity write | a removal that failed: the record is treated as absent and deleted at the next read, launch or resume; a `user:<write mark>` entry applies only to the row that write left and is dropped once a later write has replaced it; it names no person (FR-026, FR-035) |
| `sspc.storage.requested` | flag (feature 001) | unchanged |

### Cache Storage (service worker)

Holds app files only. After any sequence of sign-in, use, sign-out and sign-in again there is **no** entry whose URL path starts with `/api/` (FR-033, SC-004).

## In-memory state

### `AuthStatus`

`'restoring' | 'authenticated' | 'unauthenticated'`

| Value | Meaning |
|-------|---------|
| `restoring` | the local read of `meta.user` has not finished; lasts a few milliseconds; the shell shows nothing yet (no spinner) |
| `authenticated` | a saved identity exists and no `401` has ended it |
| `unauthenticated` | no saved identity, signed out, or session ended |

### `Auth` signals

| Signal | Type | Notes |
|--------|------|-------|
| `status` | `AuthStatus` | drives the guards and the shell layout |
| `user` | `{ id, name, email } \| null` | the saved identity; `null` unless `authenticated` |
| `confirmed` | boolean | `true` once `GET /me` answered `200` in this run; informational (tests, diagnostics), never shown |
| `prefillEmail` | `string \| null` | the unexpired `lastEmail`; becomes `null` when the one-shot expiry timer fires (FR-019) |
| `ending` | boolean | single-flight guard for `sessionEnded()` (FR-018) |
| `generation` | number | counts local sessions; each request is tagged with it at send time, and a response from an earlier generation is ignored (FR-014) |
| `saveBlocked` | boolean | `true` while a session end or sign-out waits because a dirty source could not be saved; drives the "Não foi possível guardar seu texto…" message, shown in an `info` banner, and the retry (FR-016a). `AppUpdate` has its own `saveBlocked` for the forced and optional updates |
| `sessionEndHeld` | boolean | `true` between `holdSessionEnd()` and `releaseSessionEnd()`; a session end removes nothing and does not navigate while it is set (forced update goes first) |

`Auth` sets the `UnsavedWork` owner whenever `user` is set (sign-in, restore, rebuilt identity) and clears it at session end and sign-out.

Derived on request: `await UnsavedWork.hasUnsynced()` (dirty field OR outbox rows for the current `user.id`, queried at call time, never cached). The existing `UnsavedWork.hasUnsaved()` (dirty fields only) stays and keeps serving the optional update dialog.

### Transitions

```text
                 restore() finds meta.user                restore() finds nothing
   restoring ───────────────────────────────► authenticated      restoring ─────► unauthenticated
                                                    ▲                  │
   unauthenticated ── signIn: login 204 + me 200 ───┘                  │ (online) /me 200 with cookie
   unauthenticated ◄── signOut: logout 204 ──── authenticated         └──► authenticated (cache rebuilt)
   unauthenticated ◄── sessionEnded (current-session protected 401) ─── authenticated
```

Rules:

- `authenticated → authenticated` on `/me` `200` (identity refreshed), `/me` `500`, any network failure, timeout or `5xx`: no change (FR-011, FR-015).
- `authenticated → unauthenticated` by `signOut()` after a `204`, or by `sessionEnded()` after a current-session `401` from a same-origin protected API route.
- `sessionEnded()` runs once at a time (`ending`): wait for a typing pause, `flushAll()`, remove `user`, write expiry-bound `lastEmail` and owner-bound `returnTo`, set `unauthenticated`, navigate to `/entrar`, show the "session ended" banner. A second `401` while `ending` is ignored (FR-018); a `401` while already `unauthenticated` is ignored.
- Sign-in writes `user` only after `/me` `200`; a failure between `login 204` and `/me 200` leaves nothing saved.

## Entities of the spec

| Spec entity | Where it lives |
|-------------|----------------|
| Person (account) | server; `Me` schema on the device |
| Session | server and the HttpOnly cookie; the app holds only `status` |
| Saved identity | `meta.user` |
| Unsynced work | dirty fields registered in `UnsavedWork`, plus the account's `outbox` rows (a draft saved on the device and not confirmed by the server is kept as a row) |
| Account reference | `outbox.ownerId` (the user id); the only identifying value that survives sign-out, and only while the owner's rows remain (FR-026) |
| Update requirement | transient: the `426` response; `sspc.update.attempt` for the guard |

## Validation rules (login form)

| Field | Rule | Message (pt-BR, see research R-01) |
|-------|------|-----------------------------------|
| `email` | trimmed; required; shape `x@y` with no spaces; at most 254 characters | "Informe seu e-mail." / "Digite um e-mail válido." / "O e-mail deve ter até 254 caracteres." |
| `password` | required; at most 128 characters; **not trimmed**, not logged, not persisted | "Informe sua senha." / "A senha deve ter até 128 caracteres." |

Server-side rules (policy length, case-insensitive email compare) are the API's; the app does not duplicate them and never tells the person which of the two was wrong (FR-004).
