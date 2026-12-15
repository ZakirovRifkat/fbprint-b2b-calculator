import { NgTemplateOutlet } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  Directive,
  ElementRef,
  TemplateRef,
  afterRenderEffect,
  booleanAttribute,
  computed,
  contentChild,
  contentChildren,
  inject,
  input,
  model,
  output,
  signal,
  untracked,
} from '@angular/core';
import { TuiTable } from '@taiga-ui/addon-table';
import { EmptyState, EmptyStateVariant } from '../empty-state/empty-state';
import { Pagination } from '../pagination/pagination';
import { Skeleton } from '../skeleton/skeleton';

interface TableColumnAppearance {
  readonly label: string;
  readonly width?: string;
  readonly align?: 'start' | 'center' | 'end';
  readonly sortable?: boolean;
  /** Ячейка столбца служит заголовком строки, например содержит её номер. */
  readonly rowHeader?: boolean;
  /** Раскладка ячейки в карточке до 720 px. */
  readonly mobile?: {
    /** Скрыть ячейку и её заголовок в мобильном виде. */
    readonly hidden?: boolean;
    /** Скрыть повтор подписи столбца внутри мобильной карточки. */
    readonly labelHidden?: boolean;
    /** Положение в карточке, аналог CSS order. */
    readonly order?: number;
    /** Область трёхколоночной сетки, например `1 / 3`. По умолчанию вся строка. */
    readonly gridColumn?: string;
  };
}

type TableValue<Row> = (row: Row) => string | number | null;

/**
 * Столбец с ключом свойства строки либо вычисляемый столбец с собственным ключом
 * и обязательной функцией `value`. Ключи должны быть уникальны в пределах таблицы.
 */
export type TableColumn<Row extends object> = TableColumnAppearance &
  (
    | { readonly key: Extract<keyof Row, string>; readonly value?: TableValue<Row> }
    | { readonly key: string; readonly value: TableValue<Row> }
  );

/** Поле и направление сортировки, применяемой вызывающей страницей. */
export interface TableSort {
  readonly key: string;
  readonly direction: 'ascending' | 'descending';
}

interface RowContext<Row extends object> {
  readonly $implicit: Row;
}

/** Содержимое ячейки. Контекст `let-row` содержит строку таблицы. */
@Directive({ selector: 'ng-template[fbCell]' })
export class TableCell<Row extends object = object> {
  /** Ключ столбца, для которого задан шаблон. */
  readonly fbCell = input.required<string>();
  /** Ссылка на таблицу для вывода типа `let-row` компилятором Angular. */
  readonly fbCellFor = input<Table<Row>>();
  readonly template = inject<TemplateRef<RowContext<Row>>>(TemplateRef);

  /* eslint-disable @typescript-eslint/no-unused-vars */
  static ngTemplateContextGuard<Row extends object>(
    _directive: TableCell<Row>,
    _context: unknown,
  ): _context is RowContext<Row> {
    return true;
  }
  /* eslint-enable @typescript-eslint/no-unused-vars */
}

/** Содержимое раскрытой строки. Контекст `let-row` содержит строку таблицы. */
@Directive({ selector: 'ng-template[fbRowDetail]' })
export class TableRowDetail<Row extends object = object> {
  /** Ссылка на таблицу для вывода типа `let-row` компилятором Angular. */
  readonly fbRowDetailFor = input<Table<Row>>();
  readonly template = inject<TemplateRef<RowContext<Row>>>(TemplateRef);

  /* eslint-disable @typescript-eslint/no-unused-vars */
  static ngTemplateContextGuard<Row extends object>(
    _directive: TableRowDetail<Row>,
    _context: unknown,
  ): _context is RowContext<Row> {
    return true;
  }
  /* eslint-enable @typescript-eslint/no-unused-vars */
}

let nextTableId = 0;

