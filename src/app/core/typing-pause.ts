// The typing pause of FR-016a (research R-06): what must not interrupt a person waits for the
// first of 3 seconds without a keystroke, the field losing focus, or the app going to the
// background. It only sees keystrokes made after it is created, so inject it at start-up.
import { DestroyRef, Injectable, inject } from '@angular/core';

export const TYPING_PAUSE_MS = 3_000;

// Input types a person does not type text into.
const NOT_TEXT = new Set([
  'button',
  'checkbox',
  'color',
  'file',
  'hidden',
  'image',
  'radio',
  'range',
  'reset',
  'submit',
]);

@Injectable({ providedIn: 'root' })
export class TypingPause {
  // The field being typed in, until its pause.
  private field: EventTarget | null = null;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private waiters: (() => void)[] = [];

  constructor() {
    const listeners: [string, (event: Event) => void][] = [
      ['input', (event) => this.keystroke(event.target)],
      [
        'focusin',
        (event) => {
          if (event.target !== this.field) this.paused();
        },
      ],
      [
        'focusout',
        (event) => {
          if (event.target === this.field) this.paused();
        },
      ],
      [
        'visibilitychange',
        () => {
          if (document.visibilityState === 'hidden') this.paused();
        },
      ],
    ];
    const options = { capture: true, passive: true };
    for (const [type, listener] of listeners) document.addEventListener(type, listener, options);
    inject(DestroyRef).onDestroy(() => {
      clearTimeout(this.timer);
      for (const [type, listener] of listeners) {
        document.removeEventListener(type, listener, options);
      }
    });
  }

  // Resolves at once when nothing is being typed, otherwise at the next pause. Typing that
  // never stops defers it for as long as it lasts.
  idle(): Promise<void> {
    if (this.field === null) return Promise.resolve();
    return new Promise((resolve) => this.waiters.push(resolve));
  }

  private keystroke(target: EventTarget | null): void {
    if (!isTextField(target)) return;
    this.field = target;
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.paused(), TYPING_PAUSE_MS);
  }

  private paused(): void {
    this.field = null;
    clearTimeout(this.timer);
    for (const resolve of this.waiters.splice(0)) resolve();
  }
}

function isTextField(target: EventTarget | null): boolean {
  if (target instanceof HTMLTextAreaElement) return true;
  if (target instanceof HTMLInputElement) return !NOT_TEXT.has(target.type);
  return (
    target instanceof HTMLElement &&
    target.closest('[contenteditable]:not([contenteditable="false"])') !== null
  );
}
