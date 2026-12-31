// Table-driven spec for AppUpdate (data-model §UpdateState, contracts/pwa-and-update.md §Update
// contract, SC-003 to SC-005). SwUpdate is replaced by FakeSwUpdate, the reload by a spy, and time
// by vi.useFakeTimers so the 5 s check window (SC-004) is exercised.
import { WritableSignal, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { SwUpdate } from '@angular/service-worker';
import {
  FakeAuth,
  FakeConnectivity,
  FakeSwUpdate,
  FakeTypingPause,
  FakeUnsavedSource,
} from '@sspc/testing/fakes';
import { APP_BUILD_INFO } from './app-version';
import { Auth } from './auth/auth';
import { Connectivity } from './connectivity';
import { TypingPause } from './typing-pause';
import { UnsavedWork } from './unsaved-work';
import { AppUpdate, CHECK_INTERVAL_MS, RELOAD_PAGE, UpdateState } from './app-update';

declare function setImmediate(callback: () => void): void;

type Action = 'tap' | 'confirm' | 'dismiss' | 'versionReady' | 'installFailed' | 'unrecoverable';

interface Setup {
  swUpdate: FakeSwUpdate;
  reload: ReturnType<typeof vi.fn>;
  update: AppUpdate;
  dirty: WritableSignal<boolean>;
}

function setup(options: { unsaved?: boolean; enabled?: boolean; activateResult?: 'resolve' | 'reject' } = {}): Setup {
  const swUpdate = new FakeSwUpdate();
  if (options.enabled === false) (swUpdate as { isEnabled: boolean }).isEnabled = false;
  if (options.activateResult) swUpdate.activateResult = options.activateResult;
  const reload = vi.fn();
  const dirty = signal(options.unsaved ?? false);
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    providers: [
      { provide: SwUpdate, useValue: swUpdate },
      { provide: RELOAD_PAGE, useValue: reload },
      { provide: Auth, useValue: new FakeAuth() },
    ],
  });
  // A dirty source is registered as the input of the editor would be (A-004).
  TestBed.runInInjectionContext(() => TestBed.inject(UnsavedWork).track(dirty));
  const update = TestBed.inject(AppUpdate);
  return { swUpdate, reload, update, dirty };
}

function act(s: Setup, action: Action): void {
  switch (action) {
    case 'tap':
      s.update.tap();
      break;
    case 'confirm':
      s.update.confirm();
      break;
    case 'dismiss':
      s.update.dismiss();
      break;
    case 'versionReady':
      s.swUpdate.emitVersionReady();
      break;
    case 'installFailed':
      s.swUpdate.versionUpdates.next({ type: 'VERSION_INSTALLATION_FAILED' } as never);
      break;
    case 'unrecoverable':
      s.swUpdate.emitUnrecoverable();
      break;
  }
}

