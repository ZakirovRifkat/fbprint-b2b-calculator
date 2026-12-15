import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  TemplateRef,
  effect,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { TuiAutoFocus } from '@taiga-ui/cdk/directives/auto-focus';
import { conditionLabels } from '../../../../../js/pricing.js';
import { Button } from '../../ui/button/button';
import { DialogContent, FbDialog } from '../../ui/dialog/dialog';
import { CalculatorApi } from './calculator-api';
import { CalculatorCatalog } from './calculator-catalog';
import { articleKey, money, quote, roundMoney, urgencyLabels } from './calculator-data';
import { CalculatorDraft, DraftLine } from './calculator-draft';
import { OrderAttempt } from './order-attempt';

@Component({
  selector: 'fb-calculator-order-submit',
  imports: [Button, TuiAutoFocus],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (catalog.canOrder() && draft.lines().length) {
      <button fbButton variant="accent" type="button" (click)="open()">Отправить менеджеру</button>
    }
    <input #website name="website" autocomplete="off" tabindex="-1" hidden />
    <ng-template #body>
      <p>Позиций в заявке — {{ count() }}. Сумма — {{ total() }}.</p>
      <p>{{ companies() }}</p>
    </ng-template>
    <ng-template #actions let-cancel="cancel" let-finish="finish">
      <button fbButton type="button" [disabled]="busy()" (click)="cancel()">Отмена</button>
      <button
        fbButton
        variant="accent"
        type="button"
        [loading]="busy()"
        (click)="submit(finish, website.value)"
      >
        {{ busy() ? 'Отправляем…' : 'Отправить' }}
      </button>
    </ng-template>
    <ng-template #success>
      <p>
        Номер заявки <strong>{{ number() }}</strong>
      </p>
    </ng-template>
    <ng-template #successActions let-finish="finish">
      <button fbButton tuiAutoFocus variant="accent" type="button" (click)="finish(true)">
        Закрыть
      </button>
    </ng-template>
  `,
})
export class CalculatorOrderSubmit {
  protected readonly catalog = inject(CalculatorCatalog);
  protected readonly busy = signal(false);
  protected readonly number = signal('');
  protected readonly count = signal(0);
  protected readonly total = signal('');
  protected readonly companies = signal('');
  private readonly api = inject(CalculatorApi);
  protected readonly draft = inject(CalculatorDraft);
  private readonly dialog = inject(FbDialog);
  private readonly attempts = inject(OrderAttempt);
  private readonly body = viewChild.required<TemplateRef<DialogContent<string>>>('body');
  private readonly actions = viewChild.required<TemplateRef<DialogContent<string>>>('actions');
  private readonly success = viewChild.required<TemplateRef<DialogContent<boolean>>>('success');
  private readonly successActions =
    viewChild.required<TemplateRef<DialogContent<boolean>>>('successActions');
  private readonly error = signal('');
  private readonly destroyed = new AbortController();
  private readonly confirmation = signal<AbortController | null>(null);
  private opened = false;
  private snapshot: readonly DraftLine[] = [];

  constructor() {
    inject(DestroyRef).onDestroy(() => {
      this.confirmation()?.abort();
      this.destroyed.abort();
    });
    effect(() => {
      const confirmation = this.confirmation();
      if (confirmation && !this.busy() && !this.draft.lines().length) confirmation.abort();
    });
  }

  protected async open(): Promise<void> {
    if (this.opened || !this.catalog.canOrder()) return;
    this.snapshot = this.draft.lines();
    if (!this.snapshot.length) return;

    this.opened = true;
    this.count.set(this.snapshot.length);
    this.total.set(money.format(this.draft.total()));
    this.companies.set([...new Set(this.snapshot.map((line) => line.company))].join(', '));
    this.error.set('');
    const confirmation = new AbortController();
    this.confirmation.set(confirmation);
    try {
      const number = await this.dialog.open(this.body(), {
        title: 'Отправить заявку менеджеру?',
        actions: this.actions(),
        busy: this.busy,
        error: this.error,
        signal: confirmation.signal,
      });
      this.confirmation.set(null);
      if (number && !this.destroyed.signal.aborted) {
        this.number.set(number);
        await this.dialog.open(this.success(), {
          title: 'Заявка отправлена',
          actions: this.successActions(),
          closeButton: false,
          signal: this.destroyed.signal,
        });
      }
    } finally {
      this.confirmation.set(null);
      this.opened = false;
      this.snapshot = [];
    }
  }

  protected async submit(complete: (number: string) => void, website: string): Promise<void> {
    if (this.busy()) return;
    this.error.set('');
    const draft = this.snapshot;
    const password = this.catalog.password();
    try {
      if (!this.catalog.canOrder() || !password)
        throw new Error('Войдите, чтобы отправить заявку.');
      if (!this.draft.matches(draft)) {
        throw new Error('Черновик изменился. Закройте окно и проверьте позиции.');
      }
      const catalog = this.catalog.catalog();
      const articles = new Map(catalog.articles.map((article) => [articleKey(article), article]));
      const categories = new Map(catalog.categories.map((category) => [category.id, category]));
      const companies = new Map(catalog.companies.map((company) => [company.id, company.name]));

      if (!draft.length || draft.length > 300) {
        throw new Error('В одной заявке должно быть от 1 до 300 позиций.');
      }
      const positions = draft.map((line) => {
        const article = articles.get(line.key);
        const category = article && categories.get(article.categoryId);
        const company = article && companies.get(article.companyId);
        const result = category && quote(line.quantity, category, line.urgency);
        if (
          !article ||
          !category ||
          !company ||
          !result?.canAdd ||
          result.unitPrice === null ||
          result.unitPrice <= 0 ||
          line.sku !== article.sku ||
          line.name !== article.name ||
          line.company !== company ||
          line.urgency !== result.urgency ||
          line.unitPrice !== result.unitPrice ||
          line.total !== roundMoney(line.quantity * result.unitPrice)
        ) {
          throw new Error(
            `Проверьте позицию ${line.sku} по актуальному каталогу. Если данные изменились, добавьте её заново.`,
          );
        }
        return {
          size: category.size,
          line: {
            companyId: article.companyId,
            company,
            sku: article.sku,
            name: article.name,
            quantity: line.quantity,
            urgency: urgencyLabels[line.urgency],
            unitPrice: line.unitPrice,
            total: line.total,
            condition:
              result.status === 'good' || result.status === 'blocked'
                ? ''
                : conditionLabels[result.status],
          },
        };
      });

      this.busy.set(true);
      const lines = positions.map(({ line }) => line);
      const signature = JSON.stringify(lines);
      const attempt = await this.attempts.get(signature);
      const file = await this.attachment(
        draft,
        positions.map(({ size }) => size),
      );
      if (password !== this.catalog.password() || !this.catalog.canOrder()) {
        throw new Error('Вход изменился. Войдите и проверьте черновик.');
      }
      if (this.destroyed.signal.aborted) return;
      if (catalog !== this.catalog.catalog() || !this.draft.matches(draft)) {
        throw new Error('Данные заявки изменились. Закройте окно и проверьте позиции.');
      }
      const result = (await this.api.request(
        'order',
        {
          password,
          website,
          catalogVersion: catalog.version ?? '',
          total: roundMoney(lines.reduce((sum, line) => sum + line.total, 0)),
          lines,
          requestId: attempt.id,
          ...(file ? { file } : {}),
        },
        60000,
      )) as { ok?: boolean; number?: string };
      if (result.ok !== true || typeof result.number !== 'string' || !result.number.trim()) {
        throw new Error('Сервер не подтвердил номер заявки.');
      }
      if (password === this.catalog.password()) this.draft.removeSent(draft);
      void this.attempts.finish(attempt);
      complete(result.number);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Не удалось связаться с сервером.';
      this.error.set(`${message} Черновик сохранён.`);
    } finally {
      this.busy.set(false);
    }
  }

  private async attachment(lines: readonly DraftLine[], sizes: readonly string[]): Promise<string> {
    try {
      const { buildOrderWorkbook, workbookBase64 } =
        await import('../../../../../js/excel-workbook.js');
      return await workbookBase64(
        await buildOrderWorkbook(lines.map((line, index) => ({ ...line, size: sizes[index] }))),
      );
    } catch {
      return '';
    }
  }
}
