import { ChangeDetectionStrategy, Component } from '@angular/core';
import { demoCatalog, integer, money } from '../calculator/calculator-data';
import { DemoDirectory } from '../directory/demo-directory';

@Component({
  selector: 'fb-categories-page',
  imports: [DemoDirectory],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <fb-demo-directory
      title="Категории"
      headingId="categories-title"
      description="Цены и тиражи из каталога. По ним калькулятор считает стоимость артикулов."
      searchLabel="Номер, размер или цветность"
      [columns]="columns"
      [rows]="rows"
    />
  `,
})
export class CategoriesPage {
  protected readonly columns = [
    { key: 'id', label: '№', rowHeader: true },
    { key: 'size', label: 'Размер' },
    { key: 'color', label: 'Цветность' },
    { key: 'minimum', label: 'Мин. тираж' },
    { key: 'multiple', label: 'Кратность' },
    { key: 'standard', label: 'Стандартный' },
    { key: 'urgent', label: 'Срочный' },
    { key: 'emergency', label: 'Экстренный' },
    { key: 'reducedRun', label: 'Сниженный тираж' },
    { key: 'articleCount', label: 'Артикулы' },
  ];
  protected readonly rows = demoCatalog.categories.map((category) => ({
    id: category.id,
    size: category.size,
    color: category.color,
    minimum: integer.format(category.minimumQuantity),
    multiple: integer.format(category.multiple),
    standard: money.format(category.prices.standard),
    urgent: money.format(category.prices.urgent),
    emergency: money.format(category.prices.emergency),
    reducedRun: category.reducedRun
      ? integer.format(category.reducedRun.minQuantity) +
        '–' +
        integer.format(category.reducedRun.maxQuantity) +
        ' шт. · ' +
        money.format(category.reducedRun.price)
      : '—',
    articleCount: integer.format(
      demoCatalog.articles.filter(({ categoryId }) => categoryId === category.id).length,
    ),
  }));
}
