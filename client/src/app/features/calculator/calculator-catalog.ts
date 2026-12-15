import { Injectable, computed, inject, signal } from '@angular/core';
import { normalizeCatalog } from '../../../../../js/catalog-normalize.js';
import { CalculatorApi } from './calculator-api';
import { Catalog, demoCatalog, emptyCatalog } from './calculator-data';

interface CatalogAccess {
  readonly role?: unknown;
  readonly permissions?: unknown;
}

@Injectable({ providedIn: 'root' })
export class CalculatorCatalog {
  private readonly api = inject(CalculatorApi);
  readonly isDemo = !this.api.url;

  private readonly data = signal<Catalog>(this.isDemo ? demoCatalog : emptyCatalog);
  private readonly credential = signal('');
  private readonly status = signal<'demo' | 'locked' | 'loading' | 'ready' | 'error'>(
    this.isDemo ? 'demo' : 'locked',
  );
  private readonly error = signal('');
  private readonly permissions = signal<readonly string[]>([]);
  private readonly customerScope = signal<string | null>(null);
  private attempt = 0;

  readonly catalog = this.data.asReadonly();
  readonly password = this.credential.asReadonly();
  readonly mode = this.status.asReadonly();
  readonly message = this.error.asReadonly();
  readonly draftScope = this.customerScope.asReadonly();
  readonly canCalculate = computed(
    () => this.isDemo || (this.mode() === 'ready' && this.permissions().includes('calc')),
  );
  readonly canViewOrders = computed(
    () => this.mode() === 'ready' && this.permissions().includes('orders'),
  );
  readonly canOrder = computed(() => !this.isDemo && this.canCalculate());

  async login(password: string): Promise<void> {
    if (this.isDemo || !password.trim() || this.mode() === 'loading' || this.mode() === 'ready') {
      return;
    }
    const attempt = ++this.attempt;
    this.error.set('');
    this.status.set('loading');
    try {
      const payload = await this.api.request('catalog', { password });
      if (attempt !== this.attempt) return;
      const access = payload as CatalogAccess;
      const permissions: readonly string[] = Array.isArray(access.permissions)
        ? access.permissions.filter((name): name is string => typeof name === 'string')
        : access.role === 'admin' || access.role === 'client'
          ? ['calc', 'orders']
          : [];
      const catalog = permissions.includes('calc') ? normalizeCatalog(payload) : emptyCatalog;
      const customers = new Set(catalog.companies.map(({ customer }) => customer));
      if (access.role === 'client' && customers.size === 1) {
        const [customer] = customers;
        if (customer) this.customerScope.set('customer:' + customer);
      }
      this.data.set(catalog);
      this.permissions.set(permissions);
      this.credential.set(password);
      this.status.set('ready');
    } catch (error) {
      if (attempt !== this.attempt) return;
      this.error.set(error instanceof Error ? error.message : 'Не удалось загрузить каталог.');
      this.status.set('error');
    }
  }

  logout(): void {
    if (this.isDemo) return;
    ++this.attempt;
    this.credential.set('');
    this.permissions.set([]);
    this.customerScope.set(null);
    this.data.set(emptyCatalog);
    this.error.set('');
    this.status.set('locked');
  }
}
