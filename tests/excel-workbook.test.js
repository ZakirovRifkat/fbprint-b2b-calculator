import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import vm from 'node:vm';
import { buildOrderWorkbook, draftWorkbookName } from '../js/excel-workbook.js';

test('книга заявки сохраняет отдельные листы, формулы и скрытый размер', async () => {
  const module = { exports: {} };
  const context = {
    module, exports: module.exports, self: {}, window: {}, console, process,
    setTimeout, clearTimeout, setImmediate, TextEncoder, TextDecoder, Buffer, Promise,
    Uint8Array, ArrayBuffer, DataView
  };
  context.globalThis = context;
  vm.runInNewContext(
    readFileSync(new URL('../assets/vendor/exceljs.min.js', import.meta.url), 'utf8'),
    context
  );
  const ExcelJS = module.exports;
  globalThis.window = { ExcelJS };

  const line = {
    company: 'Компания А', urgency: 'urgent', sku: '001', name: 'Этикетка',
    quantity: 3000, unitPrice: 1.4, total: 4200, size: '80х120'
  };
  try {
    const book = await buildOrderWorkbook([line, { ...line, company: 'Компания Б', sku: '002' }]);
    const saved = new ExcelJS.Workbook();
    await saved.xlsx.load(await book.xlsx.writeBuffer());
    assert.deepEqual(Array.from(saved.worksheets, ({ name }) => name), ['Компания А', 'Компания Б']);
    const sheet = saved.getWorksheet('Компания А');
    assert.equal(sheet.getCell('B2').value, '001');
    assert.equal(sheet.getCell('G2').value, '80х120');
    assert.equal(sheet.getColumn(7).hidden, true);
    assert.equal(sheet.getCell('F2').value.formula, 'ROUND(D2*E2,2)');
    assert.equal(sheet.getCell('F3').value.result, 4200);
    assert.equal(draftWorkbookName(new Date(2026, 11, 14)), 'fbprint-order-2026-12-14.xlsx');
  } finally {
    delete globalThis.window;
  }
});
