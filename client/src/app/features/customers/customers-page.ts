import { directoryMatches } from '../directory/directory-matches';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { PageHeading } from '../../shell/page-heading';
import { Badge } from '../../ui/badge/badge';
import { Button } from '../../ui/button/button';
import { Card, CardHeader } from '../../ui/card/card';
import { EmptyState, EmptyStateAction } from '../../ui/empty-state/empty-state';
import { SearchField } from '../../ui/search-field/search-field';
import { customerDirectory } from './demo-customer-directory';

@Component({
  selector: 'fb-customers-page',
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
      title="Заказчики"
      headingId="customers-title"
      description="Заказчик видит только свои компании, категории, артикулы и заявки."
    />
    <fb-search-field
      ariaLabel="Поиск заказчика"
      placeholder="Номер, заказчик или компания"
      [(value)]="query"
    />
    @if (customers().length) {
      <ol class="directory" aria-label="Заказчики">
        @for (customer of customers(); track customer.id) {
          <li>
            <fb-card [heading]="customer.name" padding="compact">
              <div fbCardHeader>
                <fb-badge>№ {{ customer.id }}</fb-badge>
              </div>
              @if (customer.companies.length) {
                <ul class="links" [attr.aria-label]="'Компании: ' + customer.name">
                  @for (company of customer.companies; track company.id) {
                    <li>
                      <a [routerLink]="['/admin/companies']" [queryParams]="{ q: company.id }">
                        {{ company.name }}
                      </a>
                    </li>
                  }
                </ul>
              } @else {
                <p>Компаний нет: заказчик не увидит ни одного артикула.</p>
              }
            </fb-card>
          </li>
        }
      </ol>
    } @else {
      <fb-empty-state
        framed
        variant="not-found"
        heading="Ничего не найдено"
        text="Проверьте номер или название заказчика."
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
  styleUrl: './directory.scss',
})
export class CustomersPage {
  protected readonly query = signal(inject(ActivatedRoute).snapshot.queryParamMap.get('q') ?? '');
  protected readonly customers = computed(() =>
    customerDirectory.filter(({ id, name, companies }) =>
      directoryMatches(this.query(), String(id), name, ...companies.map((company) => company.name)),
    ),
  );
}
