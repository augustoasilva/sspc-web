# Validation record: email and password sign-in

**Feature**: [spec.md](spec.md) | **Procedure**: [quickstart.md](quickstart.md) | **Plan**: [plan.md](plan.md)

The developer fills this record on an iPhone **before the authentication task is marked done** (Constitution, Definition of Done). Write results only. Use "pass" or "fail" with a short note. Do not write addresses, host names, device identifiers, certificate fingerprints, client addresses or raw log lines, and **never a password, a cookie, a token or the email of a real person**: not in this file, not in its notes, not in its screenshots (item 6). Feature implementation extends `npm run policy` to check this file as specified in Quickstart §7.

| Field | Value |
|-------|-------|
| iOS version | 27.2.1 |
| iPhone model | iPhone 15 Pro Max |
| App version tested | `0.0.0+dev` |
| Date | 2026-12-31 |
| Build flag of the image tested (`SSPC_CATALOG` true or false) | false, and true for the rows that say so |

## Checks

| # | Item | Result | Note |
|---|------|--------|------|
| 1 | The account is a synthetic one created for this test with the API's `user create` command in the local stack, never a real person's account | pass | two accounts created with `user create` for this test; their emails are on a public mail domain, not a reserved example one |
| 2 | In the installed app: sign in, close the app, reopen it after at least 24 hours; the session is still usable without signing in again | not run | closed without the 24-hour wait; see "Gaps accepted by the owner" |
| 3 | Sign out; a fresh protected identity check on the signed-out browser requires sign-in, with no private frame on Back, browser history restore or relaunch | pass | owner reported; flag false |
| 4 | Follow a link to the app from a different origin. With the strict same-site cookie, the navigation alone leaves the session intact. While resolving local state, the shell is neutral. Only the current account can be shown, and a fresh same-origin identity request confirms it | pass | owner reported; flag false |
| 5 | Use Safari Web Inspector to run Quickstart §3 on the iPhone. Check Cache Storage, HTTP-cache behavior, app storage immediately after logout, and restored views. Record the SC-004 result | not run | no cache or storage inspection with Safari Web Inspector on the iPhone (needs a Mac); see "Gaps accepted by the owner" |
| 6 | Run the Quickstart §7 text policy and manually inspect any screenshots and notes. Record pass only when no password, cookie, token or email appears | pass | `npm run policy` passes; this record holds no screenshot |

## Scenario matrix

One row per acceptance scenario of the spec that can occur against the current API, run on the installed app. Write "pass" or "fail" and a short note; write "not run" with the reason when a scenario cannot be provoked. Story 5 is in "Not run in this feature" below. Rows that need the test fixtures (US3-2, US3-3, US3-4, US3-9, US4-2, US4-4, US4-7 and the SC-003 trial) run on a local-stack image built with `SSPC_CATALOG=true`; all other rows, and check 5 above (SC-004), run on an image built with `SSPC_CATALOG=false`, the default. Write the flag of each run in the Note column.

