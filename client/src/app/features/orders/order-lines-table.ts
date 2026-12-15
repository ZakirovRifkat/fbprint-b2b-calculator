import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { Table, TableCell, TableColumn } from '../../ui/table/table';
import { integer, money } from '../calculator/calculator-data';

export interface OrderLine {
  readonly index: number;
  readonly company: string;
  readonly companyId: string;
  readonly sku: string;
  readonly name: string;
  readonly quantity: number;
  readonly urgency: string;
  readonly unitPrice: number;
  readonly total: number;
  readonly condition: string;
}

const columns: readonly TableColumn<OrderLine>[] = [
  { key: 'sku', label: 'Артикул', rowHeader: true, mobile: { order: 1, labelHidden: true } },
  { key: 'name', label: 'Название', mobile: { order: 2, labelHidden: true } },
  {
    key: 'quantity',
    label: 'Тираж',
    align: 'end',
    value: (line) => integer.format(line.quantity) + ' шт.',
    mobile: { order: 3, gridColumn: '1 / 3', labelHidden: true },
  },
  { key: 'urgency', label: 'Срок', mobile: { order: 5, labelHidden: true } },
  {
    key: 'unitPrice',
    label: 'Цена за шт.',
    align: 'end',
    value: (line) => money.format(line.unitPrice),
    mobile: { hidden: true },
  },
  {
    key: 'total',
    label: 'Сумма',
    align: 'end',
    value: (line) => money.format(line.total),
    mobile: { order: 4, gridColumn: '3', labelHidden: true },
  },
];

export function readOrderLines(payload: unknown): readonly OrderLine[] {
  const { lines } = (payload ?? {}) as { lines?: unknown };
  if (!Array.isArray(lines)) throw new Error('Ответ сервера не содержит позиции заявки.');

  return lines.map((value: unknown, index) => {
    const line = (value ?? {}) as Partial<OrderLine>;
    const { company, sku, name, quantity, unitPrice, total, urgency } = line;
    if (
      typeof company !== 'string' ||
      typeof sku !== 'string' ||
      typeof name !== 'string' ||
      typeof urgency !== 'string' ||
      typeof quantity !== 'number' ||
      !Number.isFinite(quantity) ||
      typeof unitPrice !== 'number' ||
      !Number.isFinite(unitPrice) ||
      typeof total !== 'number' ||
      !Number.isFinite(total)
    )
      throw new Error('Сервер вернул позицию заявки в неожиданном формате.');
    return {
      index,
      company,
      sku,
      name,
      quantity,
      unitPrice,
      total,
      urgency,
      companyId: typeof line.companyId === 'string' ? line.companyId : '',
      condition: typeof line.condition === 'string' ? line.condition : '',
    };
  });
}

@Component({
  selector: 'fb-order-lines-table',
  imports: [Table, TableCell],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <fb-table
      #table
      label="Позиции заявки"
      [stickyHeader]="false"
      [columns]="columns"
      [rows]="lines()"
      [rowKey]="key"
    >
      <ng-template fbCell="name" [fbCellFor]="table" let-line>
        {{ line.name }}
        @if (line.condition) {
          <small>{{ line.condition }}</small>
        }
      </ng-template>
      <ng-template fbCell="urgency" [fbCellFor]="table" let-line>
        <span class="urgency">{{ line.urgency }}</span>
      </ng-template>
    </fb-table>
  `,
  styles: `
    :host {
      display: block;
      min-inline-size: 0;
    }
    small {
      display: block;
      color: var(--muted);
    }
    .urgency {
      white-space: nowrap;
    }
  `,
})
export class OrderLinesTable {
  readonly lines = input.required<readonly OrderLine[]>();
  protected readonly columns = columns;
  protected readonly key = (line: OrderLine) => line.index;
}
