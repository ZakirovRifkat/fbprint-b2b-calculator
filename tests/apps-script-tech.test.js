// Техтаблица: действие techData в поддельном Apps Script — листы «Формы» и «Машины», категории с материалом
// и намоткой, артикулы с машиной и печатью.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DISK_ROOT, GF, TEST_PASSWORDS, defaultSheets, loadCodeGs, makeSheet, plain } from './gas-harness.js';

const ADMIN = TEST_PASSWORDS.admin;
const CLIENT = TEST_PASSWORDS.client;
const FORMS = ['Размер', 'Машина', 'Рапорт, мм', 'Кол-во рядов', 'Кол-во на форме', 'Ширина материала, мм'];
const MACHINES = ['Машина', 'Краски', 'Ширина материала от, мм', 'Ширина материала до, мм', 'Валы, мм', 'Круглые'];
// «Категории» как в таблице: A–R с переносами строк в заголовках, дальше S «Материал» и T «Намотка».
const CATEGORIES = ['Категория', 'Размер\nэтикетки', 'Цветность', 'Стоимость\n(руб/шт)*', 'Минимальный\nтираж', 'Кол-во\nв\nроле', 'Кол-во\nручьев', 'Кратность\nкол-ва',
  '', 'Экстренный\nзаказ *', '', 'Срочный\nзаказ *', '', 'Сниженное\nкол-во\nтиража', '', '', '', 'Стоимость\nсниженного\nтиража', 'Материал', 'Намотка'];
const categoryRow = (id, size, color, roll, lanes, material, winding) => [id, size, color, 1, 1000, roll, lanes, '', '', 2, '', 1.5, '', 'от', '', 'до', '', 1.35, material, winding];

// Лист «Артикулы» как в таблице: A–H, затем «Машина» и «Печать»; компания строки — префикс в B.
function articles(items) {
  return makeSheet(GF, [
    ['', '', '', '', '', 'Артикулы'],
    ['Категория', 'Площадка', 'Арт.', 'Размер\nэтикетки', 'Цветность', 'Наименование', 'Тираж', 'Макет', 'Машина', 'Печать'],
    ...items.map(([place, sku, category, machine = '', print = '']) => [category, place, sku, '', '', `Этикетка ${sku}`, '', '', machine, print])
  ]);
}

function sheets(change = {}) {
  const all = defaultSheets();
  all['Категории'] = makeSheet('Категории', [CATEGORIES,
    categoryRow(1, '80 х 120', 'Цветная', 1400, 3, 'Термо Топ', 2),
    categoryRow(2, '80 х 120', 'Ч/Б', 1400, 3, 'п/гл', '4'),
    categoryRow(3, '60 х 330', 'Цветная', '', '', '', ''),
    ['* — примечание под таблицей'],
    ['ВАЖНО!']
  ]);
  all['Формы'] = makeSheet('Формы', [FORMS,
    ['80х120', 'Gallus', 247.65, 2, 4, 170],
    ['80х120', 'Nilpeter', '238,125', 3, 6, 255],
    ['', '', '', '', '', ''],
    ['70х60', 'Gallus', 355.6, 2, 10, 145]
  ]);
  all['Машины'] = makeSheet('Машины', [MACHINES,
    ['Nilpeter', 'Pantones, 698, Черн.', 165, 260, '238,125; 295,275', 'да'],
    ['Gallus', 'CMYK, Черн.', 85, 170, '247,65; 279,4; 355,6', 'да'],
    ['CDS', '', '', '', '', '']
  ]);
  all[GF] = articles([['ГФ', '10165', 1, 'Nilpeter', '698'], ['ГФ', '10167', 2], ['ГФ', '', 1, 'Gallus', 'CMYK'], ['ГФ', '19743', '', 'Gallus', 'CMYK'], ['СВ', '19018', 2, 'Nilpeter', 'Черн.']]);
  return Object.assign(all, change);
}

const call = (h, password = ADMIN) => plain(h.call({ action: 'techData', password }));

test('techData: только администратору', () => {
  assert.equal(call(loadCodeGs({ sheets: sheets() }), CLIENT).error.code, 'ADMIN_REQUIRED');
});

test('techData: «Формы» с числами из текста, пустые строки пропускаются', () => {
  const reply = call(loadCodeGs({ sheets: sheets() }));
  assert.equal(reply.ok, true);
  assert.deepEqual(reply.forms, [
    { size: '80х120', machine: 'Gallus', rapport: 247.65, lanes: 2, perForm: 4, width: 170 },
    { size: '80х120', machine: 'Nilpeter', rapport: 238.125, lanes: 3, perForm: 6, width: 255 },
    { size: '70х60', machine: 'Gallus', rapport: 355.6, lanes: 2, perForm: 10, width: 145 }
  ]);
  assert.equal(reply.sizes, undefined);
  assert.equal(reply.prints, undefined);
});

