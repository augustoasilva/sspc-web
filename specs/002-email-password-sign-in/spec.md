# Feature Specification: Email and Password Sign-In

**Feature Branch**: `feature/002-email-password-sign-in`

**Created**: 2026-11-22

**Status**: Draft

**Input**: User description: "Following the Stitch screens "2.1 Login" and "1.5 Banner e diálogo", people sign in with email and password and stay signed in. If the device is offline, someone who signed in before goes straight to their notes. If the server says the session is no longer valid, the person is sent to sign in again without losing anything they wrote. Signing out needs connectivity and warns first if there are unsynced changes. If the server says the app is too old, the app updates itself. Sign-in, sign-out and identity responses are never kept in the app's offline cache; offline, the app only knows the name and email it saved itself."

## Context

SSPC Studio is a private app for two people, used mainly as an installed app on iPhones and secondarily in desktop browsers. The shell delivered by feature 001 (installable, offline, themed, safe to update) has no notion of who is using it. This feature adds that notion: a person signs in once with email and password, stays signed in, and from then on the app opens straight to their content, with or without connectivity.

The product rule that shapes everything here is that **what a person wrote must never be lost**. Signing in again, being signed out by the server, signing out on purpose and being forced to update are all moments where an app can destroy someone's writing; this feature defines how each of them keeps it safe.

"Their notes" is the first screen a signed-in person sees. Notes do not exist yet, so until a later feature adds them that screen is the placeholder home screen "Início" from feature 001. Likewise, "unsynced changes" means any work the person has produced on the device that the server has not yet confirmed; in this feature the only such work that exists is text typed into a field, whether or not it has been saved on the device yet, and later features extend the same rule to notes and visits without changing it (A-003).

The server side (sign-in, sign-out, "who am I", "session no longer valid" and "app too old" answers) belongs to the companion API repository and is a dependency of this feature (A-006).

## Design Reference (Stitch)

Source of truth for the visuals is the Stitch project and, where they disagree, `DESIGN.md` (which wins; Constitution Principle VI). Every screen below has a light and a dark design.

| Screen cited in the request | What it defines for this feature | Light / dark designs |
|-----------------------------|----------------------------------|----------------------|
| 2.1 Login | The sign-in screen: brand, email field, password field, "Entrar no Studio" button and its states, error presentation | Read in planning and recorded in Research R-01; four missing states are under the plan's design gates |
| 1.5 Banner e diálogo | The banner (sign-in failures, session expired, update in progress) and the dialog (warning before signing out with unsynced changes) | The components already built from this design in feature 001 (banner and dialog); the plan re-checks them against Stitch |

Stitch could not be read while this specification was first written, so the screen names and copy here were indicative. Planning has since read both screens, light and dark, and recorded layout, states, spacing and copy in Research R-01 (Constitution Principle VI); where R-01 differs from this text, R-01 wins, for example the button label "Entrar no Studio". Four states had no Stitch screen at planning time (sign-in errors, About with "Sair da conta", the sign-out confirmation and the forced-update banner). The first three were created or completed on 2026-12-30 with the copy unchanged (Research R-01, "Gate screens"); the owner reviews them before the tasks that build them start (plan, Design gates). For the sign-in error states the owner has chosen that the agent creates the screen, with per-call approval (Clarifications, gate G-1a), and the same for the About screen (gate G-1b) and the sign-out confirmation (gate G-1c). The forced-update banner reuses the existing banner design with new copy, by the owner's approval (gate G-1d). The privacy requirements below take precedence over mock copy and external assets.

## Clarifications

### Session 2026-11-22

- Q: When the server says the app is too old or the session has ended while the person is typing, should the app interrupt at once or wait for a natural pause? → A: Wait for a pause. The app acts when there has been no keystroke for 3 seconds, or the field loses focus, or the app goes to the background, whichever comes first; the text is saved to the device first, and it keeps being saved as the person types while waiting.

- Q: After sign-out, with unsynced work kept, what should remain on the device to identify the account that owns that work? → A: Only an internal account reference that is never shown anywhere. The name and email are removed; nothing is prefilled or displayed, and the kept work is matched to its owner when they sign in again.

- Q: If a signed-in person stays offline for a very long time, should the app eventually require signing in again, or keep opening offline while the server has not ended the session? → A: No limit. The app keeps opening to the person's notes offline for as long as the server has not ended the session; only the server decides.

- Q: How should the missing Stitch design for the sign-in error states (wrong credentials, no connection, server problem, too many attempts, session ended; light and dark) be produced? → A: The agent generates the screen "Entrar no SSPC Studio (Erros)" in Stitch, light and dark, from the proposed copy in Research R-01. The owner approves every generate or edit call and reviews the result before the tasks that build these states start (gate G-1a).

- Q: How should the missing Stitch design for the About screen with the "Sair da conta" action and the saved name and email rows be produced? → A: The agent edits the existing screen "Sobre - SSPC Studio" in Stitch, light and dark, adding the "Conta" and "E-mail" rows and the "Sair da conta" action. The owner approves every edit call and reviews the result before the tasks that build About start (gate G-1b).

- Q: How should the missing Stitch design for the sign-out confirmation dialog be produced? → A: The agent creates the screen "Confirmação de Saída (Mobile)" in Stitch, light and dark, modelled on "Confirmação de Atualização" with the copy of Research R-01. The owner approves every generate or edit call and reviews the result before the sign-out action is built (gate G-1c).

