export const integer: Intl.NumberFormat;
export const money: Intl.NumberFormat;

export function roundMoney(value: number): number;
export function plural(
  value: number,
  one: string,
  few: string,
  many: string,
): string;
