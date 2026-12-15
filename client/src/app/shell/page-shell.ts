import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { Router, RouterOutlet } from '@angular/router';
import { Skeleton } from '../ui/skeleton/skeleton';

/** Общая область маршрутов, включая загрузку страницы и её обязательных данных. */
@Component({
  selector: 'fb-page-shell',
  imports: [RouterOutlet, Skeleton],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './page-shell.html',
  styleUrl: './page-shell.scss',
})
export class PageShell {
  private readonly router = inject(Router);
  protected readonly loading = computed(() => this.router.currentNavigation() !== null);
}
