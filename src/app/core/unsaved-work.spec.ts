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
      name: 'given no source is registered, then hasUnsaved is false',
      input: { sources: [] as boolean[] },
      output: false,
    },
    {
      name: 'given one registered source is dirty, then hasUnsaved is true',
      input: { sources: [true] },
      output: true,
    },
    {
      name: 'given every registered source is clean, then hasUnsaved is false',
      input: { sources: [false, false] },
      output: false,
    },
    {
      name: 'given one of two sources is dirty, then hasUnsaved is true',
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

  it.each([{ name: 'given a dirty source, when it is destroyed, then hasUnsaved becomes false' }])('$name', () => {
    // given
    const work = TestBed.inject(UnsavedWork);
    const destroyRef = fakeDestroyRef();
    work.track(signal(true), destroyRef);
    expect(work.hasUnsaved()).toBe(true);
    // when
    destroyRef.destroy();
    // then
    expect(work.hasUnsaved()).toBe(false);
  });

  it.each([{ name: 'given a source is dirty, when its text is saved, then hasUnsaved becomes false' }])('$name', () => {
    // given
    const work = TestBed.inject(UnsavedWork);
    const dirty = signal(true);
    work.track(dirty, fakeDestroyRef());
    // when
    dirty.set(false);
    // then
    expect(work.hasUnsaved()).toBe(false);
  });
});

describe('UnsavedWork.flushAll', () => {
  beforeEach(() => TestBed.resetTestingModule());

  it.each([
    {
      name: 'given a dirty source with no save routine, then it is blocked',
      input: 'absent' as const,
      output: { reasons: ['no-save-routine'], dirty: true },
    },
    {
      name: 'given a routine that fails, then it is blocked and the text is untouched',
      input: 'reject' as const,
      output: { reasons: ['save-failed'], dirty: true },
    },
    {
      name: 'given a routine that succeeds, then nothing is blocked',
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

  it.each([{ name: 'given a source still dirty after its routine, then it is blocked' }])('$name', async () => {
    // given
    const work = TestBed.inject(UnsavedWork);
    const source = { dirty: signal(true), flush: () => Promise.resolve() };
    work.register(source, fakeDestroyRef());
    // when
    const blocked = await work.flushAll();
    // then
    expect(blocked).toEqual([{ source, reason: 'save-failed' }]);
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
      name: 'given a dirty field and no owner, then true',
      input: { dirty: true, owner: null as string | null, rowOwner: null as string | null },
      output: true,
    },
    {
      name: "given only another account's rows, then false",
      input: { dirty: false, owner: 'owner-a', rowOwner: 'owner-b' },
      output: false,
    },
    {
      name: 'given a row written after the owner was set, then it is counted',
      input: { dirty: false, owner: 'owner-a', rowOwner: 'owner-a' },
      output: true,
    },
    {
      name: 'given rows but no owner, then false',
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
      name: 'given the account changes while counting, then the old count is discarded',
      input: 'owner-b' as string | null,
    },
    {
      name: 'given the session ends while counting, then the old count is discarded',
      input: null,
    },
  ])('$name', async ({ input }) => {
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
    expect(await result).toBe(false);
  });
});