- Q: How should the design for the forced-update banner and its failure states be settled? → A: No new Stitch screen. The owner approves reusing the banner of "Visitas (Com Atualização)" (the "Nova versão disponível" pattern) with the forced-update copy of Research R-01; that approval satisfies gate G-1d.

- Q: Do you confirm the security and privacy checklist as reviewed and closed, accepting its stated trade-offs? → A: Confirmed. `checklists/security.md` is closed with these trade-offs accepted: no local session timeout (A-004), device storage without extra encryption or remote wipe (A-005), no time limit on the typing-pause wait (FR-016a), and no formal LGPD assessment in this feature.

### Session 2026-12-22

- Q: How should the message shown when text cannot be saved (session end, sign-out, forced update) be presented? → A: In the existing banner, with no new Stitch screen, in its `info` colour so that it does not look like an error.

Defaults chosen at specification time, recorded as assumptions so that they can be challenged:

- What "stay signed in" means in time → the server decides when a session ends; the app adds no timeout of its own (A-004).
- What happens to unsynced work when a different person signs in on the same device → it is kept, hidden from the other person and given back to its owner (A-005, FR-021).
- What happens to unsynced work when the person signs out anyway → it stays on the device (FR-027), as Constitution Principle I forbids discarding it before the server confirms it.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Sign in with email and password and stay signed in (Priority: P1)

A person who is not signed in opens the app and sees the sign-in screen. They type their email and password and tap "Entrar no Studio". They arrive at their notes. From then on, closing the app, switching to another app, restarting the iPhone or coming back the next week brings them straight to their notes, with no sign-in screen, until they sign out or the server ends the session.

**Why this priority**: Without sign-in the product has no owner for any data. Every later feature (visits, notes, synchronization) needs to know who is writing.

**Independent Test**: On an iPhone with the installed app and the local stack, sign in with a valid account, force-quit the app, reopen it, and check that it opens to the home screen without asking again. Then try a wrong password, an empty form and a malformed email.

**Acceptance Scenarios**:

1. **Given** a person who is not signed in, **When** the app opens, **Then** it shows the sign-in screen with an email field, a password field and an "Entrar no Studio" button, and private screens are gated according to FR-039.
2. **Given** the sign-in screen, **When** the person enters a valid email and password and taps "Entrar no Studio", **Then** the app shows its home screen and the person is signed in.
3. **Given** the person is signed in, **When** they force-quit the app and open it again (including after restarting the phone), **Then** it opens straight to the home screen with no sign-in screen.
4. **Given** the sign-in screen, **When** the person submits with an empty email, a malformed email or an empty password, **Then** the screen says what is wrong next to the field, in Portuguese, and nothing is sent to the server.
5. **Given** the sign-in screen, **When** the person submits an email or password the server rejects, **Then** a banner says that email or password is wrong, without saying which one; the email stays filled in, the password field is cleared and gets the focus.
6. **Given** the person has tapped "Entrar no Studio", **When** the server has not answered yet, **Then** the button shows it is working and cannot be tapped again, and the fields keep what was typed.
7. **Given** the sign-in screen, **When** the person uses the password field, **Then** the password is hidden by default, they can choose to show it and hide it again, and the iPhone's saved-password suggestions work with both fields.
8. **Given** the server answers that there were too many attempts, **When** the person looks at the screen, **Then** a banner says to wait and try again later, with the wait time when the server gives one.
9. **Given** the server cannot be reached or fails while the device reports a connection, **When** the person submits, **Then** a banner says that signing in is not possible right now and to try again, and the form keeps the email and clears the password.
10. **Given** a person who is not signed in opens a screen other than the sign-in screen by its address, **When** the app loads, **Then** they see the sign-in screen first and, after signing in, arrive at the screen they had asked for.
11. **Given** a person who is already signed in, **When** they open the sign-in address by hand, **Then** they are taken to the home screen instead.

---

### User Story 2 - Open the app offline when I signed in before (Priority: P1)

A person who signed in at least once on this device opens the app in airplane mode, in a lift or in a restaurant with no signal. They are taken straight to their notes, as if the server were there, and see their own name and email wherever the app shows who they are.

**Why this priority**: The product is used where signal is unreliable, and the constitution requires every screen to work without connectivity after the first sign-in. An app that asks for a password it cannot check, or that locks people out in a lift, fails its main users.

**Independent Test**: Sign in with connectivity, switch on airplane mode, force-quit and reopen the app: it must open at once to the home screen and show the saved name and email. Repeat with Wi-Fi on and the server stopped.

**Acceptance Scenarios**:

1. **Given** the person signed in before on this device, **When** they open the app with no connectivity, **Then** it opens straight to the home screen, never to the sign-in screen, and with no waiting for the server.
2. **Given** the same situation, **When** the About screen (or any other place that shows who is signed in) is opened, **Then** it shows the name and email the app saved when the person signed in.
3. **Given** the iPhone is on Wi-Fi but the server is stopped or unreachable, **When** the person opens the app, **Then** the result is the same as with no connectivity: straight to the home screen, no error page, no sign-in screen.
4. **Given** the app is open and offline, **When** connectivity returns, **Then** the app carries on without asking for anything unless a protected response explicitly ends the session.
5. **Given** a person who is not signed in (never was, or signed out) and has no connectivity, **When** they open the app, **Then** they see the sign-in screen, and if they tap "Entrar no Studio" a banner explains that signing in needs a connection; nothing is sent and nothing is lost.
6. **Given** the person is signed in and offline, **When** they use every screen of the app, **Then** none of them asks them to sign in or shows an error because the server cannot be reached.

