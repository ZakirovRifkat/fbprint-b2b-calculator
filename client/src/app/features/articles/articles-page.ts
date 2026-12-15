import { ChangeDetectionStrategy, Component, computed, signal } from '@angular/core';
import { PageHeading } from '../../shell/page-heading';
import { Badge } from '../../ui/badge/badge';
import { Card, CardHeader } from '../../ui/card/card';
import { EmptyState } from '../../ui/empty-state/empty-state';
import { SearchField } from '../../ui/search-field/search-field';
import { SegmentedFilter, SegmentedFilterOption } from '../../ui/segmented-filter/segmented-filter';
import { articleKey, demoCatalog } from '../calculator/calculator-data';
import { directoryMatches } from '../directory/directory-matches';

@Component({
  selector: 'fb-articles-page',
  imports: [PageHeading, Badge, Card, CardHeader, EmptyState, SearchField, SegmentedFilter],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <fb-page-heading
      title="Артикулы"
      headingId="articles-title"
      description="Артикулы обеих компаний и категории, по которым рассчитывается цена."
    />
    <div class="toolbar">
      <fb-segmented-filter label="Компании" [options]="companies" [(value)]="company" />
      <fb-search-field
        ariaLabel="Поиск артикулов"
        placeholder="Артикул или название"
        [(value)]="query"
      />
    </div>
    @if (visible().length) {
      <ul class="articles" aria-label="Артикулы">
        @for (article of visible(); track article.id) {
          <li>
            <fb-card [heading]="article.name" padding="compact">
              <div fbCardHeader>
                <fb-badge>{{ article.sku }}</fb-badge>
              </div>
              <p>{{ article.company }}</p>
              <p>{{ article.category }}</p>
            </fb-card>
          </li>
        }
      </ul>
    } @else {
      <fb-empty-state
        framed
        variant="not-found"
        heading="Ничего не нашлось"
        text="Проверьте артикул или название."
      />
    }
  `,
  styles: `
    .toolbar,
    .articles {
      display: grid;
      gap: var(--space-3);
      margin-block-end: var(--space-4);
    }
    .toolbar {
      grid-template-columns: repeat(auto-fit, minmax(min(100%, 22rem), 1fr));
    }
    .articles {
      grid-template-columns: repeat(auto-fit, minmax(min(100%, 18rem), 1fr));
      padding: 0;
      list-style: none;
    }
    p {
      margin: 0;
      color: var(--muted);
    }
  `,
})
export class ArticlesPage {
  protected readonly query = signal('');
  protected readonly company = signal<string | null>('all');
  private readonly articles = demoCatalog.articles.map((article) => {
    const category = demoCatalog.categories.find(({ id }) => id === article.categoryId);
    return {
      ...article,
      id: articleKey(article),
      company: demoCatalog.companies.find(({ id }) => id === article.companyId)?.name ?? '—',
      category: category ? 'Категория ' + category.id + ' · ' + category.size : 'Без категории',
    };
  });
  protected readonly companies: readonly SegmentedFilterOption<string>[] = [
    { value: 'all', label: 'Все', count: this.articles.length },
    ...demoCatalog.companies.map(({ id, name }) => ({
      value: id,
      label: name,
      count: this.articles.filter(({ companyId }) => companyId === id).length,
    })),
  ];
  protected readonly visible = computed(() => {
    const company = this.company();
    const query = this.query();
    return this.articles.filter(
      (article) =>
        (!company || company === 'all' || article.companyId === company) &&
        directoryMatches(query, article.sku, article.name, article.company),
    );
  });
}