test('techData: категории — размер, цветность, шт. в роле, ручьи, материал, намотка; примечания не берутся', () => {
  const reply = call(loadCodeGs({ sheets: sheets() }));
  assert.deepEqual(reply.categories, [
    { id: '1', size: '80 х 120', color: 'Цветная', roll: 1400, lanes: 3, material: 'Термо Топ', winding: 2 },
    { id: '2', size: '80 х 120', color: 'Ч/Б', roll: 1400, lanes: 3, material: 'п/гл', winding: 4 },
    { id: '3', size: '60 х 330', color: 'Цветная', roll: null, lanes: null, material: '', winding: null }
  ]);
});

test('techData: в «Категориях» нет «Материала» и «Намотки» — пусто, остальное читается', () => {
  const old = makeSheet('Категории', [CATEGORIES.slice(0, 18), categoryRow(1, '80 х 120', 'Цветная', 1400, 3, '', '').slice(0, 18)]);
  const reply = call(loadCodeGs({ sheets: sheets({ 'Категории': old }) }));
  assert.deepEqual(reply.categories, [{ id: '1', size: '80 х 120', color: 'Цветная', roll: 1400, lanes: 3, material: '', winding: null }]);
});

test('techData: «Машины» — краски через запятую, пределы, валы через «;», круглые; пустое — null', () => {
  const reply = call(loadCodeGs({ sheets: sheets() }));
  assert.deepEqual(reply.machines, [
    { name: 'Nilpeter', paints: ['Pantones', '698', 'Черн.'], widthMin: 165, widthMax: 260, rapports: [238.125, 295.275], round: true },
    { name: 'Gallus', paints: ['CMYK', 'Черн.'], widthMin: 85, widthMax: 170, rapports: [247.65, 279.4, 355.6], round: true },
    { name: 'CDS', paints: [], widthMin: null, widthMax: null, rapports: [], round: null }
  ]);
});

test('techData: артикулы с категорией, машиной и печатью; строка без артикула не берётся', () => {
  const reply = call(loadCodeGs({ sheets: sheets() }));
  assert.deepEqual(reply.articles, [
    { company: 'Глобал Фуд', prefix: 'ГФ', sku: '10165', category: '1', machine: 'Nilpeter', print: '698', layout: '' },
    { company: 'Глобал Фуд', prefix: 'ГФ', sku: '10167', category: '2', machine: '', print: '', layout: '' },
    { company: 'Глобал Фуд', prefix: 'ГФ', sku: '19743', category: '', machine: 'Gallus', print: 'CMYK', layout: '' },
    { company: 'Студия Вкуса', prefix: 'СВ', sku: '19018', category: '2', machine: 'Nilpeter', print: 'Черн.', layout: '' }
  ]);
  assert.deepEqual(reply.printed, []);
});

test('techData: файл макета по правилу сборки заявки; Диск не настроен — значение H, layoutsChecked: false', () => {
  const reply = call(loadCodeGs({ sheets: sheets(), layouts: ['ГФ_10165_3_80x120.jpg', 'СВ_19018_80x120.jpg', 'ГФ_19743_1.jpg', 'ГФ_19743_2.jpg'] }));
  assert.equal(reply.layoutsChecked, true);
  assert.deepEqual(reply.articles.map(item => [item.sku, item.layout]), [['10165', 'ГФ_10165_3_80x120.jpg'], ['10167', ''], ['19743', ''], ['19018', 'СВ_19018_80x120.jpg']]);
  const noDisk = call(loadCodeGs({ sheets: sheets(), props: { YANDEX_DISK_TOKEN: null } }));
  assert.equal(noDisk.layoutsChecked, false);
});

test('markPrinted: отметка «Напечатан» на «Макетах» и в свойствах JPEG только у неотмеченных; techData отдаёт её и старый лист', () => {
  const h = loadCodeGs({ sheets: sheets(), layouts: [] });
  const file = `${DISK_ROOT}/ГФ/ГФ_10165/ГФ_10165_3_80x120.jpg`;
  [`${DISK_ROOT}/ГФ`, `${DISK_ROOT}/ГФ/ГФ_10165`].forEach(p => h.disk.addDir(p));
  h.disk.addFile(file);
  h.sheets['Макеты'] = makeSheet('Макеты', [
    ['Компания', 'Артикул', 'Название', 'Размер', 'Версия', 'Файл', 'Исходник', 'Загрузил', 'Дата', 'PDF', 'Напечатан'],
    ['ГФ', '10165', '', '80х120', '3', 'ГФ_10165_3_80x120.jpg', '', 'админ', '', '', '']
  ]);
  const mark = body => h.call({ action: 'markPrinted', password: ADMIN, ...body });
  assert.equal(h.call({ action: 'markPrinted', password: CLIENT, orders: ['FB-0041'], items: [] }).error.code, 'ADMIN_REQUIRED');
  assert.equal(mark({ orders: [], items: [{ layout: 'a.jpg' }] }).error.code, 'PRINTED_INVALID');
  const item = { company: 'Глобал Фуд', sku: '10165', layout: 'ГФ_10165_3_80x120.jpg' };
  assert.deepEqual(plain(mark({ orders: ['FB-0041', 'FB-0043'], items: [item] })), { ok: true, added: 1 });
  const [value, date] = h.sheets['Макеты'].data[1].slice(10, 12);
  assert.equal(value, 'FB-0041, FB-0043');
  assert.match(date, /^\d\d\.\d\d\.\d{4}$/);
  assert.equal(h.sheets['Макеты'].data[0][11], 'Дата печати');
  assert.equal(h.disk.props(file).fbprint_printed, `${value} · ${date}`);
  // Уже отмечен — не меняется.
  assert.deepEqual(plain(mark({ orders: ['FB-0050'], items: [item] })), { ok: true, added: 0 });
  assert.equal(h.sheets['Макеты'].data[1][10], value);
  // Старый лист «Напечатано» тоже читается, пока он есть.
  h.sheets['Напечатано'] = makeSheet('Напечатано', [['Макет', 'Компания', 'Артикул', 'Заявки', 'Дата'], ['ГФ_10167_80x120.jpg', 'ГФ', '10167', 'История технолога', '09.05.2026']]);
  assert.deepEqual(plain(call(h).printed), [
    { layout: 'ГФ_10165_3_80x120.jpg', orders: ['FB-0041', 'FB-0043'] },
    { layout: 'ГФ_10167_80x120.jpg', orders: [] }
  ]);
});