---

### User Story 3 - Be sent to sign in again without losing anything I wrote (Priority: P1)

The server can decide that the session is no longer valid, for example after expiry, revocation or eviction of the least recently used session when a sixth sign-in succeeds. The next time the app talks to the server and learns this, it takes the person to the sign-in screen with a short explanation. Whatever they had written on the device, including text they were typing at that very moment, is still there after they sign in again, and they are brought back to where they were.

**Why this priority**: Losing someone's writing because a session ended is the worst failure this product can have. This story is what makes "stay signed in" safe.

**Independent Test**: With text typed in a field and the server set to answer "session no longer valid", trigger a request; check that the person lands on the sign-in screen with an explanation, sign in again as the same person, and find the text and the screen as they were.

**Acceptance Scenarios**:

1. **Given** the person is signed in and online, **When** the server answers any request saying the session is no longer valid, **Then** the app ends the local session and shows the sign-in screen with a banner saying the session ended and that what they wrote was kept.
2. **Given** the person was typing text that had not been saved, **When** that answer arrives, **Then** the screen keeps working while they type, and once they pause (3 seconds without a keystroke, the field loses focus, or the app goes to the background) the text is saved on the device and the sign-in screen appears; text typed in the meantime is saved too.
3. **Given** the person signs in again with the same account, **When** the sign-in succeeds, **Then** they are taken back to the screen they were on and everything they had written is there.
4. **Given** a different person signs in on the same device while the first person's unsynced work exists, **When** the sign-in succeeds, **Then** the second person does not see, receive or change the first person's work and it is not deleted; it is given back when the first person signs in again.
5. **Given** several requests are in flight, **When** more than one gets the "session no longer valid" answer, **Then** the person sees one sign-in screen and one banner, not several.
6. **Given** the sign-in screen opened because of an ended session, **When** it appears, **Then** the email field is filled with the account's email while the prefill is valid (FR-019).
7. **Given** the person is signed in, **When** a request fails because of a dropped connection, a timeout or a server error, **Then** the person is not signed out and is not sent to the sign-in screen; only the explicit "session no longer valid" answer ends the session.
8. **Given** the person is offline, even for weeks, **When** they open and use the app, **Then** the session is not ended or questioned, and the app still opens to their notes; it is only checked the next time the server answers a request.
9. **Given** the session ended on the server while the device was offline and the person wrote more text in the meantime, **When** connectivity returns and a request reaches the server, **Then** the sign-in screen appears (after a typing pause, as in scenario 2) with the explanation, and all text written offline, including after the session ended, is kept and is there after they sign in again.

---

### User Story 4 - Sign out, with a warning if something is not synced (Priority: P2)

From the About screen the person can choose "Sair da conta". Signing out needs a connection, because the server has to end the session too. If the person has changes the server has not confirmed yet, the app warns them first and lets them back out. If everything is safe on the server, they are signed out at once.

**Why this priority**: Signing out is rarer than signing in but it is the one deliberate action that could strand someone's writing on a phone they no longer use. The warning protects them from that.

**Independent Test**: With unsynced text, tap "Sair da conta" and check the warning, "Cancelar" and "Sair mesmo assim"; then with nothing unsynced check that it signs out at once; then offline check that it refuses with an explanation.

**Acceptance Scenarios**:

1. **Given** the person is signed in, online and everything is synced, **When** they choose "Sair da conta", **Then** the session ends on the server and on the device, and the sign-in screen appears.
2. **Given** the person has unsynced changes, **When** they choose "Sair da conta", **Then** a dialog warns that some changes have not been sent yet, offering "Cancelar" (which has the initial focus) and "Sair mesmo assim", and nothing changes until they choose.
3. **Given** that dialog, **When** the person chooses "Cancelar" (or dismisses the dialog), **Then** they stay signed in, on the same screen, with everything as it was.
4. **Given** that dialog, **When** the person chooses "Sair mesmo assim", **Then** they are signed out, and the unsynced changes stay on the device, tied to their account, and come back when they sign in again.
5. **Given** the device reports no connection, **When** they choose "Sair da conta", **Then** a message explains that signing out needs a connection, they stay signed in, and nothing is lost or changed.
6. **Given** the server did not confirm the sign-out (it failed, did not answer or could not be reached while the device reports a connection), **When** the person looks at the app, **Then** they are still signed in, told that signing out did not work, and can try again.
7. **Given** the person has signed out, **When** they reopen the app, with or without connectivity, **Then** they see the sign-in screen, and the app no longer shows or keeps their name and email; if unsynced work was kept, the only thing that remains is an internal account reference that is never displayed, and the sign-in screen is empty and shows no hint of the kept work.
8. **Given** the person has signed out, **When** they use the browser's or the system's back gesture, **Then** they never return to a screen that needs a signed-in person.

---

### User Story 5 - The app updates itself when the server says it is too old (Priority: P2)

Sometimes the server stops accepting an old version of the app. When it says so, the app does not leave the person with an app that no longer works: it updates itself, keeping everything the person wrote, and comes back signed in.

**Why this priority**: Feature 001 lets people choose when to update, which is right while the old version still works. When the server refuses the old version the choice is gone, and the only safe outcome is a quick, automatic, lossless update.

**Independent Test**: With a newer version available and the server answering "app too old", trigger a request with unsaved text in a field; check that the app announces the update, restarts into the new version with the text, still signed in.