| Scenario | What is checked | Result | Note |
|----------|-----------------|--------|------|
| US1-1 | A person who is not signed in sees the sign-in screen | pass | owner reported; flag false |
| US1-2 | Valid credentials lead to the home screen | pass | owner reported; flag false |
| US1-3 | After force-quit and after restarting the phone, the app opens to the home screen | pass | owner reported; flag false |
| US1-4 | Empty or malformed fields are explained next to the field and nothing is sent | pass | owner reported; flag false |
| US1-5 | Wrong credentials show one banner, keep the email, clear and focus the password | pass | owner reported; flag false |
| US1-6 | The busy state blocks a second submission and keeps the fields | pass | owner reported; flag false |
| US1-7 | The password is hidden, can be shown and hidden again, and the iPhone's suggestions work | pass | owner reported; flag false |
| US1-8 | Too many attempts shows the wait banner | pass | owner reported; flag false |
| US1-9 | An unreachable server shows the try-again banner and keeps the email | pass | owner reported; flag false |
| US1-10 | A deep link goes to sign-in first and then to the requested screen | pass | owner reported; flag false; in a Safari tab, the installed app has no address bar |
| US1-11 | A signed-in person opening the sign-in address is taken home | pass | owner reported; flag false; in a Safari tab, the installed app has no address bar |
| US2-1 | Offline, the app opens straight to the home screen | pass | owner reported; flag false |
| US2-2 | Offline, About shows the saved name and email | pass | owner reported; flag false |
| US2-3 | On Wi-Fi with the server stopped, the result is the same | pass | owner reported; flag false |
| US2-4 | When connectivity returns, nothing is asked of the person | pass | owner reported; flag false |
| US2-5 | Not signed in and offline, the sign-in screen explains that a connection is needed | pass | owner reported; flag false |
| US2-6 | Offline, no screen asks to sign in or shows a server error | pass | owner reported; flag false |
| US3-1 | A server-ended session leads to the sign-in screen with the explanation | pass | owner reported; flag false |
| US3-2 | Text typed meanwhile is saved and the screen waits for the typing pause | pass | owner reported; flag true (test image with a catalogue link on the home screen) |
| US3-3 | Signing in again returns to the same screen with the text intact | pass | owner reported; flag true (test image with a catalogue link on the home screen) |
| US3-4 | A different account does not see, receive or change the first account's work | pass | owner reported; flag true (test image with a catalogue link on the home screen) |
| US3-5 | Several simultaneous endings show one screen and one banner | not run | simultaneous endings cannot be provoked by hand; covered by tests |
| US3-6 | The email is prefilled while the prefill is valid | pass | owner reported; flag false |
| US3-7 | A dropped connection, timeout or server error does not sign the person out | pass | owner reported; flag false |
| US3-8 | Weeks offline do not end or question the session | not run | weeks offline cannot be reproduced in one run |
| US3-9 | A session ended while offline is handled on the next answer, with all text kept | pass | owner reported; flag true (test image with a catalogue link on the home screen) |
| US4-1 | With nothing unsynced, "Sair da conta" signs out at once | pass | owner reported; flag false |
| US4-2 | With unsynced work the warning shows, "Cancelar" focused | pass | owner reported; flag true (test image with a catalogue link on the home screen) |
| US4-3 | "Cancelar", back or dismissing changes nothing | pass | owner reported; flag false |
| US4-4 | "Sair mesmo assim" signs out and the work remains for its owner | pass | owner reported; flag true (test image with a catalogue link on the home screen) |
| US4-5 | With the device offline, sign-out refuses with an explanation | pass | owner reported; flag false |
| US4-6 | An unconfirmed sign-out (including a stopped server) leaves the person signed in and allows a retry | pass | owner reported; flag false |
| US4-7 | After sign-out, reopening shows an empty sign-in screen with no hint of kept work | pass | owner reported; flag true (test image with a catalogue link on the home screen) |
| US4-8 | After sign-out, the back gesture never shows a private screen | pass | owner reported; flag false |
| US6-1 | After sign-in, the cache holds no sign-in or identity answer | not run | not inspected on the iPhone (needs Safari Web Inspector on a Mac) |
| US6-2 | After sign-out, the cache holds no sign-out answer and no trace of the person | not run | not inspected on the iPhone (needs Safari Web Inspector on a Mac) |
| US6-3 | Offline identity comes only from the saved copy | pass | owner reported; flag false; checked by behaviour |
| US6-4 | Another person signing in offline sees their own saved identity only | pass | owner reported; flag true (test image with a catalogue link on the home screen) |
| US6-5 | With no saved identity offline, the app behaves as signed out | pass | owner reported; flag false; checked by behaviour |

## Trials and measurements

