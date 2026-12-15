export type Urgency = "standard" | "urgent" | "emergency";

export interface PriceCategory {
  readonly minimumQuantity: number;
  readonly multiple: number;
  readonly prices: Readonly<Record<Urgency, number>>;
  readonly reducedRun: {
    minQuantity: number;
    maxQuantity: number;
    price: number;
  } | null;
}

export interface Quote {
  readonly status: "blocked" | "reduced" | "multiple" | "good";
  readonly tone: "danger" | "warning" | "good";
  readonly title: string;
  readonly message: string;
  readonly suggested: number | null;
  readonly benefit?: string | null;
  readonly canAdd: boolean;
  readonly urgency: Urgency;
  readonly unitPrice: number | null;
}

export const searchLimit: number;
export const freeDeliveryFrom: number;
export const urgencyLabels: Readonly<Record<Urgency, string>>;
export const conditionLabels: Readonly<
  Record<"good" | "multiple" | "reduced", string>
>;

export function minimumValid(category: PriceCategory): number;
export function quote(
  value: number,
  category: PriceCategory,
  urgency: Urgency,
): Quote;
export function stepQuantity(
  value: number,
  category: PriceCategory,
  direction: 1 | -1,
): number;