**Acceptance Scenarios**:

1. **Given** the person is signed in and the server answers that the app version is too old, **When** the app receives it, **Then** a banner says the app is being updated, cannot be dismissed, and, where a service worker is active, the update runs without the person having to do anything (FR-028).
2. **Given** the person is typing, **When** the "too old" answer arrives, **Then** the update banner appears at once, typing is not interrupted, and the restart happens at the first typing pause (3 seconds without a keystroke, the field loses focus, or the app goes to the background) after the text, including what was typed meanwhile, is saved on the device; the text is there afterwards.
3. **Given** the update finished, **When** the new version opens, **Then** the person is still signed in and on the home screen or the screen they were on, with the work they had unsynced still on the device, and anything that was waiting to be sent goes out again.
4. **Given** the sign-in screen is showing (the person is not signed in) and the server answers that the app is too old, **When** the app receives it, **Then** the same automatic update happens and the person returns to sign-in with the login fields cleared, except for an eligible session-ended prefill under FR-019.
5. **Given** the new version cannot be obtained right now (for example the connection dropped), **When** the update cannot finish, **Then** a banner says the update is needed and not yet done, offers "Tentar de novo", and retries by itself when connectivity returns; everything the person wrote remains on the device and readable meanwhile.
6. **Given** the update finished but the server still says the app is too old, **When** the app receives that answer again, **Then** it does not loop: it stops after one automatic attempt and shows the banner of the previous scenario with a message that no newer version is available yet.

---

### User Story 6 - Sensitive answers are never kept in the offline cache (Priority: P2)

The app keeps copies of its own files so that it can open offline. Answers that carry who the person is (signing in, signing out, "who am I") must never end up in those copies, so that nobody and nothing can later be served somebody else's identity, a stale session, or a signed-out person's details. Offline, the only thing the app knows about the person is the name and email it saved itself when they signed in.

**Why this priority**: A cached sign-in or identity answer is a privacy and security fault that would stay invisible until it hurt. Making it a verifiable requirement keeps it from creeping in.

**Independent Test**: Sign in, use the app, sign out and sign in again; then inspect the app's offline cache and confirm that no sign-in, sign-out or identity answer is in it. Then go offline and confirm the identity shown is the saved name and email.

**Acceptance Scenarios**:

1. **Given** the person has signed in, **When** the app's offline cache is inspected, **Then** it holds no sign-in answer and no identity answer.
2. **Given** the person has signed out, **When** the app's offline cache is inspected, **Then** it holds no sign-out answer, and no trace of the person's name, email or session.
3. **Given** the person is offline, **When** the app needs to show who is signed in, **Then** it uses only the name and email it saved itself at sign-in, and never an answer kept from the server.
4. **Given** the person signs out and a different person signs in, **When** the second person is offline, **Then** the app shows the second person's own saved name and email, never the first person's.
5. **Given** the app is offline and is asked for an identity it does not have saved, **When** it cannot find one, **Then** it behaves as signed out (sign-in screen) rather than inventing or reusing any identity.

---

### Edge Cases

- **Offline sign-in attempt**: tapping "Entrar no Studio" with no connection never sends anything and explains the need for a connection; typed email and password stay in the fields.
- **Connection drops while signing in**: the person sees the "cannot sign in right now, try again" banner; they are not left half signed in (no session saved, no name or email saved).
- **Sign-in succeeds but the app is closed before it finishes saving the name and email**: offline or before a fresh identity check succeeds, the app shows sign-in without any private identity. Online a fresh GET /me may rebuild the saved identity.
- **Session ends while the person is offline**: nothing happens until the server next answers a request; the person keeps working, and the sign-in screen appears with the explanation at that moment, after their work has been saved.
- **Session ends while a dialog is open** (for example the sign-out warning): the dialog closes and the sign-in screen appears; nothing is lost.
- **"Session no longer valid" arrives while the person is on the sign-in screen** (for example a late answer): the screen stays as it is, with no second banner and no loop.
- **Person signs out on one iPhone while still signed in on another device**: each device has its own session; signing out of one does not alter what is on the other except what the server decides.
- **Two people share one device**: unsynced work of the first person stays hidden from the second and returns to the first on their next sign-in (FR-021); neither can read or delete the other's work.
- **Sign-out confirmed with unsynced changes, then the device is lent or lost**: the work remains on the device (FR-027). This is accepted for a two-person private app; the device-storage risks and revisit conditions are in A-005.
- **Forced update while the person is offline**: it cannot happen, since the server's answer is what triggers it; it starts the first time a request reaches the server after connectivity returns.
- **Forced update while a dialog (such as the sign-out warning) is open**: the update banner takes over, the dialog closes, the person's choice is not assumed; nothing is signed out.
- **Server says "too old" and "session invalid" in quick succession**: the update goes first; the sign-in screen appears after the new version opens, if the session is still invalid.
- **Very long email, pasted text with spaces around it, upper-case email**: surrounding spaces are ignored, and the email is compared the way the server compares it; a very long value neither breaks the layout nor is cut silently.
- **Larger text, dark theme and reduced motion**: the sign-in screen, the banners and the dialog stay readable, not clipped and usable in both themes; the busy indicator stops animating when reduced motion is on.
- **Keyboard covers the form**: on an iPhone the focused field and the "Entrar no Studio" button stay visible and reachable while the keyboard is open.
- **Password manager fills the form**: the app accepts a filled form submitted without further typing.

## Requirements *(mandatory)*