test('удаление последней версии: вернувшаяся из «Архива» берёт отметку о печати из свойств своего JPEG', () => {
  const h = loadCodeGs({ sheets: sheets(), layouts: [] });
  const folder = `${DISK_ROOT}/ГФ/ГФ_10165`;
  [`${DISK_ROOT}/ГФ`, folder, `${folder}/Архив`].forEach(p => h.disk.addDir(p));
  h.disk.addFile(`${folder}/ГФ_10165_4_80x120.jpg`);
  h.disk.addFile(`${folder}/Архив/ГФ_10165_3_80x120.jpg`);
  h.call({ action: 'layouts', password: ADMIN });
  const admin = body => plain(h.call({ password: ADMIN, ...body }));
  h.sheets['Макеты'] = makeSheet('Макеты', [
    ['Компания', 'Артикул', 'Название', 'Размер', 'Версия', 'Файл', 'Исходник', 'Загрузил', 'Дата', 'PDF', 'Напечатан'],
    ['ГФ', '10165', '', '80х120', '4', 'ГФ_10165_4_80x120.jpg', '', 'админ', '', '', '']
  ]);
  // Версия 3 печаталась: отметка есть только в свойстве файла в «Архиве».
  h.disk.handle(`https://cloud-api.yandex.net/v1/disk/resources?path=${encodeURIComponent(`${folder}/Архив/ГФ_10165_3_80x120.jpg`)}`, { method: 'patch', headers: { Authorization: `OAuth ${h.disk.validToken}` }, payload: JSON.stringify({ custom_properties: { fbprint_printed: 'FB-0030 · 01.12.2026' } }) });
  assert.equal(admin({ action: 'deleteLayoutVersion', company: 'ГФ', sku: '10165', version: 4 }).current, 'ГФ_10165_3_80x120.jpg');
  const sheet = h.sheets['Макеты'].data;
  const row = sheet.find(r => r[1] === '10165');
  assert.equal(row[sheet[0].indexOf('Напечатан')], 'FB-0030');
  assert.equal(row[sheet[0].indexOf('Дата печати')], '01.12.2026');
});

test('techData: столбцы ищутся по заголовкам, необязательные столбцы «Машин» можно убрать', () => {
  const reply = call(loadCodeGs({ sheets: sheets({
    'Формы': makeSheet('Формы', [['Машина', 'Размер', 'Рапорт, мм', 'Кол-во рядов', 'Кол-во на форме', 'Ширина материала, мм'], ['CDS', 'D=10', 220, 3, 54, 45]]),
    'Машины': makeSheet('Машины', [['Машина'], ['CDS']])
  }) }));
  assert.deepEqual(reply.forms, [{ size: 'D=10', machine: 'CDS', rapport: 220, lanes: 3, perForm: 54, width: 45 }]);
  assert.deepEqual(reply.machines, [{ name: 'CDS', paints: [], widthMin: null, widthMax: null, rapports: [], round: null }]);
});

test('techData: нет листа или обязательного столбца — TECH_READ_FAILED с причиной', () => {
  const noColumn = call(loadCodeGs({ sheets: sheets({ 'Формы': makeSheet('Формы', [FORMS.map(name => (name === 'Машина' ? 'Печатная машина' : name))]) }) }));
  assert.equal(noColumn.error.code, 'TECH_READ_FAILED');
  assert.equal(noColumn.error.message, 'Не удалось прочитать данные техтаблицы: на листе «Формы» нет столбца «Машина»');
  const all = sheets();
  delete all['Машины'];
  const noSheet = call(loadCodeGs({ sheets: all }));
  assert.equal(noSheet.error.message, 'Не удалось прочитать данные техтаблицы: нет листа «Машины»');
});
