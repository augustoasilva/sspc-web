# SspcTextField

Framework-neutral specification. Selector: `sspc-text-field`. A form control for a single-line text
input with a label, an optional tag, an optional error and, for passwords, a show/hide control.

**Inputs**: `label` (required), `type` (`text` default, `email`, `password`), `tag` (short text at the
label's right), `placeholder`, `autocomplete`, `inputmode`, `invalid` (false), `revealable` (false; only
with `type="password"`), `showLabel` ("Mostrar senha"), `hideLabel` ("Ocultar senha"). No maximum length
is bound: the caller validates the length, and the value is never cut.
**Slots**: `[error]` (an `sspc-form-error`); the field reads its `id` for `aria-describedby`.
**Outputs**: none (the value goes through the form control).

**States**: empty, filled, focused (2 px ring in the old-gold token), invalid (1.5 px ring and label in
the error token, error icon at the right when there is no reveal control), disabled (opacity 0.4, not
focusable), password hidden, password shown.

**Layout**: label `label-md` above; field 52 px tall, radius 14, padding 16 (48 on the right when
revealable), lowest surface fill, `body-md`; the reveal control is a 48 px square target with a 20 px
glyph inside the field; the tag is `label-sm` in the secondary text colour.

**Behaviour**: `autocomplete` and `type` reach the native input, so the password manager works. The
reveal control switches the input between `password` and `text` and keeps the value and caret. A
revealed password is masked again when focus leaves the input and the control, when the app is hidden
and when the page is restored. Paste and autofill are accepted. The value is never copied into an
attribute or a log.

**Accessibility**: a real label bound to the input; `aria-invalid` follows `invalid`;
`aria-describedby` points to the error while invalid; the reveal control is a button with
`aria-pressed`.

**Copy**: none beyond the two default reveal labels; the caller supplies every label.

## Test cases

| Given                                  | When                                    | Then                                                                         |
| -------------------------------------- | --------------------------------------- | ---------------------------------------------------------------------------- |
| a label                                | rendered                                | the label is associated with the input                                       |
| `type="email"`                         | rendered                                | the native input has type email and the given `autocomplete` and `inputmode` |
| a typed value                          | read through the form control           | equals the typed text, untrimmed, never cut                                  |
| the form control sets a value          | rendered                                | the input shows it, and no attribute carries it                              |
| `invalid` and an error                 | rendered                                | `aria-invalid` is true and `aria-describedby` points to the error            |
| not `invalid`                          | rendered                                | no `aria-invalid`, no error described                                        |
| `revealable` password                  | the control is activated                | type text, pressed, label "Ocultar senha", value and caret kept              |
| the control activated twice            | rendered                                | a password again                                                             |
| `revealable` without `type="password"` | rendered                                | no reveal control                                                            |
| a revealed password                    | focus leaves, app hidden, page restored | masked                                                                       |
| a tag                                  | rendered                                | shown next to the label                                                      |
| disabled through the form control      | rendered                                | input disabled                                                               |
| focus                                  | rendered                                | the input is the focused element                                             |
| each state                             | axe                                     | no violations                                                                |
