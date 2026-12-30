# SspcFormError

Framework-neutral specification. Selector: `sspc-form-error`.

**Purpose**: the message that explains why a field is invalid, tied to its field.

**Inputs**: `id` (string; the field points to it with `aria-describedby`).
**Slots**: default (the message). When the slot is empty nothing is shown.
**Outputs**: none.

**Layout**: `label-sm`, colour `error` token, a 14 px error icon before the text, top margin 6; text wraps.

**Accessibility**: the container is a polite live region (`aria-live="polite"`, not `role="status"`, so a
screen reader reads a new message once). It is never the only carrier of the error: the field is also
marked invalid. The container stays in place while empty, so that a later message is announced.

**Copy**: none.

## Test cases

| Given               | When     | Then                                  |
| ------------------- | -------- | ------------------------------------- |
| a message           | rendered | the text is shown with the error icon |
| no message          | rendered | no icon and no text                   |
| the message changes | updated  | the new text replaces the old one     |
| an id               | rendered | the container has that id             |
| any state           | axe      | no violations                         |
