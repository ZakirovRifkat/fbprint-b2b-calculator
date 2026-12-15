import { loadExcelJs } from './excel-loader.js';

// Разбор .xlsx для обоих клиентов. Каталог компаний передаёт вызывающий.
export const looseText = value => String(value ?? '').toLocaleLowerCase('ru-RU').replace(/ё/g, 'е').replace(/[^a-zа-я0-9]/g, '');

// Значение ячейки ExcelJS: формулы, форматированный текст и гиперссылки — к простому значению.
export function cellValue(value) {
  if (value === null || value === undefined) return '';
  if (value instanceof Date) return '';
  if (typeof value === 'object') {
    if ('result' in value) return cellValue(value.result);
    if (Array.isArray(value.richText)) return value.richText.map(part => part.text).join('');
    if ('text' in value) return String(value.text);
    return '';
  }
  return value;
}

export function skuText(value) {
  return String(value ?? '').trim().replace(/\.0+$/, '');
}

export function quantityValue(value) {
  const parsed = typeof value === 'number' ? value : Number(String(value ?? '').replace(/[\s\u00a0]/g, '').replace(',', '.'));
  return Number.isFinite(parsed) && parsed > 0 ? Math.round(parsed) : 0;
}

export function urgencyValue(value) {
  const key = looseText(value);
  return key.includes('экстр') ? 'emergency' : key.includes('сроч') ? 'urgent' : 'standard';
}

export function companyByName(value, companies) {
  const key = looseText(value);
  return key ? companies.find(item => looseText(item.name) === key) ?? null : null;
}

export function guessLayout(cells) {
  const filled = cells.map((value, index) => [value, index]).filter(([value]) => String(value).trim() !== '');
  const quantity = filled.slice(1).find(([value]) => quantityValue(value) > 0);
  if (!filled.length || !quantity) return null;
  const urgency = filled.slice(1).find(([value]) => /сроч|экстр|станд/i.test(String(value)));
  return { sku: filled[0][1], quantity: quantity[1], urgency: urgency ? urgency[1] : -1, companyId: null };
}

// rows — массив строк, строка — массив значений ячеек. Возвращает позиции {companyId, sku, quantity, urgency, source}.
export function parseImportRows(rows, sourceName, fallbackCompanyId = null, companies = []) {
  const items = [];
  let layout = null;
  rows.forEach((row, index) => {
    const cells = Array.from(row ?? [], cellValue);
    const keys = cells.map(looseText);
    const skuColumn = keys.findIndex(key => key === 'код' || key === 'арт' || key.startsWith('артикул') || key === 'кодтовара');
    if (skuColumn >= 0) {
      const quantity = keys.findIndex((key, column) => column !== skuColumn && /тираж|заказ|колич|колво|шт/.test(key) && !/цен|стоим|сумм/.test(key));
      const urgency = keys.findIndex((key, column) => column !== skuColumn && /срок|срочн/.test(key));
      const company = cells.map(value => companyByName(value, companies)).find(Boolean);
      layout = { sku: skuColumn, quantity, urgency, companyId: company?.id ?? fallbackCompanyId };
      return;
    }
    const current = layout ?? guessLayout(cells);
    if (!current || current.quantity < 0) return;
    const sku = skuText(cells[current.sku]);
    const quantity = quantityValue(cells[current.quantity]);
    // Строки без цифр в коде — подписи и «Итого», без тиража — пустые.
    if (!/\d/.test(sku) || !quantity) return;
    items.push({
      companyId: current.companyId ?? fallbackCompanyId,
      sku,
      quantity,
      urgency: current.urgency >= 0 ? urgencyValue(cells[current.urgency]) : 'standard',
      source: `${sourceName}строка ${index + 1}`
    });
  });
  return items;
}

export async function readImportFile(file, companies = []) {
  const ExcelJS = await loadExcelJs();
  const book = new ExcelJS.Workbook();
  try {
    await book.xlsx.load(await file.arrayBuffer());
  } catch {
    throw new Error('Не удалось прочитать файл. Сохраните таблицу в формате .xlsx и попробуйте снова.');
  }
  const sheets = book.worksheets
    .filter(sheet => !sheet.state || sheet.state === 'visible')
    .map(sheet => {
      const rows = [];
      sheet.eachRow({ includeEmpty: true }, (row, number) => {
        rows[number - 1] = Array.from(row.values).slice(1);
      });
      return { name: sheet.name, rows: Array.from(rows, row => row ?? []) };
    })
    .map(sheet => ({ ...sheet, items: parseImportRows(sheet.rows, '', companyByName(sheet.name, companies)?.id ?? null, companies) }))
    .filter(sheet => sheet.items.length);
  // Название листа нужно в подписи строки, только если позиции нашлись на нескольких листах.
  return sheets.flatMap(sheet => sheet.items.map(item => (sheets.length > 1 ? { ...item, source: `лист «${sheet.name}», ${item.source}` } : item)));
}