describe('AppUpdate', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it.each([
    {
      name: 'given idle, when a new version is ready, then the state is ready',
      input: { unsaved: false, from: 'idle' as UpdateState, actions: ['versionReady'] as Action[] },
      output: 'ready' as UpdateState,
    },
    {
      name: 'given idle, when the installation of a version fails, then the state stays idle',
      input: { unsaved: false, from: 'idle' as UpdateState, actions: ['installFailed'] as Action[] },
      output: 'idle' as UpdateState,
    },
    {
      name: 'given ready, when a newer version becomes ready, then the state stays ready',
      input: { unsaved: false, from: 'ready' as UpdateState, actions: ['versionReady', 'versionReady'] as Action[] },
      output: 'ready' as UpdateState,
    },
    {
      name: 'given ready and no unsaved text, when Atualizar is tapped, then the state is applying',
      input: { unsaved: false, from: 'ready' as UpdateState, actions: ['versionReady', 'tap'] as Action[] },
      output: 'applying' as UpdateState,
    },
    {
      name: 'given ready and unsaved text, when Atualizar is tapped, then the state is confirming',
      input: { unsaved: true, from: 'ready' as UpdateState, actions: ['versionReady', 'tap'] as Action[] },
      output: 'confirming' as UpdateState,
    },
    {
      name: 'given confirming, when Agora não is chosen, then the state is ready',
      input: { unsaved: true, from: 'ready' as UpdateState, actions: ['versionReady', 'tap', 'dismiss'] as Action[] },
      output: 'ready' as UpdateState,
    },
    {
      name: 'given confirming, when Atualizar agora is chosen, then the state is applying',
      input: { unsaved: true, from: 'ready' as UpdateState, actions: ['versionReady', 'tap', 'confirm'] as Action[] },
      output: 'applying' as UpdateState,
    },
    {
      name: 'given the service worker reports an unrecoverable state, when events arrive, then the state is failed',
      input: {
        unsaved: false,
        from: 'idle' as UpdateState,
        actions: ['unrecoverable'] as Action[],
      },
      output: 'failed' as UpdateState,
    },
    {
      name: 'given failed, when Tentar de novo is tapped with no unsaved text, then the state is applying',
      input: { unsaved: false, from: 'failed' as UpdateState, actions: ['unrecoverable', 'tap'] as Action[] },
      output: 'applying' as UpdateState,
    },
    {
      name: 'given idle, when Atualizar is tapped, then nothing changes',
      input: { unsaved: false, from: 'idle' as UpdateState, actions: ['tap'] as Action[] },
      output: 'idle' as UpdateState,
    },
  ])('$name', ({ input, output }) => {
    // given
    const s = setup({ unsaved: input.unsaved });
    // when
    input.actions.forEach((action) => act(s, action));
    // then
    expect(s.update.state()).toBe(output);
  });

  it.each([
    {
      name: 'given unsaved text, when Atualizar is tapped, then nothing is activated before the person confirms',
      input: { unsaved: true },
      output: 0,
    },
  ])('$name', ({ input, output }) => {
    // given
    const s = setup(input);
    s.swUpdate.emitVersionReady();
    // when
    s.update.tap();
    // then
    expect(s.swUpdate.activateCount).toBe(output);
  });

  it.each([
    {
      name: 'given no unsaved text, when Atualizar is tapped, then the page reloads once the update is activated',
      input: { unsaved: false },
      output: { activations: 1, reloads: 1 },
    },
  ])('$name', async ({ input, output }) => {
    // given
    const s = setup(input);
    s.swUpdate.emitVersionReady();
    // when
    s.update.tap();
    await vi.runAllTimersAsync();
    // then
    expect(s.swUpdate.activateCount).toBe(output.activations);
    expect(s.reload).toHaveBeenCalledTimes(output.reloads);
  });

  it.each([
    {
      name: 'given applying, when activateUpdate rejects, then the state is failed and the page does not reload',
      input: { unsaved: false, activateResult: 'reject' as const },
      output: { state: 'failed', reloads: 0 },
    },
  ])('$name', async ({ input, output }) => {
    // given
    const s = setup(input);
    s.swUpdate.emitVersionReady();
    // when
    s.update.tap();
    await vi.runAllTimersAsync();
    // then
    expect(s.update.state()).toBe(output.state);
    expect(s.reload).toHaveBeenCalledTimes(output.reloads);
  });

  it.each([
    {
      name: 'given two newer versions, when Atualizar is tapped, then one activation lands on the latest one',
      input: 2,
      output: 1,
    },
  ])('$name', async ({ input, output }) => {
    // given
    const s = setup({ unsaved: false });
    for (let i = 0; i < input; i += 1) s.swUpdate.emitVersionReady();
    // when
    s.update.tap();
    await vi.runAllTimersAsync();
    // then
    expect(s.swUpdate.activateCount).toBe(output);
  });

  it.each([
    {
      name: 'given an offline device, when Atualizar is tapped, then the update applies as it does online',
      input: false,
      output: 1,
    },
  ])('$name', async ({ input, output }) => {
    // given
    Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => input });
    const s = setup({ unsaved: false });
    s.swUpdate.emitVersionReady();
    // when
    s.update.tap();
    await vi.runAllTimersAsync();
    // then
    expect(s.reload).toHaveBeenCalledTimes(output);
    Reflect.deleteProperty(navigator, 'onLine');
  });

  it.each([
    {
      name: 'given the service worker is disabled, when events arrive, then no check runs and a version event is ignored',
      input: { enabled: false, action: 'versionReady' as Action },
      output: { checks: 0, state: 'idle' as UpdateState },
    },
    {
      name: 'given the app starts, when events arrive, then one check runs at start',
      input: { enabled: true, action: null },
      output: { checks: 1, state: 'idle' as UpdateState },
    },
  ])('$name', ({ input: { enabled, action }, output: { checks, state } }) => {
    // given / when
    const s = setup({ enabled });
    if (action) act(s, action);
    // then
    expect(s.swUpdate.checkCount).toBe(checks);
    expect(s.update.state()).toBe(state);
  });

  it.each([
    {
      name: 'given a check ran 1 s ago, when the app becomes visible, then the check waits for the window and runs within 5 s',
      input: { elapsed: 1_000, early: 3_999 },
      output: { before: 1, after: 2 },
    },
  ])('$name', ({ input, output }) => {
    // given
    const s = setup();
    Object.defineProperty(document, 'visibilityState', {
      configurable: true,
      get: () => 'visible',
    });
    vi.advanceTimersByTime(input.elapsed);
    // when
    document.dispatchEvent(new Event('visibilitychange'));
    // then
    expect(s.swUpdate.checkCount).toBe(output.before);
    vi.advanceTimersByTime(input.early);
    expect(s.swUpdate.checkCount).toBe(output.before);
    vi.advanceTimersByTime(1);
    expect(s.swUpdate.checkCount).toBe(output.after);
  });

  it.each([
    {
      name: 'given a newer version and a check 1 s ago, when the app becomes visible, then the notice appears within 5 s',
      input: [1_000, 4_000],
      output: 'ready',
    },
  ])('$name', ({ input, output }) => {
    // given
    const s = setup();
    Object.defineProperty(document, 'visibilityState', {
      configurable: true,
      get: () => 'visible',
    });
    vi.advanceTimersByTime(input[0]);
    // when
    document.dispatchEvent(new Event('visibilitychange'));
    vi.advanceTimersByTime(input[1]);
    s.swUpdate.emitVersionReady();
    // then
    expect(s.update.state()).toBe(output);
  });

  it.each([
    {
      name: 'given a closed window, when several triggers arrive inside it, then one deferred check runs',
      input: [1_000, 500],
      output: 2,
    },
  ])('$name', ({ input, output }) => {
    // given
    const s = setup();
    Object.defineProperty(document, 'visibilityState', {
      configurable: true,
      get: () => 'visible',
    });
    vi.advanceTimersByTime(input[0]);
    // when
    document.dispatchEvent(new Event('visibilitychange'));
    vi.advanceTimersByTime(input[1]);
    window.dispatchEvent(new Event('online'));
    document.dispatchEvent(new Event('visibilitychange'));
    vi.advanceTimersByTime(10_000);
    // then
    expect(s.swUpdate.checkCount).toBe(output);
  });

  it.each([
    {
      name: 'given the last check was 5 s ago, when the app becomes visible, then a check runs at once',
      input: CHECK_INTERVAL_MS,
      output: 2,
    },
  ])('$name', ({ input, output }) => {
    // given
    const s = setup();
    Object.defineProperty(document, 'visibilityState', {
      configurable: true,
      get: () => 'visible',
    });
    vi.advanceTimersByTime(input);
    // when
    document.dispatchEvent(new Event('visibilitychange'));
    // then
    expect(s.swUpdate.checkCount).toBe(output);
  });

  it.each([
    {
      name: 'given the last check was over 5 s ago, when the device comes online, then a check runs at once',
      input: CHECK_INTERVAL_MS + 1_000,
      output: 2,
    },
  ])('$name', ({ input, output }) => {
    // given
    const s = setup();
    vi.advanceTimersByTime(input);
    // when
    window.dispatchEvent(new Event('online'));
    // then
    expect(s.swUpdate.checkCount).toBe(output);
  });
});

