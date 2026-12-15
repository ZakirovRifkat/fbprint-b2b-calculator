import type { PriceCategory } from '../../../../../js/pricing.js';

// Центральные правила остаются в общей реализации, которую использует и текущий калькулятор.
export {
  freeDeliveryFrom,
  minimumValid,
  quote,
  searchLimit,
  stepQuantity,
  urgencyLabels,
} from '../../../../../js/pricing.js';
export type { Urgency } from '../../../../../js/pricing.js';
export { integer, money, plural, roundMoney } from '../../../../../js/format.js';

export interface Company {
  readonly customer?: string;
  readonly id: string;
  readonly name: string;
}

export interface Category extends PriceCategory {
  readonly id: string;
  readonly size: string;
  readonly color: string;
}

export interface Article {
  readonly companyId: string;
  readonly sku: string;
  readonly categoryId: string;
  readonly name: string;
}

export interface Catalog {
  readonly version?: string;
  readonly companies: readonly Company[];
  readonly categories: readonly Category[];
  readonly articles: readonly Article[];
}

// Явная демо-подстановка до подключения каталога Angular.
export const emptyCatalog: Catalog = { companies: [], categories: [], articles: [] };

export const demoCatalog: Catalog = {
  companies: [
    { id: 'demo_a', name: 'Демо-компания А' },
    { id: 'demo_b', name: 'Демо-компания Б' },
  ],
  categories: [
    {
      id: '1',
      size: '80х120',
      color: 'Текст с фоном',
      minimumQuantity: 4000,
      multiple: 4000,
      prices: { standard: 1, urgent: 1.5, emergency: 2 },
      reducedRun: { minQuantity: 1000, maxQuantity: 3999, price: 1.4 },
    },
    {
      id: '2',
      size: '60х100',
      color: 'Ч/Б',
      minimumQuantity: 6000,
      multiple: 6000,
      prices: { standard: 0.5, urgent: 0.75, emergency: 1 },
      reducedRun: { minQuantity: 2000, maxQuantity: 5999, price: 0.7 },
    },
    {
      id: '3',
      size: 'D80',
      color: 'Цветная',
      minimumQuantity: 5000,
      multiple: 2500,
      prices: { standard: 2, urgent: 3, emergency: 4 },
      reducedRun: null,
    },
  ],
  articles: [
    { companyId: 'demo_a', sku: '1001', categoryId: '1', name: 'Демо-этикетка «Салат»' },
    { companyId: 'demo_a', sku: '1002', categoryId: '2', name: 'Демо-этикетка «Суп»' },
    { companyId: 'demo_a', sku: '1003', categoryId: '3', name: 'Демо-этикетка «Стикер»' },
    { companyId: 'demo_b', sku: '2001', categoryId: '1', name: 'Демо-этикетка «Сэндвич»' },
    { companyId: 'demo_b', sku: '2002', categoryId: '2', name: 'Демо-этикетка «Каша»' },
  ],
};

export function articleKey(article: Article): string {
  return `${article.companyId}/${article.sku}`;
}

function searchKey(value: string): string {
  return value.toLocaleLowerCase('ru-RU').replace(/ё/g, 'е');
}

export function matchingArticles(articles: readonly Article[], companyId: string, query: string) {
  const key = searchKey(query.trim());
  return articles.filter(
    (article) =>
      article.companyId === companyId &&
      (searchKey(article.sku).includes(key) || searchKey(article.name).includes(key)),
  );
}
