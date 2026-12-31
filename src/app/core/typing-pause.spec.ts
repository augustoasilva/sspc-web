// Table-driven spec for TypingPause (FR-016a, research R-06).
import { TestBed } from '@angular/core/testing';
import { TypingPause } from './typing-pause';

type Step = 'type' | 'type-checkbox' | 'blur' | 'focus-other' | 'hide' | number;

describe('TypingPause', () => {
  let field: HTMLInputElement;
  let box: HTMLInputElement;
  let other: HTMLButtonElement;
  let pause: TypingPause;

  beforeEach(() => {
    vi.useFakeTimers();
    TestBed.resetTestingModule();
    pause = TestBed.inject(TypingPause);
    field = document.body.appendChild(document.createElement('input'));
    box = document.body.appendChild(document.createElement('input'));
    box.type = 'checkbox';
    other = document.body.appendChild(document.createElement('button'));
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
    document.body.replaceChildren();
  });

  async function run(step: Step): Promise<void> {
    if (typeof step === 'number') {
      await vi.advanceTimersByTimeAsync(step);
    } else if (step === 'type') {
      field.focus();
      field.dispatchEvent(new Event('input', { bubbles: true }));
    } else if (step === 'type-checkbox') {
      box.dispatchEvent(new Event('input', { bubbles: true }));
    } else if (step === 'blur') {
      field.blur();
    } else if (step === 'focus-other') {
      other.focus();
    } else {
      vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
      document.dispatchEvent(new Event('visibilitychange'));
    }
    await vi.advanceTimersByTimeAsync(0);
  }

  it.each([
    {
      name: 'given nothing typed, then it resolves at once',
      input: { before: [], after: [] },
      output: true,
    },
    {
      name: 'given only a checkbox changed, then it resolves at once',
      input: { before: ['type-checkbox'], after: [] },
      output: true,
    },
    {
      name: 'given a keystroke, then it waits before 3 seconds',
      input: { before: ['type'], after: [2999] },
      output: false,
    },
    {
      name: 'given a keystroke, then 3 seconds without another resolves it',
      input: { before: ['type'], after: [3000] },
      output: true,
    },
    {
      name: 'given a second keystroke, then the 3 seconds start again',
      input: { before: ['type'], after: [2000, 'type', 2999] },
      output: false,
    },
    {
      name: 'given a keystroke, then the field losing focus resolves it',
      input: { before: ['type'], after: ['blur'] },
      output: true,
    },
    {
      name: 'given a keystroke, then focus on another element resolves it',
      input: { before: ['type'], after: ['focus-other'] },
      output: true,
    },
    {
      name: 'given a keystroke, then hiding the document resolves it',
      input: { before: ['type'], after: ['hide'] },
      output: true,
    },
    {
      name: 'given typing that never stops, then it keeps waiting',
      input: { before: ['type'], after: [2000, 'type', 2000, 'type', 2000, 'type', 2000] },
      output: false,
    },
    {
      name: 'given the pause already passed, then a later caller resolves at once',
      input: { before: ['type', 3000], after: [] },
      output: true,
    },
  ] as { name: string; input: { before: Step[]; after: Step[] }; output: boolean }[])(
    '$name',
    async ({ input, output }) => {
      // given
      for (const step of input.before) await run(step);
      // when
      let resolved = false;
      void pause.idle().then(() => (resolved = true));
      await run(0);
      for (const step of input.after) await run(step);
      // then
      expect(resolved).toBe(output);
    },
  );

  it.each([{ name: 'given two waiters, when the pause comes, then both resolve together' }])('$name', async () => {
    // given
    await run('type');
    const resolved: number[] = [];
    void pause.idle().then(() => resolved.push(1));
    void pause.idle().then(() => resolved.push(2));
    // when
    await run(3000);
    // then
    expect(resolved).toEqual([1, 2]);
  });
});
