import { Component, Injector, afterNextRender, computed, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRouteSnapshot, NavigationEnd, Router, RouterOutlet } from '@angular/router';
import { LucideWifi, LucideWifiOff } from '@lucide/angular';
import { filter, map } from 'rxjs';
import { Auth } from './core/auth/auth';
import { Connectivity } from './core/connectivity';
import { UnsavedWork } from './core/unsaved-work';
import { SecureContext } from './core/secure-context';
import { AppUpdate } from './core/app-update';
import { SspcAppBar } from './ui/app-bar/app-bar';
import { SspcDialog } from './ui/dialog/dialog';
import { SspcBanner } from './ui/banner/banner';
import { SspcStatusChip } from './ui/status-chip/status-chip';
import { SspcTabBar, TabItem } from './ui/tab-bar/tab-bar';

type UpdateBanner =
  'save-blocked' | 'ready' | 'forcing' | 'needed' | 'failed-no-newer' | 'failed';

// The shell: app bar with the connection chip, a banner slot under it (the insecure-connection
// notice on plain HTTP), the routed page, and the bottom tab bar. The title and the back
// control come from route data. The bars show only to a signed-in person on a route that is not
// `bare`, and the page waits for the local identity read (FR-041). Banners always show.
@Component({
  selector: 'sspc-root',
  imports: [RouterOutlet, LucideWifi, LucideWifiOff, SspcAppBar, SspcBanner, SspcDialog, SspcStatusChip, SspcTabBar],
  templateUrl: './app.html',
  styleUrl: './app.scss',
})
export class App {
  protected readonly connectivity = inject(Connectivity);
  protected readonly secureContext = inject(SecureContext);
  protected readonly update = inject(AppUpdate);
  protected readonly auth = inject(Auth);
  protected readonly unsaved = inject(UnsavedWork);
  private readonly router = inject(Router);
  private readonly injector = inject(Injector);

  private readonly url = toSignal(
    this.router.events.pipe(
      filter((event): event is NavigationEnd => event instanceof NavigationEnd),
      map((event) => event.urlAfterRedirects),
    ),
    { initialValue: this.router.url },
  );

  protected readonly title = computed(() => this.readRouteData('title', 'SSPC Studio'));
  protected readonly showBack = computed(() => this.readRouteData('back', false));
  protected readonly bare = computed(() => this.readRouteData('bare', false));
  protected readonly chrome = computed(() => this.auth.status() === 'authenticated' && !this.bare());
  // At most one update banner. The optional one stays while the dialog is open or the update is
  // applying (US6, T104); a blocked save takes the place of the others (FR-016a).
  protected readonly updateBanner = computed<UpdateBanner | null>(() => {
    if (this.update.saveBlocked()) return 'save-blocked';
    const state = this.update.state();
    if (state === 'ready' || state === 'confirming' || state === 'applying') return 'ready';
    if (state === 'forcing' || state === 'failed-no-newer') return state;
    if (state === 'failed') return this.update.forced() ? 'needed' : 'failed';
    return null;
  });
  protected readonly activeId = computed(() => (this.url().startsWith('/sobre') ? 'about' : 'home'));

  protected readonly tabs: TabItem[] = [
    { id: 'home', label: 'Início', path: '/', icon: 'house' },
    { id: 'about', label: 'Perfil', path: '/sobre', icon: 'user' },
  ];

  // Reads a route data key from the deepest route that sets it. Reading the url signal
  // makes the computed value refresh after each navigation.
  private readRouteData<T>(key: string, fallback: T): T {
    this.url();
    let found: T | undefined;
    let node: ActivatedRouteSnapshot | null = this.router.routerState.snapshot.root;
    while (node) {
      if (node.data[key] !== undefined) found = node.data[key] as T;
      node = node.firstChild;
    }
    return found ?? fallback;
  }

  // The server is asked who is signed in only after a screen has been drawn (FR-009).
  protected onRouteShown(): void {
    afterNextRender(() => this.auth.startConfirming(), { injector: this.injector });
  }

  // "Tentar de novo" on any update banner.
  protected retryUpdate(): void {
    if (this.update.forced()) this.update.retryForcedUpdate();
    else this.update.tap();
  }

  // "Tentar de novo" after a screen could not be left.
  protected retryNavigation(): void {
    const url = this.unsaved.blockedRoute();
    if (url) void this.router.navigateByUrl(url);
  }

  protected navigate(id: string): void {
    void this.router.navigateByUrl(id === 'about' ? '/sobre' : '/');
  }

  protected goBack(): void {
    void this.router.navigateByUrl('/');
  }
}
