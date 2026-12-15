import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  Injectable,
  linkedSignal,
  resource,
  signal,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { PageHeading } from '../../shell/page-heading';
import { Badge } from '../../ui/badge/badge';
import { Button } from '../../ui/button/button';
import { Card } from '../../ui/card/card';
import { SegmentedFilter, SegmentedFilterOption } from '../../ui/segmented-filter/segmented-filter';
import { Skeleton } from '../../ui/skeleton/skeleton';
import { CalculatorApi } from '../calculator/calculator-api';
import { CalculatorCatalog } from '../calculator/calculator-catalog';
import { demoCatalog, money, quote, roundMoney } from '../calculator/calculator-data';

import { OrderLine, OrderLinesTable, readOrderLines } from './order-lines-table';

type OrderStatus = 'work' | 'shipped';
type OrderFilter = 'all' | OrderStatus;

interface OrderSummary {
  readonly number: string;
  readonly company: string;
  readonly status: OrderStatus;
  readonly total: number;
  readonly detail?: readonly OrderLine[];
}

const demoOrders: readonly OrderSummary[] = [
  { number: 'ДЕМО-0001', sku: '1001', status: 'work' as const },
  { number: 'ДЕМО-0002', sku: '2001', status: 'shipped' as const },
].map(({ number, sku, status }) => {
  const article = demoCatalog.articles.find((entry) => entry.sku === sku)!;
  const category = demoCatalog.categories.find(({ id }) => id === article.categoryId)!;
  const company = demoCatalog.companies.find(({ id }) => id === article.companyId)!;
  const quantity = category.minimumQuantity;
  const price = quote(quantity, category, 'standard').unitPrice ?? 0;
  return {
    number,
    status,
    company: company.name,
    detail: [
      {
        index: 0,
        company: company.name,
        companyId: company.id,
        sku,
        name: article.name,
        quantity,
        urgency: 'Стандартный',
        unitPrice: price,
        total: roundMoney(quantity * price),
        condition: '',
      },
    ],
    total: roundMoney(quantity * price),
  };
});

interface CompanyLines {
  readonly label: string;
  readonly lines: OrderLine[];
}

type DetailState =
  | { readonly status: 'loading' | 'error' }
  | {
      readonly status: 'ready';
      readonly groups: ReadonlyMap<string, CompanyLines>;
      readonly options: readonly SegmentedFilterOption[];
      readonly selected: string | null;
    };

