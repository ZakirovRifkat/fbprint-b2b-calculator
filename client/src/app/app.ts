import { DOCUMENT, ViewportScroller } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  Injector,
  afterNextRender,
  computed,
  inject,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router, RouterLink, RouterLinkActive } from '@angular/router';
import { TuiRoot } from '@taiga-ui/core';
import { filter, pairwise } from 'rxjs';
import { managementLinks } from './app.routes';
import { CalculatorCatalog } from './features/calculator/calculator-catalog';
import { PageShell } from './shell/page-shell';
import { Menu, MenuSelection } from './ui/menu/menu';
import { StatusDot } from './ui/status-dot/status-dot';
import { TabLink, Tabs } from './ui/tabs/tabs';

@Component({
  imports: [PageShell, RouterLink, RouterLinkActive, TuiRoot, Tabs, TabLink, StatusDot, Menu],
  selector: 'fb-root',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './app.html',
  styleUrl: './app.scss',
})
export class App {
  private readonly router = inject(Router);
  protected readonly catalog = inject(CalculatorCatalog);
  protected readonly managementLinks = managementLinks;
  protected readonly activeManagementPath = computed(
    () => this.router.lastSuccessfulNavigation()?.finalUrl?.toString().split(/[?#]/)[0] ?? null,
  );

  protected navigateTo({ link, event }: MenuSelection): void {
    if (event.button !== 0 || event.ctrlKey || event.altKey || event.shiftKey || event.metaKey) {
      return;
    }
    event.preventDefault();
    void this.router.navigateByUrl(link.href);
  }

  constructor() {
    const injector = inject(Injector);
    const document = inject(DOCUMENT);
    const viewport = inject(ViewportScroller);
    this.router.events
      .pipe(
        filter((event): event is NavigationEnd => event instanceof NavigationEnd),
        pairwise(),
        takeUntilDestroyed(),
      )
      .subscribe(([previous, current]) => {
        if (previous.urlAfterRedirects === current.urlAfterRedirects) return;
        afterNextRender(
          () => {
            viewport.scrollToPosition([0, 0]);
            document
              .querySelector<HTMLElement>('main h1[tabindex="-1"]')
              ?.focus({ preventScroll: true });
          },
          { injector },
        );
      });
  }
}
