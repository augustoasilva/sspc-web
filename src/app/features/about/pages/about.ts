import { Component, computed, effect, inject, signal } from '@angular/core';
import {
  LucideBookOpen,
  LucideLogOut,
  LucideMail,
  LucideMapPin,
  LucideShield,
  LucideShieldCheck,
  LucideSparkles,
  LucideStar,
  LucideUser,
  LucideUtensils,
} from '@lucide/angular';
import { AppUpdate } from '@sspc/core/app-update';
import { AppVersion } from '@sspc/core/app-version';
import { Auth, SignOutOutcome } from '@sspc/core/auth/auth';
import { Connectivity } from '@sspc/core/connectivity';
import { StoragePersistence } from '@sspc/core/storage-persistence';
import { SspcBanner } from '@sspc/ui/banner/banner';
import { SspcButton } from '@sspc/ui/button/button';
import { SspcDialog } from '@sspc/ui/dialog/dialog';
import { SspcListRow } from '@sspc/ui/list-row/list-row';
import { SspcStatusChip } from '@sspc/ui/status-chip/status-chip';

type Problem = Extract<SignOutOutcome, 'offline' | 'failed' | 'save-blocked'>;

// Copy of research R-01.
const PROBLEMS: Record<Problem, { tone: 'info' | 'error'; text: string }> = {
  offline: { tone: 'info', text: 'Sem conexão. Para sair da conta é preciso estar online.' },
  failed: { tone: 'error', text: 'Não foi possível confirmar a saída. Tente de novo.' },
  'save-blocked': {
    tone: 'info',
    text: 'Não foi possível guardar seu texto. Tente guardar de novo.',
  },
};

// About (US4, research R-14 §2.9). The back control is the shell's app bar on /sobre. The photo is
// a gradient block until the owner supplies the self-hosted image (G7, OI-3).
@Component({
  selector: 'sspc-about-page',
  imports: [
    LucideBookOpen,
    LucideLogOut,
    LucideMail,
    LucideMapPin,
    LucideShield,
    LucideShieldCheck,
    LucideSparkles,
    LucideStar,
    LucideUser,
    LucideUtensils,
    SspcBanner,
    SspcButton,
    SspcDialog,
    SspcListRow,
    SspcStatusChip,
  ],
  templateUrl: './about.html',
  styleUrl: './about.scss',
})
export class AboutPage {
  protected readonly connectivity = inject(Connectivity);
  protected readonly storage = inject(StoragePersistence);
  protected readonly version = inject(AppVersion);
  private readonly auth = inject(Auth);
  private readonly forcing = inject(AppUpdate).forcing;
  // The copy saved on the device, the same online and offline (FR-010, FR-034).
  protected readonly user = this.auth.user;

  // Read by the route guard that turns "back" into "Cancelar".
  readonly dialogOpen = signal(false);
  protected readonly busy = signal(false);
  private readonly problem = signal<Problem | null>(null);
  protected readonly message = computed(() => {
    const kind = this.problem();
    return kind ? PROBLEMS[kind] : null;
  });

  constructor() {
    effect(() => {
      if (this.forcing()) this.dialogOpen.set(false);
    });
  }

  // "Sair da conta". Offline is said before any warning; with unsynced work the person is
  // asked first, otherwise it signs out at once (FR-023, FR-024).
  protected async leave(): Promise<void> {
    if (this.busy() || this.forcing()) return;
    this.problem.set(null);
    if (!this.connectivity.online()) {
      this.problem.set('offline');
      return;
    }
    this.busy.set(true);
    // When the work cannot be counted, ask.
    const warn = await this.auth.signOutNeedsWarning().catch(() => true);
    if (warn) {
      this.busy.set(false);
      if (!this.forcing()) this.dialogOpen.set(true);
      return;
    }
    await this.signOut();
  }

  protected async signOut(): Promise<void> {
    this.dialogOpen.set(false);
    if (this.forcing()) return;
    this.busy.set(true);
    const outcome = await this.auth.signOut();
    this.busy.set(false);
    if (outcome !== 'signed-out' && outcome !== 'ignored') this.problem.set(outcome);
  }
}
