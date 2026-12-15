import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  TemplateRef,
  computed,
  inject,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { quantityValue, readImportFile } from '../../../../../../js/excel-import-parser.js';
import { Badge } from '../../../ui/badge/badge';
import { Button } from '../../../ui/button/button';
import { FbConfirm } from '../../../ui/confirm/confirm';
import { DialogContent, FbDialog } from '../../../ui/dialog/dialog';
import { FileDrop } from '../../../ui/file-drop/file-drop';
import { IconButton } from '../../../ui/icon-button/icon-button';
import { Icon } from '../../../ui/icon/icon';
import { Input } from '../../../ui/input/input';
import { Table, TableCell, TableColumn } from '../../../ui/table/table';
import { FbToast } from '../../../ui/toast/toast';
import { CalculatorCatalog } from '../calculator-catalog';
import { integer, money, plural, roundMoney, urgencyLabels } from '../calculator-data';
import { CalculatorDraft } from '../calculator-draft';
import { ReviewItem, ReviewRow, buildReview, reviewStates } from './import-review';

const columns: readonly TableColumn<ReviewRow>[] = [
  { key: 'remove', label: 'Удалить', value: () => '' },
  { key: 'sku', label: 'Компания и артикул', rowHeader: true },
  { key: 'name', label: 'Название' },
  { key: 'quantity', label: 'Тираж, шт.', align: 'end' },
  { key: 'status', label: 'Проверка' },
  { key: 'price', label: 'Цена за шт.', align: 'end', value: () => '', mobile: { hidden: true } },
  { key: 'total', label: 'Сумма', align: 'end', value: () => '' },
];

@Component({
  selector: 'fb-calculator-excel-import',
  imports: [Badge, Button, FileDrop, Icon, IconButton, Input, Table, TableCell],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './excel-import.html',
  styleUrl: './excel-import.scss',
})
export class CalculatorExcelImport {
  /** Компания из шага 1 для строк без компании в Excel. */
  readonly companyId = input.required<string>();
  /** Допустимые строки добавлены в черновик. */
  readonly added = output<void>();

  private readonly session = inject(CalculatorCatalog);
  private readonly draft = inject(CalculatorDraft);
  private readonly dialog = inject(FbDialog);
  private readonly confirm = inject(FbConfirm);
  private readonly toast = inject(FbToast);
  private readonly lifetime = new AbortController();
  private readonly items = signal<readonly ReviewItem[]>([]);
  private readonly fallbackCompany = signal('');
  private readonly removed = signal<readonly { item: ReviewItem; position: number }[]>([]);
  private readonly body = viewChild.required<TemplateRef<DialogContent<boolean>>>('reviewBody');
  private readonly actions =
    viewChild.required<TemplateRef<DialogContent<boolean>>>('reviewActions');

  protected readonly readyFile = signal<string | null>(null);
  protected readonly reading = signal(false);
  protected readonly reviewing = signal(false);
  protected readonly rows = computed(() =>
    buildReview(this.items(), this.fallbackCompany(), this.draft.lines(), this.session.catalog()),
  );
  protected readonly lastRemoved = computed(() => this.removed().at(-1));
  protected readonly removedCount = computed(() => this.removed().length);
  protected readonly addable = computed(() => this.rows().flatMap((row) => row.draftLine ?? []));
  protected readonly skipped = computed(() => this.rows().length - this.addable().length);
  protected readonly total = computed(() =>
    roundMoney(this.addable().reduce((amount, line) => amount + line.total, 0)),
  );
  protected readonly fixes = computed(() =>
    this.rows().filter(
      (row) => row.recommendation && (row.status === 'multiple' || row.status === 'blocked'),
    ),
  );
  protected readonly summary = computed(() => {
    const rows = this.rows();
    if (!rows.length) return 'Все строки удалены.';
    const counts = new Map<ReviewRow['status'], number>();
    rows.forEach(({ status }) => counts.set(status, (counts.get(status) ?? 0) + 1));
    const labels = Object.entries(reviewStates).flatMap(([key, state]) => {
      const count = counts.get(key as ReviewRow['status']);
      return count ? [`${state.label.toLocaleLowerCase('ru-RU')} — ${count}`] : [];
    });
    return `${this.rowCount(rows.length)}: ${labels.join(', ')}.`;
  });