### Functional Requirements

**Signing in**

- **FR-001**: The app MUST show a sign-in screen, following the Stitch screen "2.1 Login", to any person who is not signed in, with an email field, a password field with a show/hide control, and an "Entrar no Studio" button; private screens follow the local presentation rules in FR-039 and FR-041.
- **FR-002**: Before requesting sign-in, the app MUST require a well-formed email of at most 254 characters after trimming surrounding spaces and a password of 1 to 128 characters with no trimming. Oversized values MUST be rejected without truncation. Invalid fields MUST have a Portuguese message and send no request.
- **FR-003**: While a sign-in is in progress the app MUST show a busy state on "Entrar no Studio", MUST NOT allow a second submission, and MUST keep what the person typed.
- **FR-004**: An unknown email and a wrong password MUST use the identical message, field and focus state, and prefill rules: keep only the submitted email, clear the password, hide it, and focus the password field. The busy indicator MUST follow the same request lifecycle in either case without any account-dependent delay or presentation.
- **FR-005**: The app MUST use the Portuguese failure copy in Research R-01. For throttling it MUST say to try later and show the wait as a rounded-up number of seconds when a valid positive Retry-After is present. Submit is disabled for that interval, with no automatic retry. Without a valid wait, show generic try-later copy with no countdown. An account owner affected by either limiter follows the same flow. Copy MUST omit status codes, raw server text, headers, thresholds and which limiter fired.
- **FR-006**: On success the app MUST open the home screen (or, when the person had asked for another screen by its address, that screen) and keep the person signed in across closing the app, switching apps and restarting the device, until the person signs out or the server ends the session. The app MUST add no expiry of its own.
- **FR-007**: A person who is signed in MUST NOT see the sign-in screen when opening the app or its sign-in address; a person who is not signed in MUST see it for any screen except itself.
- **FR-008**: The password MUST exist only in the live input value, transient form state and the in-flight login request body. Clear and hide it as soon as that request completes, fails, times out or is cancelled, before processing identity or update steps. Also clear it when leaving sign-in. If validation or offline checks prevent submission, it may remain in the live field. Never serialize it to a DOM attribute, URL, history state, device storage, console, error text, analytics or crash report. The input MUST start hidden, re-hide on leaving the password control (input and toggle) or backgrounding, and hide on restore. iOS controls snapshot capture timing, so a snapshot taken before the app receives notice may contain revealed text. Use autocomplete="username" on the email input and autocomplete="current-password" on the password input. Allow paste and password-manager submission on both fields.

**Staying signed in offline**

- **FR-009**: When the app opens and the person signed in before on this device and has not signed out and has not been signed out by the server, it MUST open straight to the home screen without waiting for the server, with or without connectivity, within the first-usable-screen time of feature 001 (1 second on an iPhone).
- **FR-010**: At sign-in the app MUST save the person's name and email on the device, and offline MUST use only that saved copy wherever it shows who is signed in.
- **FR-011**: Restore a saved identity locally. When connectivity permits, confirm it with a fresh same-origin GET /api/v1/me at startup, on foreground and when connectivity returns. Coalesce checks to one in flight and at most one start per 30 seconds, scheduling the trailing check if a trigger is deferred. There is no periodic poll or local expiry. Network failures, timeouts and offline time never end or block an existing local session. If the saved identity is absent or unreadable offline, show sign-in with no inferred identity or work. On return online, a successful identity check may rebuild identity. Do not recreate missing work or claim it was saved (A-005).
- **FR-012**: A person who is not signed in and is offline MUST see the sign-in screen, and tapping "Entrar no Studio" MUST explain that a connection is needed without sending anything.
- **FR-013**: When connectivity returns, the app MUST carry on without asking the person to do anything.

**Session no longer valid**

- **FR-014**: The server-ended signal is HTTP 401 from a same-origin protected API request covered by the API authentication contract, including GET /api/v1/me. It excludes login 401, unrelated endpoints and responses from an earlier local session. On this signal, end the local session after safeguarding work and show the sign-in banner. A device whose session was evicted by the API’s five-session limit follows this same flow on its next protected response.
- **FR-015**: Only that explicit answer MUST trigger automatic local session end. Dropped connections, timeouts, server errors and rejected data MUST NOT.
- **FR-016**: Before the sign-in screen appears the app MUST save to the device any text the person was typing, so that nothing written is lost. If the person is typing when the answer arrives, the app MUST wait for a typing pause before showing the sign-in screen (see "Typing pause" below), without showing anything that disturbs the typing meanwhile, and MUST keep saving the text as they type.
- **FR-016a (Typing pause)**: The pause is the first of 3 seconds without a keystroke, leaving the field, or the app going to the background. When nothing is being typed, it is immediate. Continuous typing may defer the transition indefinitely. Drafts continue saving while typing, and the transition also waits for a successful durable save. A dirty field without a working save routine blocks navigation or reload even after blur. Keep the text intact, show a Portuguese save-blocked message and allow retry once the field can save. The same durable-save gate applies before a deliberate sign-out leaves the private screen. The optional update of feature 001 also saves before it reloads and does not reload if a save routine fails; a field with no save routine keeps that feature's warning, which the person may accept. Never claim that a draft was saved before it was committed.
- **FR-017**: After sign-in, navigate only to a recognized internal app route. Validate the router route and canonical origin at capture and use. Reject external URLs, ambiguous separators and encodings, guest or API routes, and unknown routes. Persist only the allowed internal pathname, with no query or fragment. After a server-ended session restore its saved path only for the matching API account id and while the prefill window lasts. Retained work remains available to its owner after that window. Fall back to Início if the destination is unsafe or belongs to another account.
- **FR-018**: When several requests receive that answer at once, the app MUST show one sign-in screen and one banner.
- **FR-019**: After a server-ended session, prefill the previous email for up to 24 hours from session end. This gives one day for convenient re-entry without keeping the address indefinitely on an unattended device. Remove the name immediately and clear the prefill on successful sign-in, explicit sign-out or expiry, whichever comes first. Enforce expiry before reading, displaying or restoring the prefill, and delete it at expiry while the app can run or on its next launch or resume. Clear an expired prefilled field unless the person has edited it. After explicit sign-out the sign-in screen starts empty and gives no hint of retained work.

