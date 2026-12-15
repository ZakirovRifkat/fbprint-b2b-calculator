import { directoryMatches } from '../directory/directory-matches';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { PageHeading } from '../../shell/page-heading';
import { Badge } from '../../ui/badge/badge';
import { Button } from '../../ui/button/button';
import { Card, CardHeader } from '../../ui/card/card';
import { EmptyState, EmptyStateAction } from '../../ui/empty-state/empty-state';
import { SearchField } from '../../ui/search-field/search-field';
import { companyDirectory } from '../customers/demo-customer-directory';

@Component({
  selector: 'fb-companies-page',
  imports: [
    PageHeading,
    Badge,
    Button,
    Card,
    CardHeader,
    EmptyState,
    EmptyStateAction,
    RouterLink,
    SearchField,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <fb-page-heading
      title="Компании"
      headingId="companies-title"
      description="Префикс компании входит в название артикулов и макетов. Заказчик видит артикулы и заявки своих компаний."
    />
    <fb-search-field
      ariaLabel="Поиск компании"
      placeholder="Префикс, компания или заказчик"
      [(value)]="query"
    />
    @if (companies().length) {
      <ol class="directory" aria-label="Компании">
        @for (company of companies(); track company.id) {
          <li>
            <fb-card [heading]="company.name" padding="compact">
              <div fbCardHeader>
                <fb-badge>{{ company.id }}</fb-badge>
              </div>
              @if (company.customer; as customer) {
                <p>
                  Заказчик:
                  <a [routerLink]="['/admin/customers']" [queryParams]="{ q: customer.name }">
                    {{ customer.name }}
                  </a>
                </p>
              } @else {
                <p>Заказчик не назначен.</p>
              }
              <p>Артикулов в каталоге: {{ company.articleCount }}</p>
            </fb-card>
          </li>
        }
      </ol>
    } @else {
      <fb-empty-state
        framed
        variant="not-found"
        heading="Ничего не найдено"
        text="Проверьте префикс или название компании."
      >
        <button
          fbButton
          fbEmptyStateAction
          variant="secondary"
          type="button"
          (click)="query.set('')"
        >
          Сбросить поиск
        </button>
      </fb-empty-state>
    }
  `,
  styleUrl: '../customers/directory.scss',
})
export class CompaniesPage {
  protected readonly query = signal(inject(ActivatedRoute).snapshot.queryParamMap.get('q') ?? '');
  protected readonly companies = computed(() =>
    companyDirectory.filter(({ id, name, customer }) =>
      directoryMatches(this.query(), id, name, customer?.name ?? ''),
    ),
  );
}
