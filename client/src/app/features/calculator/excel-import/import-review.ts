import type { ImportedItem } from '../../../../../../js/excel-import-parser.js';
import type { BadgeTone } from '../../../ui/badge/badge';
import {
  articleKey,
  Catalog,
  demoCatalog,
  integer,
  minimumValid,
  money,
  quote,
  roundMoney,
} from '../calculator-data';
import type { DraftLine } from '../calculator-draft';

export interface ReviewItem extends ImportedItem {
  readonly id: number;
}

export const reviewStates = {
  good: { label: 'Подходит', tone: 'good' },
  reduced: { label: 'Сниженный тираж', tone: 'warn' },
  multiple: { label: 'Не кратен', tone: 'warn' },
  blocked: { label: 'Меньше минимума', tone: 'danger' },
  missing: { label: 'Нет в каталоге', tone: 'danger' },
  duplicate: { label: 'Повтор', tone: 'neutral' },
  inOrder: { label: 'Уже в заявке', tone: 'neutral' },
} satisfies Record<string, { label: string; tone: BadgeTone }>;

type ReviewStatus = keyof typeof reviewStates;

export interface ReviewRow extends ReviewItem {
  readonly company: string;
  readonly name: string;
  readonly status: ReviewStatus;
  readonly message: string;
  readonly companyInferred: boolean;
  readonly urgencyDropped: boolean;
  readonly recommendation?: { quantity: number; label: string };
  readonly draftLine?: DraftLine;
}

export function buildReview(
  items: readonly ReviewItem[],
  defaultCompany: string,
  draft: readonly DraftLine[],
  catalog: Catalog = demoCatalog,
): ReviewRow[] {
  const articlesByKey = new Map(catalog.articles.map((article) => [articleKey(article), article]));
  const companiesById = new Map(catalog.companies.map((company) => [company.id, company.name]));
  const categoriesById = new Map(catalog.categories.map((category) => [category.id, category]));
  const draftKeys = new Set(draft.map((line) => line.key));
  const seen = new Map<string, string>();
  return items.map((item): ReviewRow => {
    let companyId = item.companyId ?? defaultCompany;
    let article = articlesByKey.get(companyId + '/' + item.sku);
    let companyInferred = false;

    if (!article && item.companyId === null) {
      const candidates = catalog.articles.filter(({ sku }) => sku === item.sku);
      if (candidates.length === 1) {
        article = candidates[0];
        companyId = article.companyId;
        companyInferred = true;
      }
    }

    const company = companiesById.get(companyId) ?? '—';
    const base = {
      ...item,
      company,
      name: article?.name ?? '—',
      companyInferred,
      urgencyDropped: false,
    };
    const category = article && categoriesById.get(article.categoryId);
    if (!article || !category) {
      return {
        ...base,
        status: 'missing',
        message: 'Проверьте артикул или попросите менеджера добавить его в каталог.',
      };
    }

    const key = articleKey(article);
    const duplicate = seen.get(key);
    if (duplicate !== undefined) {
      return {
        ...base,
        status: 'duplicate',
        message: `Этот артикул уже есть выше (${duplicate}).`,
      };
    }
    seen.set(key, item.source);
    if (draftKeys.has(key)) {
      return { ...base, status: 'inOrder', message: 'Тираж можно изменить в заявке.' };
    }
    if (!Number.isSafeInteger(item.quantity)) {
      return { ...base, status: 'blocked', message: 'Слишком большой тираж.' };
    }

    const result = quote(
      item.quantity,
      category,
      item.quantity < category.minimumQuantity ? 'standard' : item.urgency,
    );
    const messages = {
      good: '',
      reduced: `От ${integer.format(minimumValid(category))} шт. — ${money.format(category.prices.standard)} за штуку.`,
      multiple: `Кратность ${integer.format(category.multiple)} шт.`,
      blocked: `Минимальный заказ — ${result.suggested === null ? '—' : integer.format(result.suggested)} шт.`,
    };
    const recommendation =
      result.suggested === null || result.status === 'good'
        ? undefined
        : {
            quantity: result.suggested,
            label:
              result.status === 'reduced'
                ? `Взять ${integer.format(result.suggested)} — по ${money.format(category.prices.standard)}`
                : `Применить ${integer.format(result.suggested)}`,
          };
    const draftLine =
      result.canAdd && result.unitPrice !== null
        ? {
            key,
            sku: item.sku,
            company,
            name: article.name,
            quantity: item.quantity,
            urgency: result.urgency,
            unitPrice: result.unitPrice,
            total: roundMoney(item.quantity * result.unitPrice),
          }
        : undefined;
    return {
      ...base,
      status: result.status,
      message: messages[result.status],
      recommendation,
      draftLine,
      urgencyDropped: !!draftLine && result.urgency !== item.urgency,
    };
  });
}
