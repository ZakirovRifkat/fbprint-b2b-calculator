interface WorkbookLine {
  readonly company: string;
  readonly urgency: string;
  readonly sku: string;
  readonly name: string;
  readonly quantity: number;
  readonly unitPrice: number;
  readonly total: number;
  readonly size?: string;
}

interface Workbook {
  readonly xlsx: { writeBuffer(): Promise<ArrayBuffer> };
}

export function workbookBase64(workbook: Workbook): Promise<string>;
export function draftWorkbookName(date?: Date): string;
export function buildOrderWorkbook(lines: readonly WorkbookLine[]): Promise<Workbook>;
export function saveWorkbook(book: Workbook, fileName: string): Promise<void>;