// The forced update after a `426` (FR-028 to FR-032, research R-07), and the save before the
// optional one applies.
describe('AppUpdate with typed text', () => {
  const KEY = 'sspc.update.attempt';
  const WINDOW = 10 * 60_000;
  let swUpdate: FakeSwUpdate;
  let auth: FakeAuth;
  let pause: FakeTypingPause;
  let connectivity: FakeConnectivity;
  let reload: ReturnType<typeof vi.fn>;

  function make(options: { enabled?: boolean; version?: string } = {}): AppUpdate {
    if (options.enabled === false) (swUpdate as { isEnabled: boolean }).isEnabled = false;
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        { provide: SwUpdate, useValue: swUpdate },
        { provide: RELOAD_PAGE, useValue: reload },
        { provide: Auth, useValue: auth },
        { provide: TypingPause, useValue: pause },
        { provide: Connectivity, useValue: connectivity },
        { provide: APP_BUILD_INFO, useValue: { version: options.version ?? '1.0.0' } },
      ],
    });
    return TestBed.inject(AppUpdate);
  }

  const source = (result: 'resolve' | 'reject' | 'absent') => {
    const made = new FakeUnsavedSource(result);
    TestBed.runInInjectionContext(() => TestBed.inject(UnsavedWork).register(made));
    return made;
  };
  // Lets the flow run, ending every typing pause it meets.
  const run = async () => {
    for (let i = 0; i < 8; i += 1) {
      pause.resolve();
      await vi.advanceTimersByTimeAsync(0);
    }
  };
  const record = () => JSON.parse(localStorage.getItem(KEY) ?? 'null');

  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(1_000_000);
    localStorage.clear();
    swUpdate = new FakeSwUpdate();
    auth = new FakeAuth();
    pause = new FakeTypingPause();
    connectivity = new FakeConnectivity();
    reload = vi.fn();
  });

  afterEach(() => {
    TestBed.resetTestingModule();
    vi.restoreAllMocks();
    localStorage.clear();
    vi.useRealTimers();
  });

  describe('optional update', () => {
    async function confirmed(result: 'resolve' | 'reject' | 'absent') {
      const update = make();
      const text = source(result);
      swUpdate.emitVersionReady();
      update.tap();
      update.confirm();
      await run();
      return { update, text };
    }

    it.each([
      {
        name: 'given a source that can save, when the update is confirmed, then it saves before reloading',
        input: 'resolve' as const,
        output: { dirty: false, reloads: 1 },
      },
    ])('$name', async ({ input, output }) => {
      // given / when
      const { text } = await confirmed(input);
      // then
      expect(text.dirty()).toBe(output.dirty);
      expect(reload).toHaveBeenCalledTimes(output.reloads);
    });

    it.each([
      {
        name: 'given a source with no save routine, when the update is confirmed, then it applies',
        input: 'absent' as const,
        output: 1,
      },
    ])('$name', async ({ input, output }) => {
      // given / when
      await confirmed(input);
      // then
      expect(reload).toHaveBeenCalledTimes(output);
    });

    it.each([
      {
        name: 'given a failed save, when the update is confirmed, then nothing reloads until a tap asks and saves again',
        input: 'reject' as const,
        output: { state: 'ready', again: 'confirming', reloads: 1 },
      },
    ])('$name', async ({ input, output }) => {
      // given / when
      const { update, text } = await confirmed(input);
      // then
      expect(update.state()).toBe(output.state);
      expect(update.saveBlocked()).toBe(true);
      expect(swUpdate.activateCount).toBe(0);
      expect(reload).not.toHaveBeenCalled();
      // when
      update.tap();
      // then
      expect(update.saveBlocked()).toBe(false);
      expect(update.state()).toBe(output.again);
      // and confirming saves again
      text.flushResult = 'resolve';
      update.confirm();
      await run();
      expect(reload).toHaveBeenCalledTimes(output.reloads);
    });

    it.each([
      {
        name: 'given a failed save and then no unsaved text, when Atualizar is tapped, then it applies at once',
        input: 'reject' as const,
        output: 1,
      },
    ])('$name', async ({ input, output }) => {
      // given
      const { update, text } = await confirmed(input);
      text.dirty.set(false);
      // when
      update.tap();
      await run();
      // then
      expect(reload).toHaveBeenCalledTimes(output);
    });
  });

  describe('a 426 while an optional activation is outstanding', () => {
    // The optional activation that settles only when the test says so.
    async function activating() {
      const update = make();
      let finish = () => undefined as void;
      const activate = vi
        .spyOn(swUpdate, 'activateUpdate')
        .mockImplementationOnce(() => new Promise((resolve) => (finish = () => resolve(true))));
      swUpdate.emitVersionReady();
      update.tap();
      return { update, activate, finish: () => finish() };
    }

    it.each([
      { name: 'given text typed during the activation', input: 'resolve' as const, output: 1 },
      { name: 'given a save that fails at first', input: 'reject' as const, output: 1 },
    ])(
      '$name, when a 426 arrives, then the app restarts once and only after the save',
      async ({ input, output }) => {
        // given
        const { update, finish } = await activating();
        const text = source(input);
        swUpdate.checkResult = true;
        void update.forceUpdate();
        // when
        finish();
        await vi.advanceTimersByTimeAsync(0);
        // then
        expect(reload).not.toHaveBeenCalled();
        // when
        await run();
        if (input === 'reject') {
          expect(update.saveBlocked()).toBe(true);
          expect(reload).not.toHaveBeenCalled();
          text.flushResult = 'resolve';
          update.retryForcedUpdate();
          await run();
        }
        // then
        expect(text.dirty()).toBe(false);
        expect(reload).toHaveBeenCalledTimes(output);
      },
    );
  });

  it.each([
    { name: 'given nothing stored', input: null, output: 'failed' },
    { name: 'given an older record stored', input: { version: '0.9.0', at: 1 }, output: 'failed' },
  ])(
    'given writes are refused and $name, when the check fails, then the latest attempt still counts',
    async ({ input, output }) => {
      // given
      if (input) localStorage.setItem(KEY, JSON.stringify(input));
      vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
        throw new Error('refused');
      });
      swUpdate.checkResult = 'unreachable';
      const update = make();
      void update.forceUpdate();
      await run();
      expect(swUpdate.checkCount).toBeGreaterThan(0);
      const checks = swUpdate.checkCount;
      // when
      void update.forceUpdate();
      window.dispatchEvent(new Event('online'));
      await run();
      // then
      // Neither the second `426` nor the reconnect starts another attempt.
      expect(swUpdate.checkCount).toBe(checks);
      expect(update.state()).toBe(output);
      expect(swUpdate.activateCount).toBe(0);
    },
  );

  it.each([
    {
      name: 'given a running app, when a 426 arrives, then the update is announced and the session end held at once',
      input: 1,
      output: { state: 'forcing', holds: 1 },
    },
  ])('$name', ({ input, output }) => {
    // given
    const update = make();
    // when
    for (let i = 0; i < input; i += 1) void update.forceUpdate();
    // then
    expect(update.state()).toBe(output.state);
    expect(update.forcing()).toBe(true);
    expect(update.forced()).toBe(true);
    expect(auth.holds).toBe(output.holds);
    expect(reload).not.toHaveBeenCalled();
  });

  it.each([
    {
      name: 'given someone typing, when a 426 arrives, then nothing starts until the pause and the save',
      input: 30_000,
      output: 1,
    },
  ])('$name', async ({ input, output }) => {
    // given
    const update = make();
    const text = source('resolve');
    const before = swUpdate.checkCount;
    // when
    void update.forceUpdate();
    await vi.advanceTimersByTimeAsync(input);
    // then
    expect(swUpdate.checkCount).toBe(before);
    expect(text.dirty()).toBe(true);
    // when the pause comes
    await run();
    // then
    expect(text.dirty()).toBe(false);
    expect(reload).toHaveBeenCalledTimes(output);
    expect(auth.releases).toBe(0);
  });

  it.each([
    {
      name: 'given a download under way, when text is typed, then it is saved before the restart',
      input: 'resolve' as const,
      output: { dirty: false, reloads: 1 },
    },
  ])('$name', async ({ input, output }) => {
    // given
    const update = make();
    swUpdate.checkResult = 'hang';
    void update.forceUpdate();
    await run();
    const text = source(input);
    // when
    swUpdate.finishCheck(true);
    await run();
    // then
    expect(text.dirty()).toBe(output.dirty);
    expect(reload).toHaveBeenCalledTimes(output.reloads);
  });

  it.each([
    {
      name: 'given several 426 answers, when they arrive together and during the run, then one update runs',
      input: 2,
      output: { holds: 1, activations: 1, reloads: 1 },
    },
  ])('$name', async ({ input, output }) => {
    // given
    const update = make();
    // when
    for (let i = 0; i < input; i += 1) void update.forceUpdate();
    await run();
    void update.forceUpdate();
    await run();
    // then
    expect(auth.holds).toBe(output.holds);
    expect(swUpdate.activateCount).toBe(output.activations);
    expect(reload).toHaveBeenCalledTimes(output.reloads);
  });

  it.each([
    {
      name: 'given a newer build, when the update runs, then the record precedes the fetch and the reload',
      input: 'hang' as const,
      output: { version: '1.0.0', at: 1_000_000, awaitingGatedResponse: false },
    },
  ])('$name', async ({ input, output }) => {
    // given
    const update = make();
    swUpdate.checkResult = input;
    // when
    void update.forceUpdate();
    await run();
    // then
    expect(record()).toEqual(output);
    reload.mockImplementation(() => expect(record().awaitingGatedResponse).toBe(true));
    swUpdate.finishCheck(true);
    await run();
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it.each([
    {
      name: 'given a build already downloaded, when the update runs, then it is applied without a new download',
      input: false,
      output: 1,
    },
  ])('$name', async ({ input, output }) => {
    // given
    const update = make();
    swUpdate.emitVersionReady();
    swUpdate.checkResult = input;
    // when
    void update.forceUpdate();
    await run();
    // then
    expect(reload).toHaveBeenCalledTimes(output);
  });

  it.each([
    { name: 'given no newer build', input: false as const, output: 'failed-no-newer' },
    {
      name: 'given a download the worker gave up on',
      input: 'unreachable' as const,
      output: 'failed',
    },
    { name: 'given a rejected check', input: 'reject' as const, output: 'failed' },
  ])(
    '$name, when a 426 arrives, then the state is $output with no reload',
    async ({ input, output }) => {
      // given
      const update = make();
      swUpdate.checkResult = input;
      // when
      void update.forceUpdate();
      await run();
      // then
      expect(update.state()).toBe(output);
      expect(update.forcing()).toBe(false);
      expect(auth.releases).toBe(1);
      expect(reload).not.toHaveBeenCalled();
    },
  );

  it.each([
    {
      name: 'given a failing activation, when the update runs, then the state is failed',
      input: 'reject' as const,
      output: { state: 'failed', reloads: 0 },
    },
  ])('$name', async ({ input, output }) => {
    // given
    const update = make();
    swUpdate.activateResult = input;
    // when
    void update.forceUpdate();
    await run();
    // then
    expect(update.state()).toBe(output.state);
    expect(reload).toHaveBeenCalledTimes(output.reloads);
  });

  it.each([
    {
      name: 'given a download with no answer, when 45 seconds pass, then it fails and a late result never reloads',
      input: 45_000,
      output: { state: 'failed', activations: 0 },
    },
  ])('$name', async ({ input, output }) => {
    // given
    const update = make();
    swUpdate.checkResult = 'hang';
    void update.forceUpdate();
    await run();
    // when
    await vi.advanceTimersByTimeAsync(input);
    // then
    expect(update.state()).toBe(output.state);
    swUpdate.finishCheck(true);
    await run();
    expect(swUpdate.activateCount).toBe(output.activations);
    expect(reload).not.toHaveBeenCalled();
  });

  it.each([
    {
      name: 'given an offline device, when a 426 arrives, then nothing is fetched and reconnecting retries',
      input: false,
      output: { state: 'failed', reloads: 1 },
    },
  ])('$name', async ({ input, output }) => {
    // given
    const update = make();
    connectivity.setOnline(input);
    void update.forceUpdate();
    await run();
    expect(update.state()).toBe(output.state);
    expect(record()).toBeNull();
    // when
    connectivity.setOnline(!input);
    window.dispatchEvent(new Event('online'));
    await run();
    // then
    expect(reload).toHaveBeenCalledTimes(output.reloads);
  });

  it.each([
    { name: 'given the device is online at the end of the window', input: true, output: 1 },
    { name: 'given the device is offline at the end of the window', input: false, output: 0 },
  ])(
    '$name, when a 426 arrives, then the one scheduled retry reloads $output times',
    async ({ input, output }) => {
      // given a failed download
      const update = make();
      swUpdate.checkResult = 'unreachable';
      void update.forceUpdate();
      await run();
      swUpdate.checkResult = true;
      const checks = swUpdate.checkCount;
      // when it reconnects twice inside the window
      for (let i = 0; i < 2; i += 1) {
        await vi.advanceTimersByTimeAsync(60_000);
        window.dispatchEvent(new Event('online'));
        await run();
      }
      // then nothing starts
      expect(swUpdate.checkCount).toBeLessThanOrEqual(checks + 2);
      expect(swUpdate.activateCount).toBe(0);
      expect(update.state()).toBe('failed');
      // when the window ends
      connectivity.setOnline(input);
      await vi.advanceTimersByTimeAsync(WINDOW - 120_000);
      await run();
      // then
      expect(reload).toHaveBeenCalledTimes(output);
      expect(swUpdate.activateCount).toBe(output);
    },
  );

  it.each([
    { name: 'given a recent attempt of this version', input: '1.0.0', output: 0 },
    { name: 'given a recent attempt of another version', input: '0.9.0', output: 1 },
  ])(
    '$name, when a 426 arrives, then $output automatic attempt runs',
    async ({ input, output }) => {
      // given
      localStorage.setItem(
        KEY,
        JSON.stringify({ version: input, at: 999_000, awaitingGatedResponse: false }),
      );
      const update = make();
      // when
      void update.forceUpdate();
      await run();
      // then
      expect(reload).toHaveBeenCalledTimes(output);
    },
  );

  it.each([
    {
      name: 'given an old attempt of this version, when a 426 arrives, then it tries again',
      input: { version: '1.0.0', at: 1_000_000 - WINDOW, awaitingGatedResponse: false },
      output: 1,
    },
  ])('$name', async ({ input, output }) => {
    // given
    localStorage.setItem(KEY, JSON.stringify(input));
    const update = make();
    // when
    void update.forceUpdate();
    await run();
    // then
    expect(reload).toHaveBeenCalledTimes(output);
  });

  it.each([
    {
      name: 'given a reload that is still refused, when more 426 answers arrive, then attempts stop until a manual retry',
      input: { version: '0.9.0', at: 999_000, awaitingGatedResponse: true },
      output: {
        state: 'failed-no-newer',
        record: { version: '1.0.0', at: 1_000_000, awaitingGatedResponse: false, stopped: true },
        reloads: 1,
      },
    },
  ])('$name', async ({ input, output }) => {
    // given the record the previous version left
    localStorage.setItem(KEY, JSON.stringify(input));
    const update = make();
    // when
    void update.forceUpdate();
    await run();
    // then
    expect(update.state()).toBe(output.state);
    expect(reload).not.toHaveBeenCalled();
    expect(record()).toEqual(output.record);
    // and not even after the window
    await vi.advanceTimersByTimeAsync(WINDOW * 2);
    window.dispatchEvent(new Event('online'));
    void update.forceUpdate();
    await run();
    expect(reload).not.toHaveBeenCalled();
    // when
    update.retryForcedUpdate();
    await run();
    // then
    expect(reload).toHaveBeenCalledTimes(output.reloads);
  });

  it.each([
    {
      name: 'given a stop after a refused reload, when the app is reopened after the window, then only a retry by hand updates',
      input: { version: '0.9.0', at: 999_000, awaitingGatedResponse: true },
      output: { state: 'failed-no-newer', automatic: 0, manual: 1 },
    },
  ])('$name', async ({ input, output }) => {
    // given a launch that stopped
    localStorage.setItem(KEY, JSON.stringify(input));
    void make().forceUpdate();
    await run();
    await vi.advanceTimersByTimeAsync(WINDOW * 2);
    // when
    const reopened = make();
    void reopened.forceUpdate();
    await run();
    window.dispatchEvent(new Event('online'));
    await run();
    // then
    expect(reopened.state()).toBe(output.state);
    expect(reload).toHaveBeenCalledTimes(output.automatic);
    // when
    reopened.retryForcedUpdate();
    await run();
    // then
    expect(reload).toHaveBeenCalledTimes(output.manual);
  });

  it.each([
    {
      name: 'given a retry by hand whose download fails, when the window ends, then it is retried by itself',
      input: { version: '1.0.0', at: 999_000, awaitingGatedResponse: false, stopped: true },
      output: { state: 'failed', reloads: 1 },
    },
  ])('$name', async ({ input, output }) => {
    // given
    localStorage.setItem(KEY, JSON.stringify(input));
    const update = make();
    swUpdate.checkResult = 'unreachable';
    void update.forceUpdate();
    await run();
    update.retryForcedUpdate();
    await run();
    expect(update.state()).toBe(output.state);
    // when
    swUpdate.checkResult = true;
    void update.forceUpdate();
    await run();
    await vi.advanceTimersByTimeAsync(WINDOW);
    await run();
    // then
    expect(reload).toHaveBeenCalledTimes(output.reloads);
  });

  it.each([
    {
      name: 'given no newer build, when retried by hand, then one more attempt runs',
      input: [false, true],
      output: { holds: 2, reloads: 1 },
    },
  ])('$name', async ({ input, output }) => {
    // given
    const update = make();
    swUpdate.checkResult = input[0];
    void update.forceUpdate();
    await run();
    // when
    swUpdate.checkResult = input[1];
    update.retryForcedUpdate();
    expect(update.state()).toBe('forcing');
    await run();
    // then
    expect(auth.holds).toBe(output.holds);
    expect(reload).toHaveBeenCalledTimes(output.reloads);
  });

  it.each([
    {
      name: 'given a reload awaiting the server, when a gated answer arrives, then the pending check is cleared',
      input: { version: '0.9.0', at: 999_000, awaitingGatedResponse: true },
      output: { version: '0.9.0', at: 999_000, awaitingGatedResponse: false },
    },
  ])('$name', async ({ input, output }) => {
    // given
    localStorage.setItem(KEY, JSON.stringify(input));
    const update = make();
    // when
    update.gateAnswered();
    // then
    expect(record()).toEqual(output);
  });

  it.each([
    {
      name: 'given no service worker, when the update is retried by hand, then it reloads after the save',
      input: { enabled: false },
      output: { state: 'failed', reloads: 1 },
    },
  ])('$name', async ({ input, output }) => {
    // given
    const update = make(input);
    const text = source('resolve');
    // when
    void update.forceUpdate();
    await run();
    // then
    expect(update.state()).toBe(output.state);
    expect(text.dirty()).toBe(false);
    await vi.advanceTimersByTimeAsync(WINDOW * 2);
    window.dispatchEvent(new Event('online'));
    await run();
    expect(reload).not.toHaveBeenCalled();
    // when
    text.dirty.set(true);
    update.retryForcedUpdate();
    await run();
    // then
    expect(text.dirty()).toBe(false);
    expect(reload).toHaveBeenCalledTimes(output.reloads);
    expect(record().awaitingGatedResponse).toBe(true);
  });

  it.each([
    { name: 'given a save that fails', input: 'reject' as const, output: 'forcing' },
    { name: 'given a source with no save routine', input: 'absent' as const, output: 'forcing' },
  ])(
    '$name, when a 426 arrives, then the update waits until a retry can save',
    async ({ input, output }) => {
      // given
      const update = make();
      const text = source(input);
      // when
      void update.forceUpdate();
      await run();
      // then
      expect(update.saveBlocked()).toBe(true);
      expect(update.state()).toBe(output);
      expect(swUpdate.activateCount).toBe(0);
      expect(auth.releases).toBe(0);
      // when
      text.dirty.set(false);
      update.retryForcedUpdate();
      await run();
      // then
      expect(update.saveBlocked()).toBe(false);
      expect(reload).toHaveBeenCalledTimes(1);
    },
  );

  it.each([
    {
      name: 'given a logout already sent, when a 426 arrives, then it settles before anything restarts',
      input: true,
      output: 1,
    },
  ])('$name', async ({ input, output }) => {
    // given
    const update = make();
    auth.pendingSignOut = input;
    // when
    void update.forceUpdate();
    await run();
    // then
    expect(reload).not.toHaveBeenCalled();
    auth.pendingSignOut = !input;
    auth.finishSettle();
    await run();
    expect(reload).toHaveBeenCalledTimes(output);
  });
});