| Item | What is recorded | Result | Note |
|------|------------------|--------|------|
| SC-001 | 10 trials by someone who has never seen the app, sign-in in under 30 seconds on the first attempt; count of successes | not run | the 10 trials by someone new to the app were not held |
| SC-002 | 10 launches (5 online, 5 offline including the server stopped), home screen within 1 second, no sign-in screen | pass | owner reported; flag false |
| SC-003 | Session end and sign-out with a save-capable field and with a blocked field: every character compared, including text typed while waiting; retry restores the full text | pass | owner reported; flag true (test image with a catalogue link on the home screen) |
| SC-007 | 10 sign-outs with unsynced work show the warning; 10 cancellations leave the app unchanged | not run | fewer than 10 sign-outs with unsynced work were made |
| SC-008 | Failure messages reviewed in light and dark by both owners, none with technical text | not run | the review by both owners was not held |
| FR-037 keyboard | With the keyboard open, the focused field and the sign-in button stay visible and reachable | pass | owner reported; flag false |
| FR-037 text size | At the largest iOS text size, the sign-in screen, banners and dialog show no clipped text and no lost control | pass | owner reported; flag false |
| FR-037 motion | With reduced motion on, the busy indicator does not animate | pass | owner reported; flag false |

## Not run in this feature

| Item | Why | Moves to |
|------|-----|----------|
| Forced update after a `426` on the installed app (spec Story 5) | the API gates only the sync route and the app has no sync client yet; covered by tests with fakes (quickstart section 6) | the sync feature's validation record |

## Gaps accepted by the owner

The task was closed with these rows not run. None of them counts as a pass.

| Rows | What is therefore not verified on the iPhone | Accepted by and date |
|------|----------------------------------------------|----------------------|
| Check 2 | that the session is still usable after at least 24 hours | owner, 2026-12-31 |
| Check 5, US6-1, US6-2 (SC-004) | what Cache Storage, the HTTP cache and app storage hold on the device; the desktop run of quickstart §3 passed | owner, 2026-12-31 |
| SC-001 | how long a first sign-in takes someone new to the app | owner, 2026-12-31 |
| SC-007 | the warning and the cancellation over 10 repetitions each; US4-2 and US4-3 passed | owner, 2026-12-31 |
| SC-008 | the failure messages as judged by both owners | owner, 2026-12-31 |

## Follow-up

Open items, tracked so that none is read as a pass. Fill the result and date when one is run, then run `npm run policy`.

The rows above were recorded on the build as it was before the convergence changes (tasks T074 to T087 and T089 to T107), which touch navigation with unsaved text, account changes, restored pages, sign-in, sign-out and the forced update. Those changes are verified by automated tests only.

| Item | Why it is open | Status |
|------|----------------|--------|
| Check 2: reopen after at least 24 hours | the wait was not held | not run |
| Check 5, US6-1, US6-2 (SC-004): Cache Storage, HTTP cache and app storage on the device | needs Safari Web Inspector on a Mac | not run |
| SC-001: 10 first sign-ins by someone new to the app | no such person yet | not run |
| SC-007: 10 warnings and 10 cancellations | fewer than 10 were made | not run |
| SC-008: failure messages reviewed by both owners | the review was not held | not run |
| US3-5: simultaneous endings | cannot be provoked by hand; covered by tests | not run |
| US3-8: weeks offline | cannot be reproduced in one run | not run |
| Recheck on the iPhone of the rows affected by T074 to T087 and T089 to T107 | changed after the run | not run |
| Device cleanup: test site data, Home Screen app, certificate trust | left to the owner | not run |

## Cleanup

Fill after the run: the synthetic accounts removed, test site data deleted, app removed from the Home Screen, no secret written anywhere.

| Step | Result |
|------|--------|
| Synthetic accounts absent after isolated stack reset (pass or fail only) | pass |
| Test site data deleted on the iPhone | not run: left to the owner |
| App removed from the Home Screen (if no longer needed) | not run: left to the owner |
| Confirmed: no password, cookie, token or real email in this record or its screenshots | pass for this record (`npm run policy`); it holds no screenshot |
