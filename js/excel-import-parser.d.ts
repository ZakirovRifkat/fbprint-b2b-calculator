import type { Urgency } from './pricing.js';

export interface ImportCompany {
  readonly id: string;
  readonly name: string;
}

export interface ImportedItem {
  readonly companyId: string | null;
  readonly sku: string;
  readonly quantity: number;
  readonly urgency: Urgency;
  readonly source: string;
}

export function quantityValue(value: unknown): number;

export function parseImportRows(
  rows: readonly (readonly unknown[])[],
  sourceName: string,
  fallbackCompanyId?: string | null,
  companies?: readonly ImportCompany[],
): ImportedItem[];

export function readImportFile(
  file: File,
  companies?: readonly ImportCompany[],
): Promise<ImportedItem[]>;
