// Table-driven spec for the development fixtures of quickstart §5 (research R-08). They are the
// only writers of the placeholder `outbox` table.
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { AppUpdate } from '@sspc/core/app-update';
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
      name: 'given leaving right after typing in the draft, then it is saved first',
      input: { field: 'draft', row: 'fixture-draft:u1' },
      output: { left: true },
    },
    {
      name: 'given leaving while the save fails, then the screen stays until a retry saves it',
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
        { provide: AppUpdate, useValue: { forced: () => false } },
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

  it.each([{ name: 'given typing in the draft, then the row is written within 500 ms' }])('$name', async () => {
    // given
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const { type, settle } = await render();
    // when
    type('draft', 'rascunho');
    expect(work().hasUnsaved()).toBe(true);
    await vi.advanceTimersByTimeAsync(DRAFT_DELAY_MS);
    await settle();
    // then
    expect(DRAFT_DELAY_MS).toBeLessThanOrEqual(500);
    expect(await rows()).toEqual([draft('u1', 'rascunho')]);
    expect(work().hasUnsaved()).toBe(false);
  });

  it.each([{ name: 'given a flush before the delay, then the text is already saved' }])('$name', async () => {
    // given
    const { type } = await render();
    type('draft', 'rascunho');
    // when
    const blocked = await work().flushAll();
    // then
    expect(blocked).toEqual([]);
    expect(await rows()).toEqual([draft('u1', 'rascunho')]);
  });

  it.each([{ name: 'given the draft is emptied, then its row is deleted' }])('$name', async () => {
    // given
    await db().outbox.add(draft('u1', 'antes'));
    const { type, field } = await render();
    expect(field('draft')?.value).toBe('antes');
    // when
    type('draft', '');
    await work().flushAll();
    // then
    expect(await rows()).toEqual([]);
  });

  it.each([
    {
      name: 'given the account that wrote it, then the draft is reloaded',
      input: 'u1',
      output: 'da u1',
    },
    { name: 'given another account, then nothing of the first shows', input: 'u2', output: '' },
  ])('$name', async ({ input, output }) => {
    // given
    await db().outbox.add(draft('u1', 'da u1'));
    auth.user.set(person(input));
    // when
    const { field } = await render();
    // then
    expect(field('draft')?.value).toBe(output);
  });

  it.each([{ name: 'given the account changes, then the other account text replaces it' }])('$name', async () => {
    // given
    await db().outbox.bulkAdd([draft('u1', 'da u1'), draft('u2', 'da u2')]);
    const { field, settle, fixture } = await render();
    // when
    auth.user.set(person('u2'));
    fixture.detectChanges();
    await settle();
    // then
    expect(field('draft')?.value).toBe('da u2');
  });

  it.each([{ name: 'given nobody is signed in, then no fixture is shown' }])('$name', async () => {
    // given
    auth.user.set(null);
    // when
    const { root } = await render();
    // then
    expect(root.querySelector('input, button')).toBeNull();
  });

  it.each([{ name: 'given the second field cannot save, then it blocks until the routine is switched on' }])('$name', async () => {
    // given
    const { type, click } = await render();
    type('failing', 'preso');
    expect((await work().flushAll()).map((blocked) => blocked.reason)).toEqual(['save-failed']);
    expect(await rows()).toEqual([]);
    // when
    click('input[type="checkbox"]');
    // then
    expect(await work().flushAll()).toEqual([]);
    expect(await rows()).toEqual([{ id: 'fixture-failing:u1', ownerId: 'u1', text: 'preso' }]);
  });

  it.each([{ name: 'given the seed button, then a pending row is written for the account' }])('$name', async () => {
    // given
    const { click, settle } = await render();
    // when
    click('[data-action="seed"]');
    await settle();
    // then
    const [row] = await db().outbox.toArray();
    expect(row.ownerId).toBe('u1');
    expect(row.id).toContain('fixture-seed:');
    expect(await work().hasUnsaved()).toBe(false);
  });
});