**Work belongs to its owner**

- **FR-020**: Everything the person wrote and the server has not confirmed MUST stay on the device, tied to the account that wrote it, through session end, sign-out, forced update and restart, until the server confirms it. This extends Constitution Principle I and MUST NOT be weakened by any flow in this feature.
- **FR-021**: Every app read or mutation of retained work, including counts, drafts, restoration and sync, MUST be scoped to the active account and reject stale results after an account change. The matched owner gets the work back when they sign in again. Code with access to the same origin storage can bypass this app-level isolation (A-005).

**Signing out**

- **FR-022**: The About screen MUST offer "Sair da conta".
- **FR-023**: Sign-out requires connectivity. A same-origin logout 204 confirms that no live session remains for the request, whether the API just revoked it or it was already absent. A 403, 415, other failure or timeout does not confirm logout. Keep local state and work, explain that sign-out could not be confirmed and allow retry. If offline before sending, explain that sign-out needs connectivity. A separate protected 401 follows FR-014.
- **FR-024**: When there are unsynced changes, the app MUST first show a dialog (from "1.5 Banner e diálogo") that warns changes have not been sent yet, offers "Cancelar" (with the initial focus) and "Sair mesmo assim", and changes nothing until the person chooses. When there are none, it MUST sign out at once.
- **FR-025**: "Cancelar", the system back gesture or dismissing the dialog MUST leave the person signed in on the same screen with everything as it was.
- **FR-026**: After confirmed sign-out, remove saved identity, prefill, return path and private view state, and show sign-in. The browser handles cookie removal. Back, restored pages and reopening MUST recheck current local auth state before displaying any private frame, name, email or work, including cached views. Check the iPhone back gesture and a browser history restore with the signed-out state. Retained work may carry only the API-issued opaque account id as its owner reference, used for matching, never shown or mapped to a readable identity. Remove the reference with its work once the server confirms that work.
- **FR-027**: Signing out anyway MUST keep the unsynced changes on the device under FR-020 and FR-021, never discard them.

**App too old**

- **FR-028**: When the server answers that the app version is too old, the app MUST update itself without asking, showing a banner that says so and cannot be dismissed, in every state (signed in or not). Where no service worker is active the app cannot tell whether a newer version exists, so it shows the failure banner of FR-030 and reloads only when the person chooses "Tentar de novo".
- **FR-029**: Before the app restarts it MUST save to the device any authored draft text, and after the restart it MUST keep the person signed in with their work and send what was waiting to be sent. If the person is typing when the answer arrives, the banner of FR-028 appears at once but the restart waits for a typing pause (FR-016a); the person is never interrupted mid-word, and the text they type meanwhile is saved too.
- **FR-030**: If the new version cannot be obtained, the app MUST stay readable with its local data intact, tell the person an update is needed, offer "Tentar de novo" and retry on reconnection subject to FR-031.
- **FR-031**: Allow one automatic attempt per running version within 10 minutes, including retries triggered by reconnection. Coalesce concurrent 426 responses. After a forced reload, if the first gated response still refuses the app, stop automatic attempts and show the retry action even if the version changed. A manual retry may start one more attempt and restarts the guard. If the download failed before reload, a reconnect may retry automatically only after the guard window, or schedule one retry at its end while online.
- **FR-032**: A forced update closes an open confirmation without submitting it. If logout has already been sent, settle its result before reload and apply local cleanup on 204. The update itself never initiates sign-out.

**Offline cache and privacy**

- **FR-033**: Never retain sign-in, sign-out, identity or any response setting, renewing or clearing the session cookie, including protected 401 responses. Exclude the whole API from Cache Storage and service-worker navigation fallback, require HTTP no-store for these responses, and never retain their bodies in application storage or restored page snapshots. Only the separately saved identity, prefill and opaque account reference specified in FR-010, FR-019 and FR-026 may be copied from the identity flow.
- **FR-034**: Offline, the app MUST NOT answer for the server about identity: the only identity it knows is the name and email it saved itself at sign-in; with none saved it MUST behave as signed out.
- **FR-035**: Changing or ending the session MUST NOT leave a previous person's name, email or session in the offline cache or in the saved copy used offline. After a sign-out, the account reference of FR-026 is the only identifying data allowed to remain, and only while that person's unsynced work remains.

**Experience and accessibility**