describe('AppUpdate when text is typed while the version is activated', () => {
  afterEach(() => TestBed.resetTestingModule());

  const settle = async () => {
    for (let i = 0; i < 20; i += 1) await new Promise<void>((resolve) => setImmediate(resolve));
  };

  it.each([
    {
      name: 'given a late edit that can be saved, when activation ends, then it is saved and the page reloads',
      input: { late: 'resolve' as const, warned: false, forced: false },
      output: { reloads: 1, state: 'applying' as UpdateState, blocked: false },
    },
    {
      name: 'given a late edit whose save fails, when activation ends, then the page is not reloaded',
      input: { late: 'reject' as const, warned: false, forced: false },
      output: { reloads: 0, state: 'ready' as UpdateState, blocked: true },
    },
    {
      name: 'given a late edit with no save routine, when activation ends, then the person is warned first',
      input: { late: 'absent' as const, warned: false, forced: false },
      output: { reloads: 0, state: 'confirming' as UpdateState, blocked: false },
    },
    {
      name: 'given an accepted warning, when activation ends, then the page reloads',
      input: { late: 'absent' as const, warned: true, forced: false },
      output: { reloads: 1, state: 'applying' as UpdateState, blocked: false },
    },
    {
      name: 'given a required update arriving meanwhile, when activation ends, then the optional one does not reload',
      input: { late: 'resolve' as const, warned: false, forced: true },
      output: { reloads: 0, state: 'applying' as UpdateState, blocked: false },
    },
  ])('$name', async ({ input, output }) => {
    // given
    const s = setup();
    let activated: () => void = () => undefined;
    vi.spyOn(s.swUpdate, 'activateUpdate').mockReturnValue(
      new Promise<boolean>((resolve) => (activated = () => resolve(true))),
    );
    const source = new FakeUnsavedSource(input.late);
    source.dirty.set(input.warned);
    TestBed.runInInjectionContext(() => TestBed.inject(UnsavedWork).register(source));
    s.swUpdate.emitVersionReady();
    s.update.tap();
    if (input.warned) s.update.confirm();
    await settle();
    // when
    source.dirty.set(true);
    if (input.forced) s.update.forced.set(true);
    activated();
    await settle();
    // then
    expect(s.reload).toHaveBeenCalledTimes(output.reloads);
    expect(s.update.state()).toBe(output.state);
    expect(s.update.saveBlocked()).toBe(output.blocked);
  });
});
