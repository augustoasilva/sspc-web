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
      name: 'given the service worker reports an unrecoverable state, then the state is failed',
      input: { unsaved: false, from: 'idle' as UpdateState, actions: ['unrecoverable'] as Action[] },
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

  it.each([{ name: 'given ready and unsaved text, when Atualizar is tapped, then activateUpdate is not called until the user confirms' }])('$name', () => {
    // given
    const s = setup({ unsaved: true });
    s.swUpdate.emitVersionReady();
    // when
    s.update.tap();
    // then
    expect(s.swUpdate.activateCount).toBe(0);
  });

  it.each([{ name: 'given ready with no unsaved text, when Atualizar is tapped, then the page reloads once the update is activated' }])('$name', async () => {
    // given
    const s = setup({ unsaved: false });
    s.swUpdate.emitVersionReady();
    // when
    s.update.tap();
    await vi.runAllTimersAsync();
    // then
    expect(s.swUpdate.activateCount).toBe(1);
    expect(s.reload).toHaveBeenCalledTimes(1);
  });

  it.each([{ name: 'given applying, when activateUpdate rejects, then the state is failed and the page does not reload' }])('$name', async () => {
    // given
    const s = setup({ unsaved: false, activateResult: 'reject' });
    s.swUpdate.emitVersionReady();
    // when
    s.update.tap();
    await vi.runAllTimersAsync();
    // then
    expect(s.update.state()).toBe('failed');
    expect(s.reload).not.toHaveBeenCalled();
  });

  it.each([{ name: 'given ready and a newer version arrives, then one activation lands on the latest version' }])('$name', async () => {
    // given
    const s = setup({ unsaved: false });
    s.swUpdate.emitVersionReady();
    s.swUpdate.emitVersionReady();
    // when
    s.update.tap();
    await vi.runAllTimersAsync();
    // then
    expect(s.swUpdate.activateCount).toBe(1);
  });

  it.each([{ name: 'given tapping while offline, when Atualizar is tapped, then the update applies as it does online' }])('$name', async () => {
    // given
    Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => false });
    const s = setup({ unsaved: false });
    s.swUpdate.emitVersionReady();
    // when
    s.update.tap();
    await vi.runAllTimersAsync();
    // then
    expect(s.reload).toHaveBeenCalledTimes(1);
    Reflect.deleteProperty(navigator, 'onLine');
  });

  it.each([
    {
      name: 'given the service worker is disabled, then no check runs and a version event is ignored',
      enabled: false,
      action: 'versionReady' as Action,
      checks: 0,
      state: 'idle' as UpdateState,
    },
    {
      name: 'given the app starts, then one check runs at start',
      enabled: true,
      action: null,
      checks: 1,
      state: 'idle' as UpdateState,
    },
  ])('$name', ({ enabled, action, checks, state }) => {
    // given / when
    const s = setup({ enabled });
    if (action) act(s, action);
    // then
    expect(s.swUpdate.checkCount).toBe(checks);
    expect(s.update.state()).toBe(state);
  });

  it.each([{ name: 'given a check ran 1 s ago, when the app becomes visible, then the check waits for the window and runs within 5 s of the trigger' }])('$name', () => {
    // given
    const s = setup();
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' });
    vi.advanceTimersByTime(1_000);
    // when
    document.dispatchEvent(new Event('visibilitychange'));
    // then
    expect(s.swUpdate.checkCount).toBe(1);
    vi.advanceTimersByTime(3_999);
    expect(s.swUpdate.checkCount).toBe(1);
    vi.advanceTimersByTime(1);
    expect(s.swUpdate.checkCount).toBe(2);
  });

  it.each([{ name: 'given a check ran 1 s ago and a newer version is deployed, when the app becomes visible, then the notice appears within 5 s of the trigger' }])('$name', () => {
    // given
    const s = setup();
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' });
    vi.advanceTimersByTime(1_000);
    // when
    document.dispatchEvent(new Event('visibilitychange'));
    vi.advanceTimersByTime(4_000);
    s.swUpdate.emitVersionReady();
    // then
    expect(s.update.state()).toBe('ready');
  });

  it.each([{ name: 'given several triggers inside the window, when they arrive, then one deferred check runs' }])('$name', () => {
    // given
    const s = setup();
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' });
    vi.advanceTimersByTime(1_000);
    // when
    document.dispatchEvent(new Event('visibilitychange'));
    vi.advanceTimersByTime(500);
    window.dispatchEvent(new Event('online'));
    document.dispatchEvent(new Event('visibilitychange'));
    vi.advanceTimersByTime(10_000);
    // then
    expect(s.swUpdate.checkCount).toBe(2);
  });

  it.each([{ name: 'given the last check was 5 s or more ago, when the app becomes visible, then a check runs at once' }])('$name', () => {
    // given
    const s = setup();
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' });
    vi.advanceTimersByTime(CHECK_INTERVAL_MS);
    // when
    document.dispatchEvent(new Event('visibilitychange'));
    // then
    expect(s.swUpdate.checkCount).toBe(2);
  });

  it.each([{ name: 'given the last check was 5 s or more ago, when the device comes online, then a check runs at once' }])('$name', () => {
    // given
    const s = setup();
    vi.advanceTimersByTime(CHECK_INTERVAL_MS + 1_000);
    // when
    window.dispatchEvent(new Event('online'));
    // then
    expect(s.swUpdate.checkCount).toBe(2);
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

    it.each([{ name: 'given a source that can save, when confirmed, then it saves before reloading' }])('$name', async () => {
      // given / when
      const { text } = await confirmed('resolve');
      // then
      expect(text.dirty()).toBe(false);
      expect(reload).toHaveBeenCalledTimes(1);
    });

    it.each([{ name: 'given a source with no save routine, when confirmed, then it applies' }])('$name', async () => {
      // given / when
      await confirmed('absent');
      // then
      expect(reload).toHaveBeenCalledTimes(1);
    });

    it.each([{ name: 'given a failed save, when confirmed, then nothing reloads and tapping asks again' }])('$name', async () => {
      // given / when
      const { update, text } = await confirmed('reject');
      // then
      expect(update.state()).toBe('ready');
      expect(update.saveBlocked()).toBe(true);
      expect(swUpdate.activateCount).toBe(0);
      expect(reload).not.toHaveBeenCalled();
      // when
      update.tap();
      // then
      expect(update.saveBlocked()).toBe(false);
      expect(update.state()).toBe('confirming');
      // and confirming saves again
      text.flushResult = 'resolve';
      update.confirm();
      await run();
      expect(reload).toHaveBeenCalledTimes(1);
    });

    it.each([{ name: 'given a failed save and then no unsaved text, when tapped, then it applies at once' }])('$name', async () => {
      // given
      const { update, text } = await confirmed('reject');
      text.dirty.set(false);
      // when
      update.tap();
      await run();
      // then
      expect(reload).toHaveBeenCalledTimes(1);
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
      { name: 'given text typed during the activation', input: 'resolve' as const },
      { name: 'given a save that fails at first', input: 'reject' as const },
    ])('$name, then the app restarts once and only after the save', async ({ input }) => {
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
      expect(reload).toHaveBeenCalledTimes(1);
    });
  });

  it.each([
    { name: 'given nothing stored', input: null },
    { name: 'given an older record stored', input: { version: '0.9.0', at: 1 } },
  ])(
    'given writes are refused and $name, then the latest attempt still counts',
    async ({ input }) => {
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
      expect(update.state()).toBe('failed');
      expect(swUpdate.activateCount).toBe(0);
    },
  );

  it.each([{ name: 'given a 426, then the update is announced and the session end held at once' }])('$name', () => {
    // given
    const update = make();
    // when
    void update.forceUpdate();
    // then
    expect(update.state()).toBe('forcing');
    expect(update.forcing()).toBe(true);
    expect(update.forced()).toBe(true);
    expect(auth.holds).toBe(1);
    expect(reload).not.toHaveBeenCalled();
  });

  it.each([{ name: 'given someone typing, then nothing starts until the pause and the save' }])('$name', async () => {
    // given
    const update = make();
    const text = source('resolve');
    const before = swUpdate.checkCount;
    // when
    void update.forceUpdate();
    await vi.advanceTimersByTimeAsync(30_000);
    // then
    expect(swUpdate.checkCount).toBe(before);
    expect(text.dirty()).toBe(true);
    // when the pause comes
    await run();
    // then
    expect(text.dirty()).toBe(false);
    expect(reload).toHaveBeenCalledTimes(1);
    expect(auth.releases).toBe(0);
  });

  it.each([{ name: 'given text typed during the download, then it is saved before the restart' }])('$name', async () => {
    // given
    const update = make();
    swUpdate.checkResult = 'hang';
    void update.forceUpdate();
    await run();
    const text = source('resolve');
    // when
    swUpdate.finishCheck(true);
    await run();
    // then
    expect(text.dirty()).toBe(false);
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it.each([{ name: 'given several 426 answers at once, then one update runs' }])('$name', async () => {
    // given
    const update = make();
    // when
    void update.forceUpdate();
    void update.forceUpdate();
    await run();
    void update.forceUpdate();
    await run();
    // then
    expect(auth.holds).toBe(1);
    expect(swUpdate.activateCount).toBe(1);
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it.each([{ name: 'given a newer build, then the record precedes the fetch and the reload' }])('$name', async () => {
    // given
    const update = make();
    swUpdate.checkResult = 'hang';
    // when
    void update.forceUpdate();
    await run();
    // then
    expect(record()).toEqual({ version: '1.0.0', at: 1_000_000, awaitingGatedResponse: false });
    reload.mockImplementation(() => expect(record().awaitingGatedResponse).toBe(true));
    swUpdate.finishCheck(true);
    await run();
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it.each([{ name: 'given a build already downloaded, then it is applied without a new download' }])('$name', async () => {
    // given
    const update = make();
    swUpdate.emitVersionReady();
    swUpdate.checkResult = false;
    // when
    void update.forceUpdate();
    await run();
    // then
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it.each([
    { name: 'given no newer build', input: false as const, output: 'failed-no-newer' },
    { name: 'given a download the worker gave up on', input: 'unreachable' as const, output: 'failed' },
    { name: 'given a rejected check', input: 'reject' as const, output: 'failed' },
  ])('$name, then the state is $output with no reload', async ({ input, output }) => {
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
  });

  it.each([{ name: 'given a rejected activation, then the state is failed' }])('$name', async () => {
    // given
    const update = make();
    swUpdate.activateResult = 'reject';
    // when
    void update.forceUpdate();
    await run();
    // then
    expect(update.state()).toBe('failed');
    expect(reload).not.toHaveBeenCalled();
  });

  it.each([{ name: 'given no answer in 45 seconds, then it fails and a late result never reloads' }])('$name', async () => {
    // given
    const update = make();
    swUpdate.checkResult = 'hang';
    void update.forceUpdate();
    await run();
    // when
    await vi.advanceTimersByTimeAsync(45_000);
    // then
    expect(update.state()).toBe('failed');
    swUpdate.finishCheck(true);
    await run();
    expect(swUpdate.activateCount).toBe(0);
    expect(reload).not.toHaveBeenCalled();
  });

  it.each([{ name: 'given an offline device, then nothing is fetched and reconnecting retries' }])('$name', async () => {
    // given
    const update = make();
    connectivity.setOnline(false);
    void update.forceUpdate();
    await run();
    expect(update.state()).toBe('failed');
    expect(record()).toBeNull();
    // when
    connectivity.setOnline(true);
    window.dispatchEvent(new Event('online'));
    await run();
    // then
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it.each([
    { name: 'given the device is online at the end of the window', input: true, output: 1 },
    { name: 'given the device is offline at the end of the window', input: false, output: 0 },
  ])('$name, then the one scheduled retry reloads $output times', async ({ input, output }) => {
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
  });

  it.each([
    { name: 'given a recent attempt of this version', input: '1.0.0', output: 0 },
    { name: 'given a recent attempt of another version', input: '0.9.0', output: 1 },
  ])('$name, then $output automatic attempt runs', async ({ input, output }) => {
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
  });

  it.each([{ name: 'given an old attempt of this version, then it tries again' }])('$name', async () => {
    // given
    localStorage.setItem(
      KEY,
      JSON.stringify({ version: '1.0.0', at: 1_000_000 - WINDOW, awaitingGatedResponse: false }),
    );
    const update = make();
    // when
    void update.forceUpdate();
    await run();
    // then
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it.each([{ name: 'given a reload that is still refused, then automatic attempts stop until a manual retry' }])('$name', async () => {
    // given the record the previous version left
    localStorage.setItem(
      KEY,
      JSON.stringify({ version: '0.9.0', at: 999_000, awaitingGatedResponse: true }),
    );
    const update = make();
    // when
    void update.forceUpdate();
    await run();
    // then
    expect(update.state()).toBe('failed-no-newer');
    expect(reload).not.toHaveBeenCalled();
    expect(record()).toEqual({ version: '1.0.0', at: 1_000_000, awaitingGatedResponse: false });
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
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it.each([{ name: 'given no newer build, when retried by hand, then one more attempt runs' }])('$name', async () => {
    // given
    const update = make();
    swUpdate.checkResult = false;
    void update.forceUpdate();
    await run();
    // when
    swUpdate.checkResult = true;
    update.retryForcedUpdate();
    expect(update.state()).toBe('forcing');
    await run();
    // then
    expect(auth.holds).toBe(2);
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it.each([{ name: 'given a gated response after the reload, then the pending check is cleared' }])('$name', async () => {
    // given
    localStorage.setItem(
      KEY,
      JSON.stringify({ version: '0.9.0', at: 999_000, awaitingGatedResponse: true }),
    );
    const update = make();
    // when
    update.gateAnswered();
    // then
    expect(record()).toEqual({ version: '0.9.0', at: 999_000, awaitingGatedResponse: false });
  });

  it.each([{ name: 'given no service worker, then only a manual retry reloads, after the save' }])('$name', async () => {
    // given
    const update = make({ enabled: false });
    const text = source('resolve');
    // when
    void update.forceUpdate();
    await run();
    // then
    expect(update.state()).toBe('failed');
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
    expect(reload).toHaveBeenCalledTimes(1);
    expect(record().awaitingGatedResponse).toBe(true);
  });

  it.each([
    { name: 'given a save that fails', input: 'reject' as const },
    { name: 'given a source with no save routine', input: 'absent' as const },
  ])('$name, then the update waits until a retry can save', async ({ input }) => {
    // given
    const update = make();
    const text = source(input);
    // when
    void update.forceUpdate();
    await run();
    // then
    expect(update.saveBlocked()).toBe(true);
    expect(update.state()).toBe('forcing');
    expect(swUpdate.activateCount).toBe(0);
    expect(auth.releases).toBe(0);
    // when
    text.dirty.set(false);
    update.retryForcedUpdate();
    await run();
    // then
    expect(update.saveBlocked()).toBe(false);
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it.each([{ name: 'given a logout already sent, then it settles before anything restarts' }])('$name', async () => {
    // given
    const update = make();
    auth.pendingSignOut = true;
    // when
    void update.forceUpdate();
    await run();
    // then
    expect(reload).not.toHaveBeenCalled();
    auth.pendingSignOut = false;
    auth.finishSettle();
    await run();
    expect(reload).toHaveBeenCalledTimes(1);
  });
});
