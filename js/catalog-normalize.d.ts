import type { PriceCategory } from './pricing.js';

export function normalizeCatalog(raw: unknown): {
  readonly schemaVersion: number;
  readonly version: string;
  readonly companies: readonly { readonly id: string; readonly name: string; readonly customer: string }[];
  readonly categories: readonly (PriceCategory & {
    readonly id: string;
    readonly customer: string;
    readonly size: string;
    readonly color: string;
    readonly rollQuantity: number | null;
    readonly lanes: number | null;
  })[];
  readonly articles: readonly {
    readonly companyId: string;
    readonly sku: string;
    readonly categoryId: string;
    readonly name: string;
  }[];
};
