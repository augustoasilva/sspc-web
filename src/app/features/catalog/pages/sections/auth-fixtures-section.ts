// Development fixtures for quickstart §5 (research R-08), compiled only with the catalogue. A
// draft that saves itself, a field whose save can be made to fail, and a seeded row. They are
// the only writers of the placeholder `outbox` table.
import { Component, DestroyRef, computed, effect, inject, signal, untracked } from '@angular/core';
import { Auth } from '@sspc/core/auth/auth';
import { SSPC_DB } from '@sspc/core/db/sspc-db';
import { UnsavedWork } from '@sspc/core/unsaved-work';

// Principle I: a change is on the device within 500 ms of the last keystroke.
export const DRAFT_DELAY_MS = 300;

// One text field kept as the `outbox` row `<id>:<owner>` of the signed-in account.
class Draft {
  readonly text = signal('');
  // Null while the stored text is unknown and the field has been edited.
  private readonly saved = signal<string | null>('');
  // A write still under way may replace what `saved` says, so it counts as unsaved too.
  private readonly writing = signal(0);
  readonly dirty = computed(() => this.writing() > 0 || this.text() !== this.saved());
  private owner: string | null = null;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private writes: Promise<void> = Promise.resolve();
  private reading = false;
  // Counts edits and owner changes, either of which makes a read under way stale.
  private revision = 0;

  constructor(
    private readonly id: string,
    private readonly db = inject(SSPC_DB),
    private readonly canSave: () => boolean = () => true,
  ) {}

  type(value: string): void {
    this.revision += 1;
    // Even an emptied field has to be written over what may be stored.
    if (this.reading) this.saved.set(null);
    this.text.set(value);
    clearTimeout(this.timer);
    this.timer = setTimeout(() => void this.save().catch(() => undefined), DRAFT_DELAY_MS);
  }

  // Writes in order, so that an older text never lands on a newer one.
  save(): Promise<void> {
    const write = async () => {
      const owner = this.owner;
      const text = this.text();
      if (owner === null) return;
      if (!this.canSave()) throw new Error('save switched off');
      const id = `${this.id}:${owner}`;
      if (text) await this.db.outbox.put({ id, ownerId: owner, text });
      else await this.db.outbox.delete(id);
      if (owner === this.owner) this.saved.set(text);
    };
    this.writing.update((count) => count + 1);
    const next = this.writes.then(write).finally(() => this.writing.update((count) => count - 1));
    this.writes = next.catch(() => undefined);
    return next;
  }

  // Shows the text of this account only; a read for an account that is gone is discarded.
  async load(owner: string | null): Promise<void> {
    if (owner === this.owner) return;
    this.owner = owner;
    const revision = (this.revision += 1);
    this.reading = owner !== null;
    clearTimeout(this.timer);
    this.text.set('');
    this.saved.set('');
    if (owner === null) return;
    const row = await this.db.outbox.get(`${this.id}:${owner}`);
    const text = typeof row?.['text'] === 'string' ? row['text'] : '';
    if (owner !== this.owner) return;
    this.reading = false;
    if (revision !== this.revision) return;
    this.text.set(text);
    this.saved.set(text);
  }

  stop(): void {
    clearTimeout(this.timer);
  }
}

@Component({
  selector: 'sspc-auth-fixtures-section',
  template: `
    @if (auth.user()) {
      <div class="sspc-catalog__row" data-fixture="draft">
        <label class="type-label-md">
          Rascunho que se salva sozinho
          <input
            type="text"
            autocomplete="off"
            [value]="draft.text()"
            (input)="type(draft, $event)"
          />
        </label>
      </div>
      <div class="sspc-catalog__row" data-fixture="failing">
        <label class="type-label-md">
          Campo que pode falhar ao salvar
          <input
            type="text"
            autocomplete="off"
            [value]="failing.text()"
            (input)="type(failing, $event)"
          />
        </label>
        <label class="type-label-md">
          <input type="checkbox" [checked]="canSave()" (change)="canSave.set(!canSave())" />
          Salvar funciona
        </label>
      </div>
      <div class="sspc-catalog__row">
        <button type="button" data-action="seed" class="type-label-md" (click)="seedOutboxRow()">
          Criar linha pendente
        </button>
      </div>
    }
  `,
  styleUrl: './section.scss',
})
export class AuthFixturesSection {
  protected readonly auth = inject(Auth);
  private readonly db = inject(SSPC_DB);
  protected readonly canSave = signal(false);
  protected readonly draft = new Draft('fixture-draft');
  protected readonly failing = new Draft('fixture-failing', inject(SSPC_DB), () => this.canSave());
  private seeded = 0;

  constructor() {
    const work = inject(UnsavedWork);
    for (const field of [this.draft, this.failing]) {
      work.register({ dirty: field.dirty, flush: () => field.save() });
    }
    effect(() => {
      const owner = this.auth.user()?.id ?? null;
      untracked(() => {
        void this.draft.load(owner);
        void this.failing.load(owner);
      });
    });
    inject(DestroyRef).onDestroy(() => {
      this.draft.stop();
      this.failing.stop();
    });
  }

  protected type(field: Draft, event: Event): void {
    field.type((event.target as HTMLInputElement).value);
  }

  async seedOutboxRow(): Promise<void> {
    const owner = this.auth.user()?.id;
    if (!owner) return;
    const id = `fixture-seed:${owner}:${Date.now()}-${(this.seeded += 1)}`;
    await this.db.outbox.put({ id, ownerId: owner });
  }
}
