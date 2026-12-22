# Validation record: email and password sign-in

**Feature**: [spec.md](spec.md) | **Procedure**: [quickstart.md](quickstart.md) | **Plan**: [plan.md](plan.md)

The developer fills this record on an iPhone **before the authentication task is marked done** (Constitution, Definition of Done). Write results only. Use "pass" or "fail" with a short note. Do not write addresses, host names, device identifiers, certificate fingerprints, client addresses or raw log lines, and **never a password, a cookie, a token or the email of a real person**: not in this file, not in its notes, not in its screenshots (item 6). Feature implementation extends `npm run policy` to check this file as specified in Quickstart §7.

| Field | Value |
|-------|-------|
| iOS version | |
| iPhone model | |
| App version tested | |
| Date | |
| Build flag of the image tested (`SSPC_CATALOG` true or false) | |

## Checks

| # | Item | Result | Note |
|---|------|--------|------|
| 1 | The account is a synthetic one created for this test with the API's `user create` command in the local stack, never a real person's account | | |
| 2 | In the installed app: sign in, close the app, reopen it after at least 24 hours; the session is still usable without signing in again | | |
| 3 | Sign out; a fresh protected identity check on the signed-out browser requires sign-in, with no private frame on Back, browser history restore or relaunch | | |
| 4 | Follow a link to the app from a different origin. With the strict same-site cookie, the navigation alone leaves the session intact. While resolving local state, the shell is neutral. Only the current account can be shown, and a fresh same-origin identity request confirms it | | |
| 5 | Use Safari Web Inspector to run Quickstart §3 on the iPhone. Check Cache Storage, HTTP-cache behavior, app storage immediately after logout, and restored views. Record the SC-004 result | | |
| 6 | Run the Quickstart §7 text policy and manually inspect any screenshots and notes. Record pass only when no password, cookie, token or email appears | | |

## Scenario matrix

One row per acceptance scenario of the spec that can occur against the current API, run on the installed app. Write "pass" or "fail" and a short note; write "not run" with the reason when a scenario cannot be provoked. Story 5 is in "Not run in this feature" below. Rows that need the test fixtures (US3-2, US3-3, US3-4, US3-9, US4-2, US4-4, US4-7 and the SC-003 trial) run on a local-stack image built with `SSPC_CATALOG=true`; all other rows, and check 5 above (SC-004), run on an image built with `SSPC_CATALOG=false`, the default. Write the flag of each run in the Note column.

| Scenario | What is checked | Result | Note |
|----------|-----------------|--------|------|
| US1-1 | A person who is not signed in sees the sign-in screen | | |
| US1-2 | Valid credentials lead to the home screen | | |
| US1-3 | After force-quit and after restarting the phone, the app opens to the home screen | | |
| US1-4 | Empty or malformed fields are explained next to the field and nothing is sent | | |
| US1-5 | Wrong credentials show one banner, keep the email, clear and focus the password | | |
| US1-6 | The busy state blocks a second submission and keeps the fields | | |
| US1-7 | The password is hidden, can be shown and hidden again, and the iPhone's suggestions work | | |
| US1-8 | Too many attempts shows the wait banner | | |
| US1-9 | An unreachable server shows the try-again banner and keeps the email | | |
| US1-10 | A deep link goes to sign-in first and then to the requested screen | | |
| US1-11 | A signed-in person opening the sign-in address is taken home | | |
| US2-1 | Offline, the app opens straight to the home screen | | |
| US2-2 | Offline, About shows the saved name and email | | |
| US2-3 | On Wi-Fi with the server stopped, the result is the same | | |
| US2-4 | When connectivity returns, nothing is asked of the person | | |
| US2-5 | Not signed in and offline, the sign-in screen explains that a connection is needed | | |
| US2-6 | Offline, no screen asks to sign in or shows a server error | | |
| US3-1 | A server-ended session leads to the sign-in screen with the explanation | | |
| US3-2 | Text typed meanwhile is saved and the screen waits for the typing pause | | |
| US3-3 | Signing in again returns to the same screen with the text intact | | |
| US3-4 | A different account does not see, receive or change the first account's work | | |
| US3-5 | Several simultaneous endings show one screen and one banner | | |
| US3-6 | The email is prefilled while the prefill is valid | | |
| US3-7 | A dropped connection, timeout or server error does not sign the person out | | |
| US3-8 | Weeks offline do not end or question the session | | |
| US3-9 | A session ended while offline is handled on the next answer, with all text kept | | |
| US4-1 | With nothing unsynced, "Sair da conta" signs out at once | | |
| US4-2 | With unsynced work the warning shows, "Cancelar" focused | | |
| US4-3 | "Cancelar", back or dismissing changes nothing | | |
| US4-4 | "Sair mesmo assim" signs out and the work remains for its owner | | |
| US4-5 | With the device offline, sign-out refuses with an explanation | | |
| US4-6 | An unconfirmed sign-out (including a stopped server) leaves the person signed in and allows a retry | | |
| US4-7 | After sign-out, reopening shows an empty sign-in screen with no hint of kept work | | |
| US4-8 | After sign-out, the back gesture never shows a private screen | | |
| US6-1 | After sign-in, the cache holds no sign-in or identity answer | | |
| US6-2 | After sign-out, the cache holds no sign-out answer and no trace of the person | | |
| US6-3 | Offline identity comes only from the saved copy | | |
| US6-4 | Another person signing in offline sees their own saved identity only | | |
| US6-5 | With no saved identity offline, the app behaves as signed out | | |

## Trials and measurements

| Item | What is recorded | Result | Note |
|------|------------------|--------|------|
| SC-001 | 10 trials by someone who has never seen the app, sign-in in under 30 seconds on the first attempt; count of successes | | |
| SC-002 | 10 launches (5 online, 5 offline including the server stopped), home screen within 1 second, no sign-in screen | | |
| SC-003 | Session end and sign-out with a save-capable field and with a blocked field: every character compared, including text typed while waiting; retry restores the full text | | |
| SC-007 | 10 sign-outs with unsynced work show the warning; 10 cancellations leave the app unchanged | | |
| SC-008 | Failure messages reviewed in light and dark by both owners, none with technical text | | |
| FR-037 keyboard | With the keyboard open, the focused field and the sign-in button stay visible and reachable | | |
| FR-037 text size | At the largest iOS text size, the sign-in screen, banners and dialog show no clipped text and no lost control | | |
| FR-037 motion | With reduced motion on, the busy indicator does not animate | | |

## Not run in this feature

| Item | Why | Moves to |
|------|-----|----------|
| Forced update after a `426` on the installed app (spec Story 5) | the API gates only the sync route and the app has no sync client yet; covered by tests with fakes (quickstart section 6) | the sync feature's validation record |

## Cleanup

Fill after the run: the synthetic accounts removed, test site data deleted, app removed from the Home Screen, no secret written anywhere.

| Step | Result |
|------|--------|
| Synthetic accounts absent after isolated stack reset (pass or fail only) | |
| Test site data deleted on the iPhone | |
| App removed from the Home Screen (if no longer needed) | |
| Confirmed: no password, cookie, token or real email in this record or its screenshots | |
