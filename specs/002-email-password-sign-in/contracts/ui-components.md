# Contract: New `ui` Components

**Feature**: [spec.md](../spec.md) | **Plan**: [plan.md](../plan.md) | **Research**: R-01 | **Constitution**: Principles V, VII

Two generic components are created in `src/app/ui` before the login page uses them. Each ships with a framework-neutral `README.md` specification (the text below is its starting point), a CDK component harness, a table-driven spec built from the README's case table, an axe check and a catalogue entry. They import only Angular, the CDK, Lucide and the tokens (`@angular/forms` for the value accessor counts as Angular); they use no services, no HTTP, no router. Every string comes from the caller. Existing components reused unchanged: `SspcButton` (`loading`, `variant`), `SspcBanner` (`info`, `error`, action, `busy`), `SspcDialog`, `SspcListRow`.

Visuals come from the Stitch board "Campos de Formulário" and the login screens (research R-01); `DESIGN.md` wins on any difference.

## SspcFormError

Selector: `sspc-form-error`.

**Purpose**: the message that explains why a field is invalid, tied to its field.

**Inputs**: `id` (string; the field points to it with `aria-describedby`).
**Slots**: default (the message). When the slot is empty nothing is rendered.
**Outputs**: none.

**Layout**: `label-sm`, colour `error` token, a 14 px error icon before the text, top margin 6; text wraps.

**Accessibility**: the container is a polite live region (`role="status"` is avoided so a screen reader reads a new message once; `aria-live="polite"`); it is never the only carrier of the error (the field is also marked invalid).

**Copy**: none.

### Test cases

| Given | When | Then |
|-------|------|------|
| a message | rendered | the text is shown with the error icon |
| no message | rendered | nothing is in the DOM |
| the message changes | updated | the new text replaces the old one |
| an id | rendered | the container has that id |
| any state | axe | no violations (contrast of the error colour on the card, light and dark, is checked on the tokens) |

## SspcTextField

Selector: `sspc-text-field`. A form control (`ControlValueAccessor`), usable with `formControlName` in a typed reactive form.

**Purpose**: a single-line text input with a label, an optional tag, an optional error and, for passwords, a show/hide control.

**Inputs**: `label` (required), `type` (`text` default, `email`, `password`), `tag` (optional short text at the label's right, e.g. "Privado"), `placeholder`, `autocomplete` (passed through, e.g. `username`, `current-password`), `inputmode`, `invalid` (false), `errorId`/slot for the error, `revealable` (false; only with `type="password"`), `showLabel` ("Mostrar senha"), `hideLabel` ("Ocultar senha"). The component binds no native `maxlength`; the page validates length.
**Slots**: `[error]` (an `sspc-form-error`), the field reads its `id` for `aria-describedby`.
**Outputs**: none (value through the form control); native `blur` and `focus` pass through.

**States**: empty, filled, focused (2 px ring in the old-gold token, as on the board), invalid (1.5 px ring and label in the error token, error icon at the right), disabled (opacity 0.4, not focusable), password hidden, password shown.

**Layout**: label `label-md` above; field 52 px tall, radius 14, padding 16 (48 on the right when revealable), `surface-container-lowest` fill (dark: the dark equivalent), `body-md`; the reveal control is a 48 px square target with a 20 px glyph, at the right edge inside the field; the tag is `label-sm` in the secondary text colour.

**Behaviour**: the label is a real `<label for>` bound to the input; `aria-invalid` follows `invalid`; `aria-describedby` points to the error when one is present; the reveal control is a `<button type="button">` with `aria-pressed` and a label that changes ("Mostrar senha"/"Ocultar senha"), switching the input between `password` and `text` without losing the caret or the value; the value is never copied into any attribute or log; `autocomplete` and `type` are passed to the native input so the system password manager works. On password controls, leaving the input and toggle or hiding the document restores masking. On page restore the field is masked. The input accepts paste and autofill. Validate length without truncating the user’s value. The page trims the email.

**Accessibility**: focus ring not text-based, 3:1 against the surface (checked on the tokens); the field is reachable and operable by keyboard; the error is announced when it appears.

**Copy**: none; the caller supplies every label.

### Test cases

| Given | When | Then |
|-------|------|------|
| a label | rendered | the label is associated with the input (clicking it focuses the input) |
| `type="email"` | rendered | the native input has type email and the given `autocomplete` and `inputmode` |
| a typed value | read through the form control | the control's value equals the typed text, untrimmed |
| the form control sets a value | rendered | the input shows it |
| `invalid` true and an error slot | rendered | `aria-invalid` is true and `aria-describedby` points to the error |
| `invalid` false | rendered | no `aria-invalid`, no error described |
| `revealable` and `type="password"` | the reveal control is activated | the input type becomes text and `aria-pressed` is true, the label reads "Ocultar senha", the value and caret are kept |
| the reveal control activated twice | rendered | the input is a password again |
| `revealable` without `type="password"` | rendered | no reveal control |
| a tag | rendered | the tag text is shown next to the label |
| disabled through the form control | rendered | the input is disabled and not focusable |
| focus | rendered | the focus ring is applied (reported through the harness) |
| each state (empty, filled, invalid, disabled, password hidden, password shown) | axe | no violations |