- **FR-036**: Every message, label and control description in this feature MUST be in Brazilian Portuguese, and the sign-in screen, the banners and the dialog MUST look like their Stitch designs in the light and dark themes, and follow the design-source file where they differ.
- **FR-037**: The new screens MUST meet the accessibility floor of feature 001 (text contrast 4.5:1, 3:1 for large text, tap targets of at least 48 px, labelled controls, logical focus order, readable at the largest iOS text size and at 200% browser text zoom, with no clipped text and no control lost), announce errors to assistive technology, and keep the focused field and "Entrar no Studio" visible while the iPhone keyboard is open.
- **FR-038**: The feature MUST work in the installed iPhone app (Constitution Principle II) and in desktop browsers, with the installed app verified on an iPhone through the local stack.

**Security and privacy boundaries**

- **FR-039**: Route guards and the local identity decide what the app presents offline. The API is the authority for every authenticated request and authorization decision. The Stitch mock’s email comparison MUST NOT be used for authentication.
- **FR-040**: The unauthenticated screen may show the SSPC brand, public product description and public Teresina/Piauí location. It MUST omit account-holder names, real email examples and private content. Use the reserved example `nome@example.com` and generic restricted-access copy.
- **FR-041**: A cross-site navigation is a shell entry. Its withheld cookie or navigation-level result cannot end a local session. Show a neutral shell while resolving local state. Display private data only for the current saved account, or for the account established by a fresh same-origin identity check when there is no saved account. Never display data from a prior account or a restored view before checking local state.
- **FR-042**: Require a secure context for password submission. On an insecure origin, explain that sign-in needs a secure connection and send no credentials. All feature requests and assets, including fonts, icons, scripts and update files, MUST stay on the app’s origin. Authenticated API responses MUST NOT enable cross-origin reads. Reject redirected or out-of-origin update responses.
- **FR-043**: Each same-origin API request sends `X-App-Version` with only the numeric `MAJOR.MINOR.PATCH` build core, using `0.0.0` if it cannot be parsed. No suffix, device or account information is sent in this header. Apps do not echo it in responses. The current API gates only sync. Only a non-redirected HTTP 426 from an app-initiated same-origin API request can signal a forced update. Ignore message-provided update URLs. The attempt limit and durable save gate apply even to repeated responses. A restart clears login fields and may require re-entry, but authored draft text is preserved.
- **FR-044**: Console, logs and error reporting may record only coarse authentication outcome categories without account or device identifiers. Never send or record email, password, token, cookie, request headers or bodies, response bodies, or raw exception objects with those fields. Sign-in failure copy must match the reviewed R-01 table.
- **FR-045**: Use only disposable synthetic accounts in an isolated local validation stack. Remove them after testing and record cleanup as pass or fail without identifiers. The validation record MUST pass the text policy in Validation item 6 before it is accepted.

### Key Entities

- **Person (account)**: someone with an email and password known to the server, with a name. Two exist.
- **Session**: the server-managed sign-in identified by a browser-managed HttpOnly cookie. Application code MUST never read, copy, store or log that credential. It starts at sign-in and ends at sign-out or when the server says it is no longer valid.
- **Saved identity**: the person's name and email, saved by the app itself at sign-in, used offline and removed at sign-out. Never obtained from the offline cache.
- **Account reference**: an internal marker, never displayed, that ties unsynced work to the account that wrote it. It outlives sign-out only while that work remains, and holds no readable name or email.
- **Unsynced work**: anything the person has written on the device that the server has not yet confirmed, including text typed and not yet saved. It belongs to one account and outlives sessions, sign-outs and updates.
- **Update requirement**: the server's statement that the running version of the app is no longer accepted, which triggers the automatic update.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: A person with valid credentials completes sign-in, from opening the app to seeing the home screen, in under 30 seconds on a normal connection, on the first attempt, in at least 9 of 10 trials by someone who has never seen the app.
- **SC-002**: In 10 consecutive launches from the Home Screen of a signed-in person (5 online, 5 offline, including the server stopped), the home screen appears within 1 second every time, with no sign-in screen shown, measured on a screen recording.
- **SC-003**: On the installed iPhone, use a save-capable test field for session end and sign-out. Compare every character through the transition and restoration, including text entered while waiting. Exercise forced update in automated tests until a gated API route is in use. A dirty field without a working save routine MUST keep its exact text visible and prevent navigation or reload, including after blur (the accepted warning of FR-016a excepted). Verify successful retry restores the complete text.
- **SC-004**: The reviewer performs Quickstart §3 in the desktop production build and Validation item 5 with the installed iPhone and Safari Web Inspector. Inspect Cache Storage and HTTP-cache behaviour after sign-in, use, sign-out and another sign-in. Inspect application identity stores immediately after sign-out and check history and page restores before signing in again. Expect zero cached API responses, zero retained identity fields and zero private frames after sign-out. Only the opaque account reference and retained work may remain as specified in FR-026.
- **SC-005**: Offline, 100% of the places that show who is signed in show the saved name and email, and never another account’s identity. When the saved identity is missing or unreadable, FR-011 applies.
- **SC-006**: On a normal connection with a newer build available, restart within 60 seconds of a trusted 426 when no draft blocks the restart. While typing, start the update attempt within one second of the first pause after a successful durable save. Reopen in the new version with the same work and valid session. Exercise with fakes until the sync client makes a gated request.
- **SC-007**: Signing out with unsynced changes shows the warning every time (10 of 10 trials), and choosing "Cancelar" leaves the app exactly as it was in 10 of 10 trials.
- **SC-008**: Every failure message of sign-in (wrong credentials, no connection, server problem, too many attempts) is understood without help by the two owners, in a review of the screens in light and dark themes, and none of them contains technical text.
- **SC-009**: On the installed iPhone app, with the local stack, the owner has run the written verification of every acceptance scenario of Stories 1 to 6 that can occur against the current API and recorded the iPhone model, iOS version, app version and a pass or fail for each one.