@Injectable({ providedIn: 'root' })
class OrderDetailsState {
  private readonly catalog = inject(CalculatorCatalog);
  private readonly session = () => [this.catalog.catalog(), this.catalog.password()];
  readonly expanded = linkedSignal({
    source: this.session,
    computation: () => new Set<string>(),
  });
  readonly details = linkedSignal({
    source: this.session,
    computation: () => new Map<string, DetailState>(),
  });
}
@Component({
  selector: 'fb-orders-page',
  imports: [
    PageHeading,
    Badge,
    Button,
    Card,
    RouterLink,
    SegmentedFilter,
    Skeleton,
    OrderLinesTable,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <fb-page-heading
      title="Заявки"
      headingId="orders-title"
      description="Отправленные заявки и их статусы."
    />
    @if (catalog.isDemo) {
      <p class="demo-note">Демонстрационные заявки.</p>
    } @else if (!catalog.password()) {
      <p><a routerLink="/">Войдите в каталог</a>, чтобы посмотреть заявки.</p>
    } @else if (!catalog.canViewOrders()) {
      <p>Для этого доступа список заявок закрыт.</p>
    } @else if (live.isLoading()) {
      <p role="status">Загружаем заявки…</p>
    } @else if (live.error(); as error) {
      <p role="alert">{{ error.message }}</p>
      <button fbButton variant="secondary" type="button" (click)="live.reload()">Повторить</button>
    }
    @if (allOrders().length) {
      <fb-segmented-filter label="Показать заявки" [options]="filters()" [(value)]="filter" />
    } @else if (live.hasValue()) {
      <p>Заявок пока нет.</p>
    }
    <ol class="orders" aria-label="Заявки">
      @for (order of orders(); track order.number) {
        <li>
          <fb-card padding="compact">
            <details [open]="expanded().has(order.number)" (toggle)="toggleOrder(order, $event)">
              <summary [attr.aria-controls]="'positions-' + detailId(order.number)">
                <span class="order-summary">
                  <strong>{{ order.number }}</strong>
                  <span>{{ order.company }}</span>
                  <fb-badge [tone]="order.status === 'work' ? 'warn' : 'good'">
                    {{ order.status === 'work' ? 'В работе' : 'Отгружено' }}
                  </fb-badge>
                  <strong>{{ money.format(order.total) }}</strong>
                </span>
              </summary>
              <div
                class="order-detail"
                [id]="'positions-' + detailId(order.number)"
                [attr.aria-busy]="details().get(order.number)?.status === 'loading' ? 'true' : null"
              >
                @if (expanded().has(order.number)) {
                  @if (details().get(order.number); as state) {
                    @switch (state.status) {
                      @case ('loading') {
                        <span class="visually-hidden" role="status">Загружаем позиции…</span>
                        <div class="positions-placeholder" aria-hidden="true">
                          <fb-skeleton width="40%" />
                          <fb-skeleton width="100%" />
                          <fb-skeleton width="65%" />
                        </div>
                      }
                      @case ('error') {
                        <p role="alert">Не удалось загрузить позиции.</p>
                        <button fbButton variant="text" type="button" (click)="loadDetails(order)">
                          Повторить
                        </button>
                      }
                      @case ('ready') {
                        @if (state.selected !== null) {
                          @if (state.options.length > 1) {
                            <fb-segmented-filter
                              size="sm"
                              label="Компания"
                              [options]="state.options"
                              [value]="state.selected"
                              (valueChange)="selectCompany(order.number, $event)"
                            />
                          }
                          <fb-order-lines-table [lines]="state.groups.get(state.selected)!.lines" />
                        } @else {
                          <p>
                            Позиций нет: заявку отправили до того, как сайт начал их сохранять.
                            Состав заявки есть у менеджера в Excel.
                          </p>
                        }
                      }
                    }
                  }
                }
              </div>
            </details>
          </fb-card>
        </li>
      }
    </ol>
  `,
  styleUrl: './orders-page.scss',
})
export class OrdersPage {
  protected readonly filter = signal<OrderFilter | null>('all');
  protected readonly money = money;
  private readonly api = inject(CalculatorApi);
  protected readonly catalog = inject(CalculatorCatalog);
  protected readonly detailId = encodeURIComponent;
  private readonly detailState = inject(OrderDetailsState);
  protected readonly expanded = this.detailState.expanded;
  protected readonly details = this.detailState.details;
  protected readonly live = resource({
    params: () => {
      const password = this.catalog.password();
      return password && this.catalog.canViewOrders() ? { password } : undefined;
    },
    loader: async ({ params }): Promise<readonly OrderSummary[]> => {
      const result = (await this.api.request('orders', params)) as { orders?: unknown };
      if (!Array.isArray(result.orders))
        throw new Error('Сервер вернул неожиданный список заявок.');
      return result.orders.flatMap((order): OrderSummary[] => {
        if (
          !order ||
          typeof order.number !== 'string' ||
          typeof order.company !== 'string' ||
          typeof order.total !== 'number' ||
          !Number.isFinite(order.total)
        )
          return [];
        const { number, company, total } = order;
        return [
          { number, company, total, status: order.status === 'shipped' ? 'shipped' : 'work' },
        ];
      });
    },
  });
  protected readonly allOrders = computed(() =>
    this.catalog.isDemo ? demoOrders : this.live.hasValue() ? this.live.value() : [],
  );
  protected readonly filters = computed<readonly SegmentedFilterOption<OrderFilter>[]>(() => {
    const orders = this.allOrders();
    return [
      { value: 'all', label: 'Все', count: orders.length },
      {
        value: 'work',
        label: 'В работе',
        count: orders.filter(({ status }) => status === 'work').length,
      },
      {
        value: 'shipped',
        label: 'Отгружены',
        count: orders.filter(({ status }) => status === 'shipped').length,
      },
    ];
  });
  protected readonly orders = computed(() => {
    const filter = this.filter();
    const orders = this.allOrders();
    return filter && filter !== 'all' ? orders.filter(({ status }) => status === filter) : orders;
  });

  protected toggleOrder(order: OrderSummary, event: Event): void {
    const open = (event.currentTarget as HTMLDetailsElement).open;
    if (this.expanded().has(order.number) === open) return;
    this.expanded.update((orders) => {
      const expanded = new Set(orders);
      if (open) expanded.add(order.number);
      else expanded.delete(order.number);
      return expanded;
    });
    if (open) void this.loadDetails(order);
  }

  protected async loadDetails(order: OrderSummary): Promise<void> {
    const current = this.details().get(order.number);
    if (current && current.status !== 'error') return;

    if (order.detail) {
      this.setDetails(order.number, this.groupLines(order.detail));
      return;
    }

    const password = this.catalog.password();
    if (!password || !this.catalog.canViewOrders()) return;

    const catalog = this.catalog.catalog();
    this.setDetails(order.number, { status: 'loading' });
    try {
      const response = await this.api.request('orderLines', { password, number: order.number });
      if (this.catalog.catalog() === catalog && this.catalog.password() === password) {
        this.setDetails(order.number, this.groupLines(readOrderLines(response)));
      }
    } catch (error) {
      if (this.catalog.catalog() === catalog && this.catalog.password() === password) {
        console.warn('Не удалось загрузить позиции заявки:', error);
        this.setDetails(order.number, { status: 'error' });
      }
    }
  }

  protected selectCompany(number: string, selected: string | null): void {
    const current = this.details().get(number);
    if (current?.status === 'ready' && selected !== null && current.groups.has(selected)) {
      this.setDetails(number, { ...current, selected });
    }
  }

  private setDetails(number: string, state: DetailState): void {
    this.details.update((details) => new Map(details).set(number, state));
  }

  private groupLines(lines: readonly OrderLine[]): DetailState {
    const groups = new Map<string, CompanyLines>();
    for (const line of lines) {
      const key = line.companyId || line.company;
      let group = groups.get(key);
      if (!group) {
        group = { label: line.company, lines: [] };
        groups.set(key, group);
      }
      group.lines.push(line);
    }
    const options = Array.from(groups, ([value, group]) => ({
      value,
      label: group.label,
      count: group.lines.length,
    }));
    return { status: 'ready', groups, options, selected: options[0]?.value ?? null };
  }
}
