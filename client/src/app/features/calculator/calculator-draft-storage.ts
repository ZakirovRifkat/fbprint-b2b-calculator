import type { DraftLine } from './calculator-draft';

// Демо-цены и артикулы Angular не должны попадать в черновик действующего сайта.
export const DRAFT_STORAGE_KEY = 'fbprint-angular-demo-order-v1';

/** null обозначает повреждённый снимок, пустой массив — очищенный черновик. */
export function readDraftSnapshot(raw: string | null): readonly DraftLine[] | null {
  if (raw === null) return [];
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!Array.isArray(value)) return null;
  const keys = new Set<string>();
  return value.filter((line): line is DraftLine => {
    if (!isDraftLine(line) || keys.has(line.key)) return false;
    keys.add(line.key);
    return true;
  });
}

function isDraftLine(value: unknown): value is DraftLine {
  if (!value || typeof value !== 'object') return false;
  const { key, sku, name, company, quantity, urgency, unitPrice, total } =
    value as Partial<DraftLine>;
  return (
    typeof key === 'string' &&
    key.length > 0 &&
    typeof sku === 'string' &&
    typeof name === 'string' &&
    typeof company === 'string' &&
    typeof quantity === 'number' &&
    Number.isSafeInteger(quantity) &&
    quantity > 0 &&
    (urgency === 'standard' || urgency === 'urgent' || urgency === 'emergency') &&
    typeof unitPrice === 'number' &&
    Number.isFinite(unitPrice) &&
    unitPrice >= 0 &&
    typeof total === 'number' &&
    Number.isFinite(total) &&
    total >= 0
  );
}
