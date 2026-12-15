import {
  ChangeDetectionStrategy,
  Component,
  Injector,
  afterNextRender,
  computed,
  effect,
  inject,
  linkedSignal,
  signal,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { FormControl, ReactiveFormsModule, Validators } from '@angular/forms';
import { Autocomplete, AutocompleteItem } from '../../ui/autocomplete/autocomplete';
import { Badge, BadgeTone } from '../../ui/badge/badge';
import { Button } from '../../ui/button/button';
import { Card } from '../../ui/card/card';
import { ChoiceGroup, ChoiceOption } from '../../ui/choice-group/choice-group';
import { FbConfirm } from '../../ui/confirm/confirm';
import { EmptyLabel, EmptyState, EmptyStateImage } from '../../ui/empty-state/empty-state';
import { FormField } from '../../ui/form-field/form-field';
import { IconButton } from '../../ui/icon-button/icon-button';
import { Icon } from '../../ui/icon/icon';
import { Input } from '../../ui/input/input';
import { NumberInput } from '../../ui/number-input/number-input';
import { Table, TableCell, TableColumn, TableSort } from '../../ui/table/table';
import { FbToast } from '../../ui/toast/toast';
import {
  Article,
  Urgency,
  articleKey,
  freeDeliveryFrom,
  integer,
  matchingArticles,
  minimumValid,
  money,
  plural,
  quote,
  roundMoney,
  searchLimit,
  stepQuantity,
  urgencyLabels,
} from './calculator-data';
import { CalculatorCatalog } from './calculator-catalog';
import { CalculatorLogin } from './calculator-login';
import { CalculatorOrderSubmit } from './order-submit';
import { CalculatorDraft, DraftLine } from './calculator-draft';
import { CalculatorExcelExport } from './excel-export';
import { CalculatorExcelImport } from './excel-import/excel-import';

const urgencies: readonly Urgency[] = ['standard', 'urgent', 'emergency'];
const pageSize = 10;
const columns: readonly TableColumn<DraftLine>[] = [
  { key: 'remove', label: '', value: () => null, mobile: { order: 1, gridColumn: '1' } },
  {
    key: 'sku',
    label: 'Компания и артикул',
    sortable: true,
    rowHeader: true,
    mobile: { order: 2, gridColumn: '2 / -1', labelHidden: true },
  },
  { key: 'name', label: 'Название', sortable: true, mobile: { order: 3, labelHidden: true } },
  {
    key: 'quantity',
    label: 'Тираж, шт.',
    sortable: true,
    align: 'end',
    mobile: { order: 4, gridColumn: '1 / 3', labelHidden: true },
  },
  {
    key: 'urgency',
    label: 'Срок',
    sortable: true,
    value: (line) => urgencyLabels[line.urgency],
    mobile: { order: 6, labelHidden: true },
  },
  {
    key: 'unitPrice',
    label: 'Цена за шт.',
    sortable: true,
    align: 'end',
    mobile: { hidden: true },
  },
  {
    key: 'total',
    label: 'Сумма',
    sortable: true,
    align: 'end',
    mobile: { order: 5, gridColumn: '3', labelHidden: true },
  },
];

interface QuantityNote {
  readonly label: string;
  readonly detail: string;
  readonly tone: BadgeTone;
}

@Component({
  selector: 'fb-calculator-page',
  imports: [
    Autocomplete,
    Badge,
    Button,
    CalculatorExcelExport,
    CalculatorExcelImport,
    CalculatorLogin,
    CalculatorOrderSubmit,
    Card,
    ChoiceGroup,
    EmptyLabel,
    EmptyState,
    EmptyStateImage,
    FormField,
    Icon,
    IconButton,
    Input,
    NumberInput,
    ReactiveFormsModule,
    Table,
    TableCell,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './calculator-page.html',
  styleUrl: './calculator-page.scss',
  host: { '(document:keydown)': 'onShortcut($event)' },
})
export class CalculatorPage {
  private readonly injector = inject(Injector);
  private readonly toast = inject(FbToast);
  private readonly confirm = inject(FbConfirm);
  private readonly search = viewChild(Autocomplete);
  private readonly quantityInput = viewChild(NumberInput);
  protected readonly session = inject(CalculatorCatalog);
  private readonly catalog = this.session.catalog;
  private readonly categories = computed(
    () => new Map(this.catalog().categories.map((category) => [category.id, category])),
  );
  private readonly articles = computed(
    () => new Map(this.catalog().articles.map((article) => [articleKey(article), article])),
  );

  protected readonly draft = inject(CalculatorDraft);
  protected readonly companies = computed<readonly ChoiceOption<string>[]>(() =>
    this.catalog().companies.map(({ id, name }) => ({ value: id, label: name })),
  );
  protected readonly companyId = linkedSignal(() => this.companies()[0]?.value ?? '');
  protected readonly company = computed(() =>
    this.catalog().companies.find((company) => company.id === this.companyId()),
  );
  protected readonly selectedArticle = signal<Article | null>(null);
  protected readonly category = computed(() =>
    this.categories().get(this.selectedArticle()?.categoryId ?? ''),
  );
  protected readonly query = signal('');
  protected readonly quantity = new FormControl<number | null>(
    { value: null, disabled: true },
    Validators.required,
  );
  protected readonly quantityValue = toSignal(this.quantity.valueChanges, { initialValue: null });
  protected readonly urgency = signal<Urgency>('standard');
  protected readonly onlyStandard = computed(() => {
    const category = this.category();
    const quantity = this.quantityValue();
    return !!category && !!quantity && quantity < category.minimumQuantity;
  });
  protected readonly urgencyOptions = computed<readonly ChoiceOption<Urgency>[]>(() =>
    urgencies.map((value) => ({
      value,
      label: urgencyLabels[value],
      disabled: this.onlyStandard() && value !== 'standard',
    })),
  );
  protected readonly result = computed(() => {
    const category = this.category();
    const quantity = this.quantityValue();
    return category && quantity
      ? quote(quantity, category, this.onlyStandard() ? 'standard' : this.urgency())
      : null;
  });
  protected readonly lineKeys = computed(() => new Set(this.draft.lines().map((line) => line.key)));
  protected readonly selectedInDraft = computed(() => {
    const article = this.selectedArticle();
    return !!article && this.lineKeys().has(articleKey(article));
  });
  protected readonly lineTotal = computed(() => {
    const result = this.result();
    return result?.unitPrice != null
      ? roundMoney((this.quantityValue() ?? 0) * result.unitPrice)
      : null;
  });
  protected readonly matchCount = computed(
    () => matchingArticles(this.catalog().articles, this.companyId(), this.query()).length,
  );
  protected readonly results = computed<readonly AutocompleteItem[]>(() =>
    matchingArticles(this.catalog().articles, this.companyId(), this.query())
      .slice(0, searchLimit)
      .map((article) => {
        const id = articleKey(article);
        const disabled = this.lineKeys().has(id);
        return {
          id,
          label: article.name,
          detail: disabled ? 'Уже в заявке' : this.categories().get(article.categoryId)?.size,
          disabled,
        };
      }),
  );
  protected readonly searchLimit = searchLimit;
  protected readonly freeDeliveryFrom = freeDeliveryFrom;
  protected readonly money = (value: number) => money.format(value);
  protected readonly integer = (value: number) => integer.format(value);
  protected readonly minimumValid = minimumValid;
  protected readonly stepValue = (value: number, direction: 1 | -1): number => {
    const category = this.category();
    return category ? stepQuantity(value, category, direction) : value;
  };

  protected readonly columns = columns;
  protected readonly rowKey = (line: DraftLine) => line.key;
  protected readonly highlightedKey = signal<string | null>(null);
  protected readonly highlightRevision = signal(0);
  protected readonly urgencyLabels = urgencyLabels;
  protected readonly quantityNotes = computed(() => {
    const notes = new Map<string, QuantityNote>();
    for (const line of this.draft.lines()) {
      const category = this.categories().get(this.articles().get(line.key)?.categoryId ?? '');
      if (!category) {
        notes.set(line.key, {
          label: 'Нет в каталоге',
          detail: 'Удалите позицию или спросите менеджера FB-print.',
          tone: 'danger',
        });
        continue;
      }
      const result = quote(line.quantity, category, line.urgency);
      switch (result.status) {
        case 'blocked':
          notes.set(line.key, { label: 'Тираж мал', detail: result.message, tone: 'danger' });
          break;
        case 'reduced':
          notes.set(line.key, { label: 'Сниженный тираж', detail: result.message, tone: 'warn' });
          break;
        case 'multiple':
          notes.set(line.key, {
            label: 'Не кратен',
            detail: `Кратность ${integer.format(category.multiple)} шт.`,
            tone: 'warn',
          });
          break;
      }
    }
    return notes;
  });
  protected readonly page = signal(1);
  protected readonly sort = signal<TableSort | null>(null);
  protected readonly pageCount = computed(() => Math.ceil(this.draft.lines().length / pageSize));
  protected readonly rows = computed(() => {
    const lines = this.draft.lines();
    const sort = this.sort();
    const column = sort && columns.find((entry) => entry.key === sort.key);
    const offset = Math.max(0, Math.min(this.page(), this.pageCount()) - 1) * pageSize;
    if (!sort || !column) return lines.slice(offset, offset + pageSize);

    const value = (line: DraftLine) => {
      if (sort.key === 'sku') return `${line.company} ${line.sku}`;
      if (sort.key === 'urgency') return urgencies.indexOf(line.urgency);
      return column.value?.(line) ?? line[column.key as keyof DraftLine];
    };
    const direction = sort.direction === 'ascending' ? 1 : -1;
    return [...lines]
      .sort((a, b) => {
        const first = value(a);
        const second = value(b);
        return (
          direction *
          (typeof first === 'number' && typeof second === 'number'
            ? first - second
            : String(first).localeCompare(String(second), 'ru', { numeric: true }))
        );
      })
      .slice(offset, offset + pageSize);
  });
  protected readonly draftCount = computed(() => {
    const count = this.draft.lines().length;
    return count
      ? `${integer.format(count)} ${plural(count, 'позиция', 'позиции', 'позиций')}`
      : 'Пока нет позиций';
  });

  constructor() {
    effect(() => {
      this.catalog();
      this.selectedArticle.set(null);
      this.query.set('');
      this.quantity.reset({ value: null, disabled: true });
    });
    this.quantity.valueChanges.pipe(takeUntilDestroyed()).subscribe((value) => {
      const category = this.category();
      if (category && value && value < category.minimumQuantity) {
        this.urgency.set('standard');
      }
    });
  }

  protected changeCompany(company: string | null): void {
    if (!company || company === this.companyId()) return;
    this.companyId.set(company);
    this.resetArticle();
  }

  protected changeUrgency(urgency: Urgency | null): void {
    if (urgency) this.urgency.set(urgency);
  }

  protected chooseArticle(option: AutocompleteItem): void {
    const article = this.articles().get(option.id);
    if (!article || article.companyId !== this.companyId() || this.lineKeys().has(option.id))
      return;
    const category = this.categories().get(article.categoryId);
    if (!category) return;

    this.selectedArticle.set(article);
    this.query.set('');
    this.quantity.enable({ emitEvent: false });
    this.quantity.setValue(minimumValid(category));
    afterNextRender(() => this.quantityInput()?.focus(), { injector: this.injector });
  }

  protected resetArticle(): void {
    this.selectedArticle.set(null);
    this.query.set('');
    this.quantity.reset({ value: null, disabled: true });
    afterNextRender(() => this.search()?.focus(), { injector: this.injector });
  }

  protected onShortcut(event: KeyboardEvent): void {
    if (
      this.search() &&
      (event.ctrlKey || event.metaKey) &&
      event.key.toLowerCase() === 'k' &&
      !event.defaultPrevented
    ) {
      event.preventDefault();
      this.search()?.focus();
    }
  }

  protected applySuggestion(value: number): void {
    this.quantity.setValue(value);
  }

  protected changeDraftQuantity(key: string, field: HTMLInputElement): void {
    const line = this.draft.lines().find((entry) => entry.key === key);
    if (!line) return;
    const value = Number(field.value.replace(/\D/g, ''));
    field.value = integer.format(line.quantity);
    if (value === line.quantity) return;

    const category = this.categories().get(this.articles().get(line.key)?.categoryId ?? '');
    if (!category) {
      this.toast.show('Артикула больше нет в каталоге, тираж не изменить.', { persist: true });
      return;
    }
    if (!Number.isSafeInteger(value)) {
      this.toast.show('Слишком большой тираж. Тираж не изменён.', { persist: true });
      return;
    }
    const result = quote(
      value,
      category,
      value < category.minimumQuantity ? 'standard' : line.urgency,
    );
    if (!result.canAdd || result.unitPrice === null) {
      this.toast.show(`${result.message} Тираж не изменён.`, { persist: true });
      return;
    }

    field.value = integer.format(value);
    this.draft.update({
      ...line,
      quantity: value,
      urgency: result.urgency,
      unitPrice: result.unitPrice,
      total: roundMoney(value * result.unitPrice),
    });
    this.highlightedKey.set(key);
    this.highlightRevision.update((revision) => revision + 1);
    const message = {
      good: 'Тираж изменён.',
      reduced: 'Тираж изменён: цена сниженного тиража.',
      multiple: 'Тираж изменён. Проверьте кратность.',
      blocked: 'Тираж не изменён.',
    }[result.status];
    this.toast.show(
      result.urgency !== line.urgency
        ? 'Тираж меньше минимального: срок изменён на стандартный.'
        : message,
    );
  }

  protected addLine(): void {
    const article = this.selectedArticle();
    const company = this.company();
    const result = this.result();
    const quantity = this.quantityValue();
    if (!article || !company) {
      this.toast.show('Сначала выберите артикул.');
      this.search()?.focus();
      return;
    }
    if (!quantity || !result) {
      this.toast.show('Укажите тираж.');
      this.quantityInput()?.focus();
      return;
    }
    if (!result.canAdd || result.unitPrice === null) {
      this.toast.show(result.message);
      this.quantityInput()?.focus();
      return;
    }
    if (this.selectedInDraft()) {
      return;
    }

    this.draft.add({
      key: articleKey(article),
      sku: article.sku,
      company: company.name,
      name: article.name,
      quantity,
      urgency: result.urgency,
      unitPrice: result.unitPrice,
      total: roundMoney(quantity * result.unitPrice),
    });
    const message = {
      good: 'Позиция добавлена в заявку.',
      reduced: 'Позиция добавлена по цене сниженного тиража.',
      multiple: 'Позиция добавлена. Проверьте условия тиража.',
      blocked: 'Позиция добавлена в заявку.',
    }[result.status];
    this.toast.show(message);
  }

  protected async removeLine(line: DraftLine): Promise<void> {
    const catalog = this.catalog();
    const confirmed = await this.confirm.ask({
      title: 'Удалить позицию?',
      message: `${line.sku} · ${line.name}`,
      confirmLabel: 'Удалить',
    });
    if (!confirmed || catalog !== this.catalog()) return;
    const position = this.draft.lines().findIndex(({ key }) => key === line.key);
    if (position < 0) return;
    this.draft.remove(line.key);
    this.toast.show('Позиция удалена.', {
      action: {
        label: 'Вернуть',
        focus: this.draft.lines().length === 0,
        run: () => {
          if (catalog === this.catalog()) this.draft.restore([line], position);
        },
      },
    });
  }

  protected async clearDraft(): Promise<void> {
    const catalog = this.catalog();
    const confirmed = await this.confirm.ask({
      title: 'Очистить заявку?',
      message: 'Все позиции будут удалены.',
      confirmLabel: 'Очистить',
    });
    if (!confirmed || catalog !== this.catalog()) return;
    const lines = this.draft.lines();
    this.draft.clear();
    this.toast.show('Заявка очищена.', {
      action: {
        label: 'Вернуть',
        focus: true,
        run: () => {
          if (catalog === this.catalog()) this.draft.restore(lines, 0);
        },
      },
    });
  }
}
