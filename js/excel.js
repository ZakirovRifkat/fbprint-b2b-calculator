// Выгрузка заявки в Excel в действующем калькуляторе.
import { state } from './state.js';
import { orderHasProblems } from './order.js';
import { toast } from './toast.js';
import { buildOrderWorkbook as buildWorkbook, draftWorkbookName, saveWorkbook, workbookBase64 } from './excel-workbook.js';

export { loadExcelJs } from './excel-loader.js';
export { addCompanySheet, saveWorkbook } from './excel-workbook.js';

export function buildOrderWorkbook(lines = state.order) {
  return buildWorkbook(lines);
}

// Книга в base64 — для запроса к серверу. lines — позиции черновика или отправленной заявки.
export async function orderFileBase64(lines = state.order) {
  return workbookBase64(await buildOrderWorkbook(lines));
}

export async function downloadExcel() {
  if (!state.order.length) {
    toast('Добавьте в заявку хотя бы одну позицию.');
    return;
  }
  if (orderHasProblems()) return;
  await saveOrderWorkbook(state.order, draftWorkbookName());
}

// Файл отправленной заявки: те же листы и столбцы, имя — как у файла менеджеру («FB-0042 от 09.11.2026.xlsx»).
export function downloadSentOrderExcel(number, lines) {
  return saveOrderWorkbook(lines, `${number.replace(/[\\/:*?"<>|]/g, ' ')}.xlsx`);
}

async function saveOrderWorkbook(lines, fileName) {
  try {
    await saveWorkbook(await buildOrderWorkbook(lines), fileName);
    toast('Файл Excel скачан.');
  } catch (error) {
    toast(`${error.message}. Попробуйте ещё раз.`, { persist: true });
  }
}
