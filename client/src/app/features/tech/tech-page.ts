import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { PageHeading } from '../../shell/page-heading';
import { Button } from '../../ui/button/button';
import { EmptyState, EmptyStateAction } from '../../ui/empty-state/empty-state';
import { Table } from '../../ui/table/table';
import { demoCatalog, integer } from '../calculator/calculator-data';
import { CalculatorDraft } from '../calculator/calculator-draft';

@Component({
  selector: 'fb-tech-page',
  imports: [PageHeading, Table, EmptyState, EmptyStateAction, Button, RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <fb-page-heading
      title="Техтаблица"
      headingId="tech-title"
      description="Предпросмотр позиций черновика для производства. Машины, формы и выгрузка подключаются из производственного каталога."
    />
    @if (rows().length) {
      <fb-table label="Позиции техтаблицы" [columns]="columns" [rows]="rows()" [rowKey]="keyOf" />
    } @else {
      <fb-empty-state
        framed
        heading="Нет позиций для предпросмотра"
        text="Добавьте артикул в черновик расчёта. Здесь появятся размер этикетки и тираж."
      >
        <a fbButton fbEmptyStateAction variant="dark" routerLink="/">Перейти к расчёту</a>
      </fb-empty-state>
    }
  `,
})
export class TechPage {
  private readonly draft = inject(CalculatorDraft);
  protected readonly columns = [
    { key: 'sku', label: 'Артикул', rowHeader: true },
    { key: 'name', label: 'Наименование' },
    { key: 'company', label: 'Компания' },
    { key: 'size', label: 'Размер' },
    { key: 'quantity', label: 'Тираж' },
  ] as const;
  protected readonly keyOf = (row: { readonly key: string }) => row.key;
  protected readonly rows = computed(() =>
    this.draft.lines().map((line) => {
      const categoryId = demoCatalog.articles.find(
        ({ companyId, sku }) => companyId + '/' + sku === line.key,
      )?.categoryId;
      return {
        ...line,
        quantity: integer.format(line.quantity),
        size: demoCatalog.categories.find(({ id }) => id === categoryId)?.size ?? '—',
      };
    }),
  );
}
