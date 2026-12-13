/** Разряды — неразрывным пробелом, как на сайте (FMT-01). */
export const NUMBER_GROUP_SEPARATOR = ' ';

/** Граница числа по умолчанию: дальше целые в JS считаются неточно. */
export const NUMBER_LIMIT = Number.MAX_SAFE_INTEGER;

/** Сколько знаков после точки в записи числа. */
export function fractionDigits(value: number): number {
  if (!Number.isFinite(value)) {
    return 0;
  }
  const text = String(Math.abs(value));
  const exp = text.indexOf('e-');
  if (exp >= 0) {
    // 1e-7, 1.5e-7: знаков — показатель плюс знаки мантиссы.
    const mantissa = text.slice(0, exp);
    const dot = mantissa.indexOf('.');
    return Number(text.slice(exp + 2)) + (dot < 0 ? 0 : mantissa.length - dot - 1);
  }
  const dot = text.indexOf('.');
  return dot < 0 ? 0 : text.length - dot - 1;
}

/** Округление до `digits` знаков после запятой, половина — вверх по модулю. */
export function roundTo(value: number, digits: number): number {
  const safe = Math.max(0, Math.min(Math.trunc(digits), 20));
  // Через запись с e: 1.005 → 1.01, а не 1.00, как дал бы toFixed.
  const shifted = Math.round(Number(`${Math.abs(value)}e${safe}`));
  const result = Math.sign(value) * Number(`${shifted}e-${safe}`);
  return result === 0 ? 0 : result;
}

/**
 * Сумма без хвостов двоичной дроби: `0,1 + 0,2` даёт `0,3`. Знаков после запятой — столько,
 * сколько у слагаемых.
 */
export function addStep(value: number, delta: number): number {
  return roundTo(value + delta, Math.max(fractionDigits(value), fractionDigits(delta)));
}

/** Значение в пределах `[min, max]`. */
export function clampNumber(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

/** Настройки разбора числа. */
export interface ParseNumberOptions {
  /** Сколько знаков после запятой. 0 — только целые: запятая и точка выбрасываются. */
  readonly decimals: number;
  /** Можно ли минус в начале текста. */
  readonly allowNegative: boolean;
}

/**
 * Число из текста поля. `null` — в тексте нет ни одной цифры.
 *
 * - `decimals = 0` — как тираж на сайте (FIELD-18, QTY-02): все не-цифры выбрасываются.
 *   «12 500», «1 000 шт.», «1.000», «1,000» → 1000.
 * - `decimals > 0` — как цены категории (FIELD-18): пробелы и прочие символы выбрасываются,
 *   первая запятая или точка — дробная часть, остальные разделители выбрасываются.
 *   «1,5» и «1.5» → 1,5; «1 000,25» → 1000,25. Дробь округляется до `decimals` знаков.
 * - Минус — только первым знаком (после пробелов) и только при `allowNegative`.
 */
export function parseNumber(text: string, options: ParseNumberOptions): number | null {
  const negative = options.allowNegative && /^\s*[-−–]/.test(text);
  let result: number;
  if (options.decimals <= 0) {
    const digits = text.replace(/\D/g, '');
    if (!digits) {
      return null;
    }
    result = Number(digits);
  } else {
    const cleaned = text.replace(/[^\d.,]/g, '');
    const separator = cleaned.search(/[.,]/);
    const whole = (separator < 0 ? cleaned : cleaned.slice(0, separator)).replace(/\D/g, '');
    const fraction = separator < 0 ? '' : cleaned.slice(separator + 1).replace(/\D/g, '');
    if (!whole && !fraction) {
      return null;
    }
    result = roundTo(Number(`${whole || '0'}.${fraction || '0'}`), options.decimals);
  }
  return negative && result !== 0 ? -result : result;
}

/**
 * Текст числа по-русски: разряды неразрывным пробелом, дробь через запятую, без нулей
 * в конце дроби. Знаков дроби — сколько есть у числа, без обрезки. `null` — пустая строка.
 */
export function formatNumber(value: number | null): string {
  if (value === null || !Number.isFinite(value)) {
    return '';
  }
  const abs = Math.abs(value);
  const [whole, fraction = ''] = abs.toFixed(Math.min(fractionDigits(abs), 20)).split('.');
  const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, NUMBER_GROUP_SEPARATOR);
  const trimmed = fraction.replace(/0+$/, '');
  return `${value < 0 ? '−' : ''}${grouped}${trimmed ? `,${trimmed}` : ''}`;
}
