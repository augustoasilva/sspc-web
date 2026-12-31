// Table-driven spec for UnsavedWork (data-model §UnsavedWork, spec A-004). A source registers a
// dirty signal while it holds text the shell did not save, and unregisters when it is destroyed.
import { DestroyRef, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { useFakeDb } from '@sspc/testing/fake-db';
import { FakeUnsavedSource } from '@sspc/testing/fakes';
import { Outbox } from './db/outbox';
import { SSPC_DB, SspcDb } from './db/sspc-db';
import { UnsavedWork } from './unsaved-work';

// A DestroyRef whose callbacks the test runs by hand, as a component does on destroy.
function fakeDestroyRef(): DestroyRef & { destroy: () => void } {
  const callbacks: (() => void)[] = [];
  return {
    onDestroy: (fn: () => void) => callbacks.push(fn),
    destroy: () => callbacks.forEach((fn) => fn()),
  } as unknown as DestroyRef & { destroy: () => void };
}

describe('UnsavedWork', () => {
  beforeEach(() => TestBed.resetTestingModule());

  it.each([
    {
      name: 'given no source is registered, when asked, then hasUnsaved is false',
      input: { sources: [] as boolean[] },
      output: false,
    },
    {
      name: 'given one registered source is dirty, when asked, then hasUnsaved is true',
      input: { sources: [true] },
      output: true,
    },
    {
      name: 'given every registered source is clean, when asked, then hasUnsaved is false',
      input: { sources: [false, false] },
      output: false,
    },
    {
      name: 'given one of two sources is dirty, when asked, then hasUnsaved is true',
      input: { sources: [false, true] },
      output: true,
    },
  ])('$name', ({ input, output }) => {
    // given
    const work = TestBed.inject(UnsavedWork);
    for (const dirty of input.sources) {
      work.track(signal(dirty), fakeDestroyRef());
    }
    // when / then
    expect(work.hasUnsaved()).toBe(output);
  });

  it.each([
    {
      name: 'given a dirty source, when it is destroyed, then hasUnsaved becomes false',
      input: true,
      output: [true, false],
    },
  ])('$name', ({ input, output }) => {
    // given
    const work = TestBed.inject(UnsavedWork);
    const destroyRef = fakeDestroyRef();
    work.track(signal(input), destroyRef);
    expect(work.hasUnsaved()).toBe(output[0]);
    // when
    destroyRef.destroy();
    // then
    expect(work.hasUnsaved()).toBe(output[1]);
  });

  it.each([
    {
      name: 'given a dirty source, when its text is saved, then hasUnsaved becomes false',
      input: [true, false],
      output: false,
    },
  ])('$name', ({ input, output }) => {
    // given
    const work = TestBed.inject(UnsavedWork);
    const dirty = signal(input[0]);
    work.track(dirty, fakeDestroyRef());
    // when
    dirty.set(input[1]);
    // then
    expect(work.hasUnsaved()).toBe(output);
  });
});

describe('UnsavedWork.flushAll', () => {
  beforeEach(() => TestBed.resetTestingModule());

  it.each([
    {
      name: 'given a dirty source with no save routine, when flushing, then it is blocked',
      input: 'absent' as const,
      output: { reasons: ['no-save-routine'], dirty: true },
    },
    {
      name: 'given a routine that fails, when flushing, then it is blocked and the text is untouched',
      input: 'reject' as const,
      output: { reasons: ['save-failed'], dirty: true },
    },
    {
      name: 'given a routine that succeeds, when flushing, then nothing is blocked',
      input: 'resolve' as const,
      output: { reasons: [] as string[], dirty: false },
    },
  ])('$name', async ({ input, output }) => {
    // given
    const work = TestBed.inject(UnsavedWork);
    const source = new FakeUnsavedSource(input);
    work.register(source, fakeDestroyRef());
    // when
    const blocked = await work.flushAll();
    // then
    expect(blocked.map((entry) => entry.reason)).toEqual(output.reasons);
    expect(source.dirty()).toBe(output.dirty);
  });

  it.each([
    {
      name: 'given a routine that leaves the source dirty, when flushing, then it is blocked',
      input: true,
      output: 'save-failed',
    },
  ])('$name', async ({ input, output }) => {
    // given
    const work = TestBed.inject(UnsavedWork);
    const source = { dirty: signal(input), flush: () => Promise.resolve() };
    work.register(source, fakeDestroyRef());
    // when
    const blocked = await work.flushAll();
    // then
    expect(blocked).toEqual([{ source, reason: output }]);
  });
});

describe('UnsavedWork.hasUnsynced', () => {
  const db = useFakeDb((options) => new SspcDb(options));

  beforeEach(() => {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({ providers: [{ provide: SSPC_DB, useFactory: db }] });
  });

  it.each([
    {
      name: 'given a dirty field and no owner, when asked, then true',
      input: { dirty: true, owner: null as string | null, rowOwner: null as string | null },
      output: true,
    },
    {
      name: "given only another account's rows, when asked, then false",
      input: { dirty: false, owner: 'owner-a', rowOwner: 'owner-b' },
      output: false,
    },
    {
      name: 'given a row written after the owner was set, when asked, then it is counted',
      input: { dirty: false, owner: 'owner-a', rowOwner: 'owner-a' },
      output: true,
    },
    {
      name: 'given rows but no owner, when asked, then false',
      input: { dirty: false, owner: null, rowOwner: 'owner-a' },
      output: false,
    },
  ])('$name', async ({ input, output }) => {
    // given
    const work = TestBed.inject(UnsavedWork);
    work.track(signal(input.dirty), fakeDestroyRef());
    work.setOwner(input.owner);
    if (input.rowOwner) await db().outbox.add({ id: '1', ownerId: input.rowOwner });
    // when / then
    expect(await work.hasUnsynced()).toBe(output);
  });

  it.each([
    {
      name: 'given the account changes while counting, when the count returns, then the old count is discarded',
      input: 'owner-b' as string | null,
      output: false,
    },
    {
      name: 'given the session ends while counting, when the count returns, then the old count is discarded',
      input: null,
      output: false,
    },
  ])('$name', async ({ input, output }) => {
    // given
    let release: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => (release = resolve));
    const outbox = { countFor: (owner: string) => gate.then(() => (owner === 'owner-a' ? 3 : 0)) };
    TestBed.overrideProvider(Outbox, { useValue: outbox });
    const work = TestBed.inject(UnsavedWork);
    work.setOwner('owner-a');
    const result = work.hasUnsynced();
    // when
    work.setOwner(input);
    release();
    // then
    expect(await result).toBe(output);
  });
});
