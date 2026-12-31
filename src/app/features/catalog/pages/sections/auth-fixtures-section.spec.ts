// Table-driven spec for the development fixtures of quickstart §5 (research R-08). They are the
// only writers of the placeholder `outbox` table.
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { keepTextGuard } from '@sspc/core/auth/auth-guard';
import { Auth } from '@sspc/core/auth/auth';
import { SSPC_DB, SspcDb } from '@sspc/core/db/sspc-db';
import { UnsavedWork } from '@sspc/core/unsaved-work';
import { useFakeDb } from '@sspc/testing/fake-db';
import { FakeAuth } from '@sspc/testing/fakes';
import { AuthFixturesSection, DRAFT_DELAY_MS } from './auth-fixtures-section';

declare function setImmediate(callback: () => void): void;
const turn = () => new Promise<void>((resolve) => setImmediate(resolve));

const person = (id: string) => ({ id, name: 'Nome', email: 'nome@example.com' });

describe('AuthFixturesSection', () => {
  const db = useFakeDb((options) => new SspcDb(options));
  let auth: FakeAuth;

  beforeEach(() => {
    auth = new FakeAuth();
    auth.user.set(person('u1'));
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [AuthFixturesSection],
      providers: [
        { provide: Auth, useValue: auth },
        { provide: SSPC_DB, useFactory: db },
      ],
    });
  });

  afterEach(() => {
    TestBed.resetTestingModule();
    vi.useRealTimers();
  });

  async function render() {
    const fixture = TestBed.createComponent(AuthFixturesSection);
    const root = fixture.nativeElement as HTMLElement;
    const settle = async () => {
      fixture.detectChanges();
      for (let i = 0; i < 20; i += 1) await turn();
      fixture.detectChanges();
    };
    await settle();
    const field = (name: string) =>
      root.querySelector(`[data-fixture="${name}"] input`) as HTMLInputElement | null;
    const type = (name: string, value: string) => {
      const input = field(name) as HTMLInputElement;
      input.value = value;
      input.dispatchEvent(new Event('input'));
    };
    const click = (selector: string) => (root.querySelector(selector) as HTMLElement).click();
    return { fixture, root, settle, field, type, click };
  }

  const rows = async () =>
    (await db().outbox.toArray()).map(({ id, ownerId, text }) => ({ id, ownerId, text }));
  const draft = (ownerId: string, text: string) => ({
    id: `fixture-draft:${ownerId}`,
    ownerId,
    text,
  });
  const work = () => TestBed.inject(UnsavedWork);

  it.each([
    {
      name: 'given leaving right after typing in the draft, when navigating away, then it is saved first',
      input: { field: 'draft', row: 'fixture-draft:u1' },
      output: { left: true },
    },
    {
      name: 'given leaving while the save fails, when navigating away, then the screen stays until a retry saves it',
      input: { field: 'failing', row: 'fixture-failing:u1' },
      output: { left: false },
    },
  ])('$name', async ({ input, output }) => {
    // given
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        provideRouter([
          { path: '', component: AuthFixturesSection, canDeactivate: [keepTextGuard] },
          { path: 'sobre', children: [] },
        ]),
        { provide: Auth, useValue: auth },
        { provide: SSPC_DB, useFactory: db },
      ],
    });
    const harness = await RouterTestingHarness.create('/');
    const settle = async () => {
      harness.detectChanges();
      for (let i = 0; i < 20; i += 1) await turn();
      harness.detectChanges();
    };
    await settle();
    const root = harness.routeNativeElement as HTMLElement;
    const field = root.querySelector(`[data-fixture="${input.field}"] input`) as HTMLInputElement;
    field.value = 'texto exato ';
    field.dispatchEvent(new Event('input'));
    const leave = () => TestBed.inject(Router).navigateByUrl('/sobre');
    // when
    const left = await leave();
    // then
    expect(left).toBe(output.left);
    if (!output.left) {
      expect(field.value).toBe('texto exato ');
      (root.querySelector('input[type="checkbox"]') as HTMLInputElement).click();
      expect(await leave()).toBe(true);
    }
    expect(await rows()).toEqual([{ id: input.row, ownerId: 'u1', text: 'texto exato ' }]);
  });

  it.each([
    {
      name: 'given a write under way, when the draft is reverted and left, then the reverted text is kept',
      input: { before: 'antes', typed: 'depois' },
      output: 'antes',
    },
    {
      name: 'given a first write under way, when the draft is emptied and left, then no row is kept',
      input: { before: '', typed: 'depois' },
      output: '',
    },
  ])('$name', async ({ input, output }) => {
    // given
    if (input.before) await db().outbox.add(draft('u1', input.before));
    const { type, settle } = await render();
    const table = db().outbox;
    const put = table.put.bind(table);
    let release: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => (release = resolve));
    vi.spyOn(table, 'put').mockImplementationOnce(((row: Parameters<typeof put>[0]) =>
      gate.then(() => put(row))) as typeof table.put);
    type('draft', input.typed);
    const first = work().flushAll();
    await settle();
    // when
    type('draft', input.before);
    expect(work().hasUnsaved()).toBe(true);
    const leaving = work().flushAll();
    release();
    await first;
    const blocked = await leaving;
    // then
    expect(blocked).toEqual([]);
    expect(await rows()).toEqual(output ? [draft('u1', output)] : []);
  });

  it.each([
    {
      name: 'given the draft field, when text is typed, then the row is written within 500 ms',
      input: 'rascunho',
      output: 500,
    },
  ])('$name', async ({ input, output }) => {
    // given
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const { type, settle } = await render();
    // when
    type('draft', input);
    expect(work().hasUnsaved()).toBe(true);
    await vi.advanceTimersByTimeAsync(DRAFT_DELAY_MS);
    await settle();
    // then
    expect(DRAFT_DELAY_MS).toBeLessThanOrEqual(output);
    expect(await rows()).toEqual([draft('u1', input)]);
    expect(work().hasUnsaved()).toBe(false);
  });

  it.each([
    {
      name: 'given typed text, when flushed before the delay, then it is already saved',
      input: 'rascunho',
      output: [] as unknown[],
    },
  ])('$name', async ({ input, output }) => {
    // given
    const { type } = await render();
    type('draft', input);
    // when
    const blocked = await work().flushAll();
    // then
    expect(blocked).toEqual(output);
    expect(await rows()).toEqual([draft('u1', input)]);
  });

  it.each([
    {
      name: 'given a saved draft, when it is emptied, then its row is deleted',
      input: 'antes',
      output: [] as unknown[],
    },
  ])('$name', async ({ input, output }) => {
    // given
    await db().outbox.add(draft('u1', input));
    const { type, field } = await render();
    expect(field('draft')?.value).toBe(input);
    // when
    type('draft', '');
    await work().flushAll();
    // then
    expect(await rows()).toEqual(output);
  });

  it.each([
    {
      name: 'given the account that wrote it, when the section renders, then the draft is reloaded',
      input: 'u1',
      output: 'da u1',
    },
    {
      name: 'given another account, when the section renders, then nothing of the first shows',
      input: 'u2',
      output: '',
    },
  ])('$name', async ({ input, output }) => {
    // given
    await db().outbox.add(draft('u1', 'da u1'));
    auth.user.set(person(input));
    // when
    const { field } = await render();
    // then
    expect(field('draft')?.value).toBe(output);
  });

  it.each([
    {
      name: 'given two accounts with drafts, when the account changes, then the other text replaces it',
      input: 'u2',
      output: 'da u2',
    },
  ])('$name', async ({ input, output }) => {
    // given
    await db().outbox.bulkAdd([draft('u1', 'da u1'), draft('u2', 'da u2')]);
    const { field, settle, fixture } = await render();
    // when
    auth.user.set(person(input));
    fixture.detectChanges();
    await settle();
    // then
    expect(field('draft')?.value).toBe(output);
  });

  it.each([
    {
      name: 'given nobody signed in, when the section renders, then no fixture is shown',
      input: null,
      output: null,
    },
  ])('$name', async ({ input, output }) => {
    // given
    auth.user.set(input);
    // when
    const { root } = await render();
    // then
    expect(root.querySelector('input, button')).toBe(output);
  });

  it.each([
    {
      name: 'given a field that cannot save, when the routine is switched on, then what was blocked is saved',
      input: 'preso',
      output: ['save-failed'],
    },
  ])('$name', async ({ input, output }) => {
    // given
    const { type, click } = await render();
    type('failing', input);
    expect((await work().flushAll()).map((blocked) => blocked.reason)).toEqual(output);
    expect(await rows()).toEqual([]);
    // when
    click('input[type="checkbox"]');
    // then
    expect(await work().flushAll()).toEqual([]);
    expect(await rows()).toEqual([{ id: 'fixture-failing:u1', ownerId: 'u1', text: input }]);
  });

  it.each([
    {
      name: 'given a signed-in account, when the seed button is pressed, then a pending row is written for it',
      input: '[data-action="seed"]',
      output: 'u1',
    },
  ])('$name', async ({ input, output }) => {
    // given
    const { click, settle } = await render();
    // when
    click(input);
    await settle();
    // then
    const [row] = await db().outbox.toArray();
    expect(row.ownerId).toBe(output);
    expect(row.id).toContain('fixture-seed:');
    expect(await work().hasUnsaved()).toBe(false);
  });

  it.each([
    {
      name: 'given a delayed outbox read, when the field is filled and emptied before it resolves, then it stays empty and the old row goes',
      input: { stored: 'antigo', typed: ['novo', ''] },
      output: { field: '', rows: 0 },
    },
  ])('$name', async ({ input, output }) => {
    // given
    await db().outbox.put(draft('u1', input.stored));
    const get = db().outbox.get.bind(db().outbox);
    let release = () => undefined as void;
    const gate = new Promise<void>((resolve) => (release = resolve));
    const delayed = (key: string) => gate.then(() => get(key));
    vi.spyOn(db().outbox, 'get').mockImplementation(delayed as never);
    const { settle, field, type } = await render();
    // when
    for (const value of input.typed) type('draft', value);
    release();
    await settle();
    await new Promise((resolve) => setTimeout(resolve, DRAFT_DELAY_MS + 100));
    await settle();
    // then
    expect(field('draft')!.value).toBe(output.field);
    expect(await rows()).toHaveLength(output.rows);
  });

  it.each([
    {
      name: 'given a read for an account that left and came back, when it resolves late, then it does not replace newer text',
      input: { stored: 'antigo', typed: 'novo' },
      output: 'novo',
    },
  ])('$name', async ({ input, output }) => {
    // given
    await db().outbox.put(draft('u1', input.stored));
    const get = db().outbox.get.bind(db().outbox);
    let release = () => undefined as void;
    const gate = new Promise<void>((resolve) => (release = resolve));
    let held = false;
    const firstDelayed = (key: string) => {
      const read = get(key);
      if (held || key !== 'fixture-draft:u1') return read;
      held = true;
      return gate.then(() => read);
    };
    vi.spyOn(db().outbox, 'get').mockImplementation(firstDelayed as never);
    const { settle, field, type } = await render();
    auth.user.set(person('u2'));
    await settle();
    auth.user.set(person('u1'));
    await settle();
    type('draft', input.typed);
    await new Promise((resolve) => setTimeout(resolve, DRAFT_DELAY_MS + 100));
    await settle();
    // when
    release();
    await settle();
    // then
    expect(field('draft')!.value).toBe(output);
  });
});