## Assumptions

- **A-001 (Scope)**: This feature covers signing in with email and password, staying signed in, offline opening of a signed-in person, handling an ended session, signing out, the forced update and keeping sign-in related answers out of the offline cache. It does **not** cover account creation, password reset or recovery, changing password or email, social or single sign-on, two-factor sign-in, a "remember me" choice, several accounts at once on one device, or account deletion. For two private users, accounts are created and reset by the owner outside the app.
- **A-002 (Where the person lands)**: "Their notes" is the placeholder home screen "Início" of feature 001 until a later feature adds notes; the sign-in feature does not change when notes arrive. The About screen of feature 001 gains "Sair da conta" and keeps its other rows.
- **A-003 (What counts as unsynced)**: User-authored draft text is unsynced work. Login inputs are credentials, never drafts. The validation fixture includes a persistable account-scoped field and a dirty-only or failing field to verify the blocked transition. Later features register their own draft persistence under the same rule.
- **A-004 (Session lifetime)**: The app has no local timeout or inactivity lock. A revoked offline device can still use its saved local session until it reaches the API. The device lock is the compensating control. The person can sign out when online and the operator can revoke server sessions, which the device observes on its next protected response. Revisit when shared-device use or device risk changes.
- **A-005 (Shared devices)**: For two private users on primarily personal iPhones, accept device storage without additional app-level encryption or a remote wipe. The app retains unsynced text without a time limit until acknowledgement. The app can then remove the acknowledged copy, subject to ordinary account-scoped retention rules. Another account cannot remove it. Device holders can clear origin storage through the OS/browser, and storage eviction can erase identity, work or both. The app cannot recover evicted text. Keep remaining work scoped by account; if loss or write failure is detectable, describe it without exposing another account or implying successful persistence. Revisit device controls before supporting shared devices, more users or more sensitive work.
- **A-006 (Server contract)**: The companion API provides sign-in with email and password, sign-out, the signed-in person's name and email, an explicit "session no longer valid" answer, a "too old" answer for outdated apps on gated routes, and a "too many attempts" answer. The planning step confirms each of them in the API's contract document; any that is missing is raised with the API before tasks are generated.
- **A-007 (Stitch)**: The two Stitch screens were read in planning (Research R-01), which fixes the visuals, copy and states; Portuguese copy in this specification that differs from R-01 is superseded by R-01. The existing banner and dialog of feature 001 are reused for the messages and warnings of this feature; anything missing becomes a generic component first (Constitution Principle V).
- **A-008 (Language and themes)**: All text is in Brazilian Portuguese and both themes are supported, as in feature 001.
- **A-009 (Verification)**: Until a cloud environment exists, the installed iPhone app is verified over the home network through the companion API's local stack, following the same procedure as feature 001.


## Threat model and API dependencies

| Threat and trust boundary | Asset | Requirements |
|---|---|---|
| Another account using the app on the same browser profile | Saved identity, navigation and unsynced work | FR-010, FR-017, FR-019–021, FR-023–027, FR-034–035, FR-041 |
| Holder of a lost or lent device, or the operating system evicting site data | Local work, identity and offline session | FR-008–013, FR-019–021, FR-026–027, A-004–005 |
| Network attacker between browser and origin | Password, session and update integrity | FR-008, FR-014–015, FR-028–033, FR-042–043 |
| Cross-site page navigating or trying to use the API | Cookie, authorization and private data | FR-023, FR-033, FR-039, FR-041–043 |
| Injected same-origin script crossing from page into form, API or storage | Password, cookie-backed actions, local identity and work | FR-008, FR-033, FR-039, FR-042, FR-044, A-005. HttpOnly limits direct credential reads. Injected code can still inspect live fields and origin storage or make requests in the session. |
| Repeated sign-in failures, revocation or induced update interruptions | Account availability and draft integrity | FR-002–005, FR-014–018, FR-020, FR-028–032, FR-043 |
| Anonymous visitor or reader of validation evidence | Account names, emails and secrets | FR-040, FR-044–045, Validation item 6 |

API-owned properties are defined in the sibling repository’s Authentication API contract and feature 003 specification under `../sspc-api/specs/003-user-auth/`.

| API-owned property | Source |
|---|---|
| Expiry, server authorization and revocation by logout, eviction, password reset or operator | API spec FR-007 through FR-010, FR-028–029 and Session-ending rule. Contract §§ Session cookie, login, logout, me and Protecting other routes. Idle expiry is 30 days with up to one day of last-use tolerance. Absolute expiry is 90 days. |
| Host-only, HttpOnly, Strict SameSite cookie, Secure in production, renewal and clearing | Contract § Session cookie and § GET /api/v1/me |
| Cross-site write refusal, JSON enforcement, authenticated cross-origin read restriction and no-store | Contract § Rules for the whole API and endpoint response tables |
| Indistinguishable bad credentials and throttling by source and account | Contract § POST /api/v1/auth/login, 401 and 429 |
| Salted password hashing and minimum cost | API spec FR-005. Password verification and throttling are API responsibilities. |
| Version-gate response | Sibling API feature 004 sync contract § Version gate |

The app treats names, emails, opaque account references and unsynced writing as private data and applies the retention and access requirements above. A formal LGPD applicability and compliance assessment for processing saved identity and retained writing is outside this feature’s scope.