  protected readonly rowKey = (row: ReviewRow) => row.id;
  protected readonly columns = columns;
  protected readonly reviewStates = reviewStates;
  protected readonly urgencyLabels = urgencyLabels;
  protected readonly integer = integer.format;
  protected readonly money = money.format;
  protected readonly rowCount = (count: number) =>
    `${count} ${plural(count, 'строка', 'строки', 'строк')}`;
  protected readonly positionCount = (count: number) =>
    `${count} ${plural(count, 'позицию', 'позиции', 'позиций')}`;
  protected readonly omitted = (count: number) =>
    plural(count, 'строка не войдёт', 'строки не войдут', 'строк не войдут');

  constructor() {
    inject(DestroyRef).onDestroy(() => this.lifetime.abort());
  }

  protected async select([file]: File[]): Promise<void> {
    if (!file || this.reading() || this.reviewing()) return;
    this.reading.set(true);
    try {
      const items = await readImportFile(file, this.session.catalog().companies);
      if (this.lifetime.signal.aborted) return;
      if (!items.length) {
        this.toast.show(
          'В файле не нашлось строк с артикулом и тиражом. Нужны столбцы «Код» или «Артикул» и «Тираж» или «Количество».',
          { persist: true },
        );
        return;
      }
      this.items.set(items.map((item, id) => ({ ...item, id })));
      this.fallbackCompany.set(this.companyId());
      this.removed.set([]);
      this.readyFile.set(`${file.name} · ${this.rowCount(items.length)}`);
    } catch (error) {
      if (!this.lifetime.signal.aborted) {
        this.toast.show(error instanceof Error ? error.message : 'Не удалось прочитать файл.', {
          persist: true,
        });
      }
      return;
    } finally {
      this.reading.set(false);
    }

    this.reviewing.set(true);
    try {
      const accepted = await this.dialog.open(this.body(), {
        title: 'Проверка заявки',
        size: 'wide',
        dismissOnBackdrop: false,
        actions: this.actions(),
        signal: this.lifetime.signal,
      });
      if (accepted && !this.lifetime.signal.aborted) this.addRows();
    } finally {
      this.reviewing.set(false);
    }
  }

  protected changeQuantity(id: number, field: HTMLInputElement): void {
    const quantity = quantityValue(field.value);
    field.value = this.integer(quantity);
    this.applyQuantity(id, quantity);
  }

  protected applyQuantity(id: number, quantity: number): void {
    this.items.update((items) =>
      items.map((item) =>
        item.id === id && item.quantity !== quantity ? { ...item, quantity } : item,
      ),
    );
  }

  protected fixQuantities(): void {
    const fixes = new Map(this.fixes().map((row) => [row.id, row.recommendation!.quantity]));
    this.items.update((items) =>
      items.map((item) => (fixes.has(item.id) ? { ...item, quantity: fixes.get(item.id)! } : item)),
    );
  }

  protected async remove(row: ReviewRow): Promise<void> {
    const confirmed = await this.confirm.ask({
      title: 'Удалить строку?',
      message: `Артикул ${row.sku}${row.name === '—' ? '' : ' — ' + row.name}, ${row.source}. Строка не попадёт в заявку.`,
      confirmLabel: 'Удалить',
    });
    if (!confirmed || this.lifetime.signal.aborted || !this.reviewing()) return;
    const items = this.items();
    const position = items.findIndex(({ id }) => id === row.id);
    if (position < 0) return;
    this.removed.update((removed) => [...removed, { item: items[position], position }]);
    this.items.set(items.filter(({ id }) => id !== row.id));
  }

  protected restore(): void {
    const last = this.lastRemoved();
    if (!last) return;
    this.items.update((items) => [
      ...items.slice(0, last.position),
      last.item,
      ...items.slice(last.position),
    ]);
    this.removed.update((removed) => removed.slice(0, -1));
  }

  private addRows(): void {
    const lines = this.addable();
    if (!lines.length) return;
    // restore применяет один снимок к хранилищу, не перезаписывая совпадающие ключи.
    const count = this.draft.restore(lines);
    const skipped = this.rows().length - count;
    if (!count) {
      this.toast.show('Подходящие позиции уже есть в заявке.');
      return;
    }
    this.added.emit();
    this.toast.show(
      `Добавлено ${count} ${plural(count, 'позиция', 'позиции', 'позиций')}${skipped ? `, пропущено ${skipped}` : ''}.`,
    );
  }
}
