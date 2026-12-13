import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  Injector,
  afterNextRender,
  booleanAttribute,
  computed,
  effect,
  inject,
  input,
  model,
  numberAttribute,
} from '@angular/core';

/** Номер страницы либо отметка пропущенных страниц перед указанным номером. */
export type PaginationItem = number | `gap-${number}`;

/** Первая, последняя, текущая и соседние страницы с отметками пропусков (OPAGER-06). */
export function paginationItems(current: number, count: number): PaginationItem[] {
  const pages = [...new Set([1, current - 1, current, current + 1, count])].filter(
    (page) => page >= 1 && page <= count,
  );
  return pages.flatMap<PaginationItem>((page, index) => {
    if (index > 0 && page - pages[index - 1] > 1) {
      return [`gap-${page}` as const, page];
    }
    return [page];
  });
}

/**
 * Постраничная навигация. Подпись диапазона и выбор размера страницы задаёт вызывающий.
 * Нумерация начинается с 1. При менее чем двух страницах навигация скрыта.
 */
@Component({
  selector: 'fb-pagination',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './pagination.html',
  styleUrl: './pagination.scss',
})
export class Pagination {
  /** Сколько всего страниц. Неотрицательное целое число. */
  readonly pageCount = input(1, { transform: numberAttribute });

  /** Текущая страница, начиная с 1. При переходе выдаёт `pageChange`. */
  readonly page = model(1);

  /** Подпись блока навигации для чтения с экрана. */
  readonly label = input('Страницы');

  /** Запрещает переход между страницами. */
  readonly disabled = input(false, { transform: booleanAttribute });

  protected readonly count = computed(() => {
    const total = this.pageCount();
    return Number.isFinite(total) ? Math.max(0, Math.trunc(total)) : 0;
  });

  // Список может сократиться при фильтрации или удалении (OPAGER-11, OPAGER-12).
  protected readonly current = computed(() => {
    const page = this.page();
    const requested = Number.isFinite(page) ? Math.trunc(page) : 1;
    return Math.max(1, Math.min(this.count(), requested));
  });

  protected readonly items = computed(() => paginationItems(this.current(), this.count()));

  private readonly injector = inject(Injector);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;

  constructor() {
    effect(() => {
      const current = this.current();
      if (!this.disabled() && !Object.is(this.page(), current)) {
        // Отдаём исправленную страницу вызывающему коду, который готовит её строки.
        this.page.set(current);
      }
    });
  }

  protected goTo(next: number, source?: HTMLButtonElement): void {
    if (this.disabled() || next === this.current() || next < 1 || next > this.count()) {
      return;
    }

    // Когда стрелка на новой границе станет недоступной, продолжаем Tab от текущей страницы.
    if (
      source &&
      source.ownerDocument.activeElement === source &&
      (next === 1 || next === this.count())
    ) {
      afterNextRender(
        () =>
          this.host
            .querySelector<HTMLButtonElement>('button[aria-current="page"]')
            ?.focus({ preventScroll: true }),
        { injector: this.injector },
      );
    }

    this.page.set(next);
  }
}