/** Таблица с пользовательскими ячейками, управляемой сортировкой и навигацией по страницам. */
@Component({
  selector: 'fb-table',
  imports: [TuiTable, NgTemplateOutlet, EmptyState, Skeleton, Pagination],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './table.html',
  styleUrl: './table.scss',
  host: { '[class.no-sticky-header]': '!stickyHeader()' },
})
export class Table<Row extends object> {
  /** Данные текущей страницы. Фильтрацию и сортировку выполняет вызывающий код. */
  readonly rows = input.required<readonly Row[]>();
  /** Порядок и представление столбцов. */
  readonly columns = input.required<readonly TableColumn<Row>[]>();
  /** Уникальный стабильный ключ строки. */
  readonly rowKey = input.required<(row: Row) => string | number>();
  /** Доступное имя таблицы. */
  readonly label = input('Таблица');
  readonly stickyHeader = input(true, { transform: booleanAttribute });
  /** Показывать заготовки вместо строк. */
  readonly loading = input(false, { transform: booleanAttribute });
  /** Вид состояния, когда строк нет. */
  readonly emptyVariant = input<EmptyStateVariant>('empty');
  /** Переопределение текста пустого состояния. */
  readonly emptyText = input('');
  /** Текущая сортировка. Изменение выдаёт `sortChange`. */
  readonly sort = model<TableSort | null>(null);
  /** Текущая страница, начиная с 1. */
  readonly page = model(1);
  /** Общее количество страниц. */
  readonly pageCount = input(1);
  /** Допускает активацию строки мышью или клавиатурой. */
  readonly clickable = input(false, { transform: booleanAttribute });
  /** Доступное имя действия по строке. */
  readonly rowLabel = input<(row: Row) => string>();
  /** Ключ последней изменённой строки. Подсветка появляется на 1,4 с. */
  readonly highlightedKey = input<string | number | null>(null);
  /** Меняется при каждой правке, в том числе при повторной правке строки с тем же ключом. */
  readonly highlightRevision = input(0);
  /** Активация строки. */
  readonly rowActivated = output<Row>();

  protected readonly detail = contentChild(TableRowDetail);
  private readonly cells = contentChildren(TableCell);
  protected readonly templates = computed(
    () => new Map(this.cells().map((cell) => [cell.fbCell(), cell.template])),
  );
  protected readonly columnKeys = computed(() => this.columns().map((column) => column.key));
  protected readonly tableId = `fb-table-${nextTableId++}`;
  protected readonly expandedKey = signal<string | number | null>(null);
  protected readonly skeletonRows = [0, 1, 2];
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;

  constructor() {
    afterRenderEffect((onCleanup) => {
      const key = this.highlightedKey();
      this.highlightRevision();
      if (key === null) {
        return;
      }
      // Новый набор строк или возврат на страницу не повторяет прежнюю подсветку.
      const row = untracked(() => {
        const index = this.rows().findIndex((item) => this.rowKey()(item) === key);
        return this.host.querySelectorAll<HTMLTableRowElement>(
          ':scope > table > tbody > .data-row',
        )[index];
      });
      const view = row?.ownerDocument.defaultView;
      if (!row || !view || !row.animate) {
        return;
      }
      const style = view.getComputedStyle(row);
      const animation = row.animate(
        { backgroundColor: [style.getPropertyValue('--tint').trim(), style.backgroundColor] },
        {
          duration: 1400,
          easing: view.matchMedia('(prefers-reduced-motion: reduce)').matches
            ? 'steps(1, end)'
            : 'ease-out',
        },
      );
      onCleanup(() => animation.cancel());
    });
  }

  protected toggleSort(column: TableColumn<Row>): void {
    const current = this.sort();
    if (current?.key === column.key && current.direction === 'descending') {
      this.sort.set(null);
      return;
    }
    this.sort.set({
      key: column.key,
      direction:
        current?.key === column.key && current.direction === 'ascending'
          ? 'descending'
          : 'ascending',
    });
  }

  protected toggleDetail(key: string | number): void {
    this.expandedKey.update((current) => (current === key ? null : key));
  }

  protected activate(row: Row, event: MouseEvent): void {
    const target = event.target;
    if (
      this.clickable() &&
      target instanceof Element &&
      !target.closest(
        'button, a, input, select, textarea, label, [contenteditable], [role="button"]',
      )
    ) {
      this.rowActivated.emit(row);
    }
  }

  protected display(row: Row, column: TableColumn<Row>): unknown {
    return column.value ? column.value(row) : row[column.key as keyof Row];
  }
}
