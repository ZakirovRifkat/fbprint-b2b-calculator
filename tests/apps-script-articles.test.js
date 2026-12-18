// Вкладка «Артикулы» у администратора: articleLayouts и layoutPreviews в поддельном Apps Script.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DISK_ORDERS, DISK_ROOT, GF, SV, TEST_PASSWORDS, defaultSheets, loadCodeGs, makeSheet, plain } from './gas-harness.js';

const ADMIN = TEST_PASSWORDS.admin;
const CLIENT = TEST_PASSWORDS.client;
const LAYOUTS = ['ГФ_10165_3_80x120.jpg', 'ГФ_10350_1.jpg', 'ГФ_10350_2.jpg', 'ГФ_15053_D35.jpg', 'ГФ_10338_D80.jpg'];
const path = name => `${DISK_ROOT}/${name}`;

test('articleLayouts: только администратору и только с токеном Диска', () => {
  const h = loadCodeGs({ layouts: LAYOUTS });
  assert.equal(h.call({ action: 'articleLayouts', password: CLIENT }).error.code, 'ADMIN_REQUIRED');
  assert.equal(h.call({ action: 'layoutPreviews', password: CLIENT, paths: [path('ГФ_10165_3_80x120.jpg')] }).error.code, 'ADMIN_REQUIRED');
  assert.deepEqual(h.disk.requests, []);

  const noToken = loadCodeGs({ props: { YANDEX_DISK_TOKEN: null } });
  assert.equal(noToken.call({ action: 'articleLayouts', password: ADMIN }).error.code, 'LAYOUTS_NOT_CONFIGURED');
});

test('articleLayouts: каждый артикул листа со своим макетом, проблемой и номером строки', () => {
  const h = loadCodeGs({ layouts: LAYOUTS, sheetOptions: { layoutColumn: true, gfLayouts: { 10338: 'ГФ_10338_old.jpg' } } });
  const reply = h.call({ action: 'articleLayouts', password: ADMIN });
  assert.equal(reply.ok, true);
  assert.equal(reply.role, 'admin');
  assert.equal(reply.files, LAYOUTS.length);
  assert.deepEqual(reply.companies.map(c => c.id), ['ГФ', 'СВ']);

  const find = (companyId, sku) => reply.articles.filter(a => a.companyId === companyId && a.sku === sku);
  const [first] = find('ГФ', '10165');
  assert.equal(first.row, 3);
  assert.equal(first.name, 'Этикетка 10165');
  assert.equal(first.layout, 'ГФ_10165_3_80x120.jpg');
  assert.equal(first.path, path('ГФ_10165_3_80x120.jpg'));
  assert.equal(first.problem, '');
  assert.equal(first.category, '1');
  assert.equal(first.layoutCell, 'ГФ_10165_3_80x120.jpg');
  assert.deepEqual(plain(reply.fileNames), [...LAYOUTS].sort());
  assert.match(first.url, /^https:\/\/disk\.yandex\.ru\/client\/disk\/.+\?idApp=client&dialog=slider&idDialog=%2Fdisk%2F/);
  assert.equal(decodeURIComponent(first.url.split('idDialog=')[1]), `/disk/${path('ГФ_10165_3_80x120.jpg').slice('disk:/'.length)}`);

  // Один номер у двух компаний: файл ищется с префиксом своей компании. «ГФ_15053…» — только у ГФ.
  assert.equal(find('ГФ', '15053')[0].layout, 'ГФ_15053_D35.jpg');
  assert.equal(find('СВ', '15053')[0].problem, 'missing');
  // Два файла с номером 10350, а «Макет» пуст — макета нет: по номеру файл не ищется.
  assert.deepEqual(plain(find('ГФ', '10350')[0]).candidates, []);
  assert.equal(find('ГФ', '10350')[0].problem, 'missing');
  assert.equal(find('ГФ', '10350')[0].url, '');
  // Файла нет вовсе.
  assert.equal(find('ГФ', '10003')[0].problem, 'missing');
  // В колонке «Макет» имя, которого нет на Диске.
  assert.equal(find('ГФ', '10338')[0].problem, 'notFound');
  // Артикул дважды на листе — обе строки в списке.
  assert.deepEqual(find('ГФ', '19743').map(a => a.row), [13, 14]);
});

test('articleLayouts: Диск не принимает токен — понятная ошибка', () => {
  const h = loadCodeGs({ layouts: LAYOUTS });
  h.disk.validToken = 'other';
  const reply = h.call({ action: 'articleLayouts', password: ADMIN });
  assert.equal(reply.error.code, 'ARTICLES_READ_FAILED');
  assert.match(reply.error.message, /YANDEX_DISK_TOKEN/);
});

test('layoutPreviews: картинка с токеном, потом из кэша без Диска', () => {
  const h = loadCodeGs({ layouts: LAYOUTS });
  const file = path('ГФ_10165_3_80x120.jpg');
  const reply = h.call({ action: 'layoutPreviews', password: ADMIN, paths: [file, file] });
  assert.equal(reply.ok, true);
  assert.deepEqual(Object.keys(reply.previews), [file]);
  assert.equal(reply.previews[file], `data:image/jpeg;base64,${Buffer.from(file, 'utf8').toString('base64')}`);
  assert.deepEqual(h.disk.previewDownloads, [file]);
  assert.equal(h.disk.requests.find(r => r.kind === 'previewInfo').query.preview_size, 'M');

  const before = h.disk.requests.length;
  const again = h.call({ action: 'layoutPreviews', password: ADMIN, paths: [file] });
  assert.equal(again.previews[file], reply.previews[file]);
  assert.equal(h.disk.requests.length, before);
  assert.deepEqual(h.disk.previewDownloads, [file]);
});

test('layoutPreviews: путь вне папки макетов и несуществующий файл — пустая строка, Диск не трогается зря', () => {
  const h = loadCodeGs({ layouts: LAYOUTS });
  h.disk.addDir(DISK_ORDERS);
  h.disk.addFile(`${DISK_ORDERS}/секрет.jpg`);
  const outside = [`${DISK_ORDERS}/секрет.jpg`, `${DISK_ROOT}/../секрет.jpg`, 'disk:/секрет.jpg'];
  const missing = path('ГФ_99999_1.jpg');
  const reply = h.call({ action: 'layoutPreviews', password: ADMIN, paths: [...outside, missing] });
  assert.deepEqual(plain(reply.previews), Object.fromEntries([...outside, missing].map(p => [p, ''])));
  assert.deepEqual(h.disk.requests.map(r => r.query.path), [missing]);
  assert.deepEqual(h.disk.previewDownloads, []);
});

test('layoutPreviews: размер XL для просмотра крупно, неизвестный размер — M; кэш у размеров свой', () => {
  const h = loadCodeGs({ layouts: LAYOUTS });
  const file = path('ГФ_10165_3_80x120.jpg');
  assert.equal(h.call({ action: 'layoutPreviews', password: ADMIN, paths: [file] }).size, 'M');
  const big = h.call({ action: 'layoutPreviews', password: ADMIN, paths: [file], size: 'XL' });
  assert.equal(big.size, 'XL');
  assert.ok(big.previews[file].startsWith('data:image/jpeg;base64,'));
  assert.equal(h.call({ action: 'layoutPreviews', password: ADMIN, paths: [file], size: 'XXXL' }).size, 'M');
  const sizes = h.disk.requests.filter(r => r.kind === 'previewInfo').map(r => r.query.preview_size);
  assert.deepEqual(sizes, ['M', 'XL']);
});

test('layoutPreviews: не больше 12 путей за запрос', () => {
  const names = Array.from({ length: 15 }, (_, i) => `ГФ_${20000 + i}_1.jpg`);
  const h = loadCodeGs({ layouts: names });
  const reply = h.call({ action: 'layoutPreviews', password: ADMIN, paths: names.map(path) });
  assert.equal(Object.keys(reply.previews).length, 12);
  assert.equal(h.disk.previewDownloads.length, 12);
});

test('layoutPreviews: токен не принят — ошибка, а не пустые картинки', () => {
  const h = loadCodeGs({ layouts: LAYOUTS });
  h.disk.validToken = 'other';
  const reply = h.call({ action: 'layoutPreviews', password: ADMIN, paths: [path('ГФ_10165_3_80x120.jpg')] });
  assert.equal(reply.error.code, 'LAYOUT_PREVIEW_FAILED');
});

// ───── Изменение артикулов ─────

const article = (over = {}) => ({ category: '1', sku: '30001', size: '80 х 120', color: 'Цветная', name: 'ЭТИКЕТКА НОВАЯ', layout: '', ...over });
const sheetRow = (h, name, row) => h.sheets[name].data[row - 1];

test('saveArticle: только администратору', () => {
  const h = loadCodeGs();
  assert.equal(h.call({ action: 'saveArticle', password: CLIENT, company: 'ГФ', article: article() }).error.code, 'ADMIN_REQUIRED');
  assert.equal(h.call({ action: 'deleteArticle', password: CLIENT, company: 'ГФ', row: 3, sku: '10165' }).error.code, 'ADMIN_REQUIRED');
});

test('saveArticle: новый артикул — строка в конце листа своей компании, с площадкой и числами', () => {
  const h = loadCodeGs();
  const before = h.sheets[SV].data.length;
  // «Макет» из формы не пишется: его ставит только загрузка файла.
  const reply = h.call({ action: 'saveArticle', password: ADMIN, company: 'СВ', article: article({ layout: 'СВ_30001_1.jpg' }) });
  assert.equal(reply.ok, true);
  assert.equal(reply.row, before + 1);
  // Размер и цветность — из категории 1 («80x120», «цвет»), а не из формы.
  assert.deepEqual(plain(sheetRow(h, SV, reply.row)), [1, 'СВ', 30001, '80x120', 'цвет', 'ЭТИКЕТКА НОВАЯ', '', '']);
  // Каталог сразу видит новый артикул.
  const catalog = h.call({ action: 'catalog', password: CLIENT });
  assert.ok(catalog.articles.some(a => a.companyId === 'СВ' && a.sku === '30001'));
});

test('saveArticle: проверка полей, категории и повтора артикула', () => {
  const h = loadCodeGs();
  const save = over => h.call({ action: 'saveArticle', password: ADMIN, company: 'ГФ', article: article(over) }).error;
  assert.equal(save({ sku: '' }).code, 'ARTICLE_INVALID');
  assert.equal(save({ sku: '30 001' }).code, 'ARTICLE_INVALID');
  assert.equal(save({ sku: 'ГФ_30001' }).code, 'ARTICLE_INVALID');
  assert.equal(save({ name: '  ' }).code, 'ARTICLE_INVALID');
  assert.match(save({ category: '' }).message, /Укажите категорию/);
  assert.match(save({ category: '99' }).message, /Категории 99 нет/);
  const twin = save({ sku: '10165' });
  assert.equal(twin.code, 'ARTICLE_DUPLICATE');
  assert.match(twin.message, /строка 3/);
  assert.equal(h.call({ action: 'saveArticle', password: ADMIN, company: 'nobody', article: article() }).error.code, 'ARTICLE_INVALID');
  // У другой компании тот же артикул можно.
  assert.equal(h.call({ action: 'saveArticle', password: ADMIN, company: 'СВ', article: article({ sku: '10165' }) }).ok, true);
});

test('saveArticle: правка строки на месте; сдвинутая строка не перезаписывается', () => {
  const h = loadCodeGs();
  sheetRow(h, GF, 4)[6] = 5000; // «Тираж» в G сайт не трогает
  const reply = h.call({ action: 'saveArticle', password: ADMIN, company: 'ГФ', row: 4, originalSku: '10167', article: article({ sku: '10167', name: 'НОВОЕ ИМЯ', run: '1' }) });
  assert.equal(reply.ok, true);
  assert.deepEqual(plain(sheetRow(h, GF, 4)), [1, 'ГФ', 10167, '80x120', 'цвет', 'НОВОЕ ИМЯ', 5000, '']);
  const stale = h.call({ action: 'saveArticle', password: ADMIN, company: 'ГФ', row: 4, originalSku: '10165', article: article() });
  assert.equal(stale.error.code, 'ARTICLE_CHANGED');
  // Смена артикула на занятый — отказ; существующий дубль 19743 правке своей строки не мешает.
  assert.equal(h.call({ action: 'saveArticle', password: ADMIN, company: 'ГФ', row: 4, originalSku: '10167', article: article({ sku: '10165' }) }).error.code, 'ARTICLE_DUPLICATE');
  // Старый дубль 19743: категория обязательна, а вторую строку с категорией сохранить нельзя (сломала бы каталог).
  // Такую строку правят в таблице.
  const rows19743 = h.sheets[GF].data.map((r, i) => (r[2] === '19743' ? i + 1 : 0)).filter(Boolean);
  h.sheets[GF].data[rows19743[1] - 1][0] = '';
  const save19743 = (row, category) => h.call({ action: 'saveArticle', password: ADMIN, company: 'ГФ', row, originalSku: '19743', article: article({ sku: '19743', category }) });
  assert.equal(save19743(rows19743[1], '').error.code, 'ARTICLE_INVALID');
  assert.equal(save19743(rows19743[0], '1').ok, true);
  const twin = save19743(rows19743[1], '1').error;
  assert.equal(twin.code, 'ARTICLE_DUPLICATE');
  assert.match(twin.message, new RegExp(`строка ${rows19743[0]}`));
});

// Листы как в таблице сейчас: у артикулов I «Машина», J «Печать»; лист «Машины» с красками.
function sheetsWithMachines() {
  const all = defaultSheets({ layoutColumn: true });
  [GF, SV].forEach(name => {
    const data = all[name].data;
    data[1].push('Машина', 'Печать');
    data.slice(2).forEach(row => { row[8] = ''; row[9] = ''; });
  });
  all[GF].data[2][8] = 'Nilpeter';
  all[GF].data[2][9] = 'Черн.';
  all['Машины'] = makeSheet('Машины', [
    ['Машина', 'Краски', 'Ширина материала от, мм'],
    ['Nilpeter', 'Pantones, Черн.', 165],
    ['Gallus', 'CMYK, Pantones, Черн.', 85]
  ]);
  return all;
}

test('articleLayouts: машина и печать артикула и список машин с красками', () => {
  const h = loadCodeGs({ sheets: sheetsWithMachines(), layouts: LAYOUTS });
  const reply = h.call({ action: 'articleLayouts', password: ADMIN });
  assert.deepEqual(plain(reply.machines), [{ name: 'Nilpeter', paints: ['Pantones', 'Черн.'] }, { name: 'Gallus', paints: ['CMYK', 'Pantones', 'Черн.'] }]);
  const first = reply.articles.find(a => a.companyId === 'ГФ' && a.row === 3);
  assert.deepEqual([first.machine, first.print], ['Nilpeter', 'Черн.']);
  assert.deepEqual([reply.articles[1].machine, reply.articles[1].print], ['', '']);
});

test('saveArticle: машина и печать обязательны, печать — из красок машины, пишутся в свои столбцы', () => {
  const h = loadCodeGs({ sheets: sheetsWithMachines() });
  const save = over => h.call({ action: 'saveArticle', password: ADMIN, company: 'ГФ', article: article(over) });
  assert.match(save({}).error.message, /машину/);
  assert.match(save({ machine: 'Xerox', print: 'CMYK' }).error.message, /Машины «Xerox» нет/);
  assert.equal(save({ machine: 'Gallus' }).error.message, 'Укажите печать');
  assert.match(save({ machine: 'Nilpeter', print: 'CMYK' }).error.message, /Nilpeter не печатает «CMYK»/);
  const reply = save({ machine: 'Gallus', print: 'CMYK' });
  assert.equal(reply.ok, true);
  const row = sheetRow(h, GF, reply.row);
  assert.deepEqual(plain(row.slice(8, 10)), ['Gallus', 'CMYK']);
  // Правка строки меняет машину и печать.
  const edited = h.call({ action: 'saveArticle', password: ADMIN, company: 'ГФ', row: 3, originalSku: '10165', article: article({ sku: '10165', machine: 'Gallus', print: 'Pantones' }) });
  assert.equal(edited.ok, true);
  assert.deepEqual(plain(sheetRow(h, GF, 3).slice(8, 10)), ['Gallus', 'Pantones']);
});

test('пиклист «Печать»: отдаётся в articleLayouts; печать не из пиклиста не сохраняется; без листа — не проверяется', () => {
  const all = sheetsWithMachines();
  all['Пиклисты'] = makeSheet('Пиклисты', [
    ['Цветность', 'Материал', 'Печать'],
    ['Цветная', 'Термо Топ', 'CMYK'],
    ['Ч/Б', '', 'Черн.'],
    ['', '', 'CMYK']
  ]);
  const h = loadCodeGs({ sheets: all, layouts: LAYOUTS });
  const lists = h.call({ action: 'articleLayouts', password: ADMIN }).picklists;
  assert.deepEqual(plain(lists), { color: ['Цветная', 'Ч/Б'], material: ['Термо Топ'], print: ['CMYK', 'Черн.'] });
  const save = over => h.call({ action: 'saveArticle', password: ADMIN, company: 'ГФ', article: article(over) });
  // Pantones Gallus печатает, но в пиклисте его нет.
  assert.equal(save({ machine: 'Gallus', print: 'Pantones' }).error.message, 'Печати «Pantones» нет на листе «Пиклисты». Выберите вариант из списка или добавьте новый на лист');
  assert.equal(save({ machine: 'Gallus', print: 'CMYK' }).ok, true);
  // Без листа «Пиклисты» — null, печать проверяется только по краскам машины.
  const old = loadCodeGs({ sheets: sheetsWithMachines(), layouts: LAYOUTS });
  assert.deepEqual(plain(old.call({ action: 'articleLayouts', password: ADMIN }).picklists), { color: null, material: null, print: null });
});

test('deleteArticle: удаляет строку, только если в ней тот же артикул', () => {
  const h = loadCodeGs();
  assert.equal(h.call({ action: 'deleteArticle', password: ADMIN, company: 'ГФ', row: 3, sku: '10167' }).error.code, 'ARTICLE_CHANGED');
  assert.equal(h.call({ action: 'deleteArticle', password: ADMIN, company: 'ГФ', row: 99, sku: '10165' }).error.code, 'ARTICLE_CHANGED');
  const reply = h.call({ action: 'deleteArticle', password: ADMIN, company: 'ГФ', row: 3, sku: '10165' });
  assert.equal(reply.ok, true);
  assert.equal(sheetRow(h, GF, 3)[2], '10167');
  assert.ok(!h.sheets[GF].data.some(r => r[2] === '10165'));
});

// ───── Загрузка макета и статус заявки ─────

const JPG = Buffer.from('fake jpg bytes').toString('base64');

test('layoutSizePart и layoutFileVersion: часть имени с размером и номер версии из имени', () => {
  const h = loadCodeGs();
  assert.equal(h.ctx.layoutSizePart('80 х 120'), '80x120');
  assert.equal(h.ctx.layoutSizePart('40,5 × 95,6'), '40,5x95,6');
  assert.equal(h.ctx.layoutSizePart(' D80 '), 'D80');
  assert.equal(h.ctx.layoutSizePart('60_70/1'), '60701');
  assert.equal(h.ctx.layoutFileVersion('ГФ_10165_12_80x120.jpg'), 12);
});

test('saveArticle: правка не трогает «Макет», даже если форма прислала другое имя', () => {
  const h = loadCodeGs({ layouts: LAYOUTS, sheetOptions: { layoutColumn: true, gfLayouts: { 10165: 'ГФ_10165_3_80x120.jpg' } } });
  const row = h.sheets[GF].data.findIndex(r => r[2] === '10165') + 1;
  const reply = h.call({ action: 'saveArticle', password: ADMIN, company: 'ГФ', row, originalSku: '10165', article: article({ sku: '10165', layout: 'чужой.jpg' }) });
  assert.equal(reply.ok, true);
  assert.equal(h.sheets[GF].data[row - 1][7], 'ГФ_10165_3_80x120.jpg');
});

test('setOrderStatus: «Отгружено» и обратно, только администратору', () => {
  const h = loadCodeGs();
  const sent = h.order([['Глобал Фуд', '10165']]);
  assert.equal(h.call({ action: 'setOrderStatus', password: CLIENT, number: sent.number, shipped: true }).error.code, 'ADMIN_REQUIRED');
  assert.equal(h.call({ action: 'setOrderStatus', password: ADMIN, number: 'nope', shipped: true }).error.code, 'INVALID_ORDER_NUMBER');
  assert.equal(h.call({ action: 'setOrderStatus', password: ADMIN, number: 'FB-9999 от 01.01.2026', shipped: true }).error.code, 'ORDER_NOT_FOUND');
  assert.equal(h.call({ action: 'setOrderStatus', password: ADMIN, number: sent.number, shipped: true }).status, 'shipped');
  assert.equal(h.rowOf(sent.number)[4], 'Отгружено');
  assert.equal(h.call({ action: 'orders', password: CLIENT }).orders[0].status, 'shipped');
  assert.equal(h.call({ action: 'setOrderStatus', password: ADMIN, number: sent.number, shipped: false }).status, '');
  assert.equal(h.rowOf(sent.number)[4], '');
});

// ───── Письмо заказчику ─────

const XLSX = Buffer.from('PK\u0003\u0004 fake xlsx').toString('base64');
const SHIP = '2026-11-27'; // пятница

// Две заявки одного дня с готовыми папками; в папке первой — 11 файлов, второй — 1.
function emailSetup() {
  const h = loadCodeGs();
  const first = h.order([['Глобал Фуд', '10165']]);
  const second = h.order([['Студия Вкуса', '15053']]);
  [[first, 'https://yadi.sk/d/first', 11], [second, 'https://yadi.sk/d/second', 1]].forEach(([sent, url, count]) => {
    const row = h.rowOf(sent.number);
    row[5] = url;
    const folder = `${DISK_ORDERS}/${h.ctx.orderFolderName(sent.number, h.fakes.Utilities.formatDate(row[1], 'Europe/Moscow', 'HH.mm.ss'))}`;
    h.disk.addDir(folder);
    for (let i = 1; i <= count; i++) h.disk.addFile(`${folder}/ГФ_${i}.jpg`);
  });
  const send = (over = {}) => h.call({
    action: 'sendCustomerEmail', password: ADMIN, numbers: [first.number, second.number], shipDate: SHIP, greeting: 'Светлана',
    files: { [first.number]: XLSX, [second.number]: XLSX }, ...over
  });
  return { h, first, second, send };
}

test('orderNumbersPhrase и тема: первый номер с «FB-», остальные цифрами, заявки одного дня вместе', () => {
  const h = loadCodeGs();
  const c = h.ctx;
  const n = (num, date = '24.11.2026') => `FB-${num} от ${date}`;
  assert.equal(c.orderNumbersPhrase([n('0022')]), 'FB-0022 от 24.11.2026');
  assert.equal(c.orderNumbersPhrase([n('0022'), n('0023')]), 'FB-0022 и 0023 от 24.11.2026');
  assert.equal(c.orderNumbersPhrase([n('0022'), n('0023'), n('0024')]), 'FB-0022, 0023 и 0024 от 24.11.2026');
  assert.equal(c.orderNumbersPhrase([n('0021', '23.11.2026'), n('0022'), n('0023')]), 'FB-0021 от 23.11.2026 и 0022 и 0023 от 24.11.2026');
  assert.equal(c.customerEmailSubject([n('0022'), n('0023'), n('0024')]), 'Заявки_FB-0022, 0023, 0024_от_24.11.26');
  assert.equal(c.customerEmailSubject([n('0022')]), 'Заявка_FB-0022_от_24.11.26');
  assert.equal(c.customerEmailSubject([n('0021', '23.11.2026'), n('0022')]), 'Заявки_FB-0021, 0022_от_23.11.26, 24.11.26');
});

test('shipDateText: «27/11 (пятница)», неверная дата — пусто', () => {
  const c = loadCodeGs().ctx;
  assert.equal(c.shipDateText('2026-11-27'), '27/11 (пятница)');
  assert.equal(c.shipDateText('2026-11-30'), '30/11 (понедельник)');
  assert.equal(c.shipDateText('2026-02-30'), '');
  assert.equal(c.shipDateText('27.11.2026'), '');
  assert.equal(c.shipDateText(''), '');
});

test('sendCustomerEmail: только администратору; номера, дата, обращение и таблицы проверяются до отправки', () => {
  const { h, first, second, send } = emailSetup();
  assert.equal(send({ password: CLIENT }).error.code, 'ADMIN_REQUIRED');
  assert.equal(send({ numbers: [] }).error.code, 'EMAIL_INVALID');
  assert.equal(send({ numbers: 'FB-0001' }).error.code, 'EMAIL_INVALID');
  assert.equal(send({ numbers: ['nope'] }).error.code, 'EMAIL_INVALID');
  assert.equal(send({ numbers: Array.from({ length: 21 }, (_, i) => `FB-${i}`) }).error.code, 'EMAIL_INVALID');
  assert.equal(send({ shipDate: '' }).error.message, 'Укажите плановую дату отгрузки');
  assert.equal(send({ shipDate: '2026-13-01' }).error.code, 'EMAIL_INVALID');
  assert.equal(send({ greeting: '  ' }).error.message, 'Укажите, к кому обращаемся в письме');
  assert.equal(send({ files: { [first.number]: XLSX } }).error.message, `Не приложилась таблица заявки: ${second.number}`);
  assert.equal(send({ files: { [first.number]: XLSX, [second.number]: Buffer.from('not zip').toString('base64') } }).error.code, 'EMAIL_INVALID');
  const missing = send({ numbers: [first.number, 'FB-9999 от 01.01.2026'], files: { [first.number]: XLSX, 'FB-9999 от 01.01.2026': XLSX } });
  assert.equal(missing.error.code, 'ORDER_NOT_FOUND');
  assert.match(missing.error.message, /FB-9999 от 01\.01\.2026/);
  h.rowOf(second.number)[5] = '';
  assert.equal(send().error.message, `Папка макетов ещё не готова: ${second.number}`);
  assert.equal(h.mail.length, 0);
});

test('sendCustomerEmail: письмо по шаблону менеджера, таблицы заявок во вложении, файлы посчитаны в папках', () => {
  const { h, first, second, send } = emailSetup();
  const reply = send({ numbers: [first.number, second.number, first.number] });
  assert.equal(reply.ok, true);
  assert.equal(reply.to, 'info@fb-print.ru');
  assert.deepEqual(plain(reply.numbers), [first.number, second.number]);
  assert.equal(h.mail.length, 1);
  const [letter] = h.mail;
  const [a, b] = [first.number, second.number].map(number => h.ctx.orderNumberParts(number));
  assert.equal(letter.to, 'info@fb-print.ru');
  assert.equal(letter.name, 'FB-print');
  assert.equal(letter.subject, `Заявки_${a.short}, ${b.digits}_от_${a.date.slice(0, 6)}${a.date.slice(8)}`);
  assert.equal(letter.body, [
    'Светлана,',
    '',
    `Получены заявки ${a.short} и ${b.digits} от ${a.date} (во вложении).`,
    'Заказ подтверждаю. Плановая дата отгрузки 27/11 (пятница).',
    '',
    `Макеты к заявке ${first.number}: 11 файлов.`,
    'https://yadi.sk/d/first',
    '',
    `Макеты к заявке ${second.number}: 1 файл.`,
    'https://yadi.sk/d/second'
  ].join('\n'));
  assert.match(letter.htmlBody, /<a href="https:\/\/yadi\.sk\/d\/first">https:\/\/yadi\.sk\/d\/first<\/a>/);
  assert.deepEqual(plain(letter.attachments.map(file => file.getName())), [`${first.number}.xlsx`, `${second.number}.xlsx`]);
  assert.equal(letter.attachments[0].getContentType(), 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
});

test('sendCustomerEmail: папку не посчитать — строка без числа файлов; одна заявка; лимит и сбой почты', () => {
  const { h, first, send } = emailSetup();
  h.disk.fail = req => (req.kind === 'list' ? 503 : null);
  assert.equal(send({ numbers: [first.number], greeting: 'Иван <Петрович>' }).ok, true);
  const [letter] = h.mail;
  assert.match(letter.subject, /^Заявка_FB-\d+_от_/);
  assert.match(letter.body, /^Иван <Петрович>,\n\nПолучена заявка FB-\d+ от [\d.]+ \(во вложении\)\./);
  assert.match(letter.body, new RegExp(`Макеты к заявке ${first.number}:\nhttps://yadi.sk/d/first$`));
  assert.match(letter.htmlBody, /^<p>Иван &lt;Петрович&gt;,<\/p>/);

  h.mailState.quota = 0;
  const quota = send();
  assert.equal(quota.error.code, 'EMAIL_SEND_FAILED');
  assert.match(quota.error.message, /лимит писем/);

  h.mailState.quota = 10;
  h.mailState.fail = 'Service invoked too many times';
  assert.equal(send().error.message, 'Письмо не отправлено: Service invoked too many times');
  assert.equal(h.mail.length, 1);
});

test('столбец «Версия»: articleLayouts пишет версию найденного файла, загрузка — новую версию у всех строк артикула', () => {
  const all = defaultSheets({ layoutColumn: true });
  [GF, SV].forEach(name => {
    const data = all[name].data;
    data[1].push('Версия');
    data.slice(2).forEach(row => { row[8] = ''; });
  });
  const h = loadCodeGs({ sheets: all, layouts: LAYOUTS });
  const reply = h.call({ action: 'articleLayouts', password: ADMIN });
  const first = reply.articles.find(item => item.companyId === 'ГФ' && item.sku === '10165');
  assert.deepEqual([first.layout, first.version], ['ГФ_10165_3_80x120.jpg', 3]);
  const gf = h.sheets[GF].data;
  const at = sku => gf.find(row => String(row[2]) === sku)?.[8];
  assert.equal(at('10165'), 3);
  // Файл без номера — версия 1; файла нет — пусто.
  assert.equal(at('10338'), 1);
  assert.equal(at('13470') ?? '', '');
});

test('layouts: макеты с листа «Макеты» — версии новые сверху, текущая из «Макета» артикула; только админу', () => {
  const h = loadCodeGs({ layouts: [...LAYOUTS, 'ГФ_10165_4_80x120.jpg'], sheetOptions: { layoutColumn: true, gfLayouts: { 10165: 'ГФ_10165_4_80x120.jpg' } } });
  h.sheets['Макеты'] = makeSheet('Макеты', [
    ['Компания', 'Артикул', 'Название', 'Размер', 'Версия', 'Файл', 'Спуск', 'Загрузил', 'Дата'],
    ['ГФ', '10165', '', '80х120', '3', 'ГФ_10165_3_80x120.jpg', '', 'перенос', ''],
    ['ГФ', '10165', '', '80х120', '4', 'ГФ_10165_4_80x120.jpg', '', 'админ', '08.12.2026'],
    ['ГФ', '10338', '', 'D80', '1', 'ГФ_пропал.jpg', '', 'дизайнер', '']
  ]);
  assert.equal(h.call({ action: 'layouts', password: CLIENT }).error.code, 'ADMIN_REQUIRED');
  const reply = plain(h.call({ action: 'layouts', password: ADMIN }));
  assert.equal(reply.ok, true);
  const [article, named] = reply.layouts;
  assert.deepEqual([article.company, article.sku, article.name, article.current], ['ГФ', '10165', 'Этикетка 10165', 'ГФ_10165_4_80x120.jpg']);
  assert.deepEqual(article.versions.map(v => [v.version, v.file, v.by, v.missing]), [[4, 'ГФ_10165_4_80x120.jpg', 'админ', false], [3, 'ГФ_10165_3_80x120.jpg', 'перенос', false]]);
  assert.equal(article.versions[0].path, path('ГФ_10165_4_80x120.jpg'));
  // Файла нет на Диске — missing.
  assert.deepEqual([named.sku, named.versions[0].missing], ['10338', true]);
});

test('layoutImage: сам JPEG из папки макетов в base64; не картинка и чужой путь — ошибка', () => {
  const h = loadCodeGs({ layouts: LAYOUTS });
  assert.equal(h.call({ action: 'layoutImage', password: CLIENT, path: path('ГФ_10165_3_80x120.jpg') }).error.code, 'ADMIN_REQUIRED');
  const ok = plain(h.call({ action: 'layoutImage', password: ADMIN, path: path('ГФ_10165_3_80x120.jpg') }));
  assert.equal(ok.name, 'ГФ_10165_3_80x120.jpg');
  assert.equal(ok.type, 'image/jpeg');
  assert.equal(Buffer.from(ok.data, 'base64').toString('utf8'), path('ГФ_10165_3_80x120.jpg'));
  assert.match(plain(h.call({ action: 'layoutImage', password: ADMIN, path: 'disk:/Личное/паспорт.jpg' })).error.message, /нет в папке макетов/);
  assert.match(plain(h.call({ action: 'layoutImage', password: ADMIN, path: path('ГФ_10165_3_80x120.pdf') })).error.message, /только картинку JPEG/);
  assert.match(plain(h.call({ action: 'layoutImage', password: ADMIN, path: path('ГФ_нет.jpg') })).error.message, /уже нет/);
});

test('layoutDownload: ссылка Яндекса только на файл из папки макетов', () => {
  const h = loadCodeGs({ layouts: LAYOUTS });
  assert.equal(h.call({ action: 'layoutDownload', password: CLIENT, path: path('ГФ_10165_3_80x120.jpg') }).error.code, 'ADMIN_REQUIRED');
  const ok = plain(h.call({ action: 'layoutDownload', password: ADMIN, path: path('ГФ_10165_3_80x120.jpg') }));
  assert.ok(ok.href.startsWith('https://downloader.disk.yandex.ru/'));
  assert.match(plain(h.call({ action: 'layoutDownload', password: ADMIN, path: 'disk:/Личное/паспорт.jpg' })).error.message, /нет в папке макетов/);
  assert.match(plain(h.call({ action: 'layoutDownload', password: ADMIN, path: path('ГФ_нет.jpg') })).error.message, /уже нет/);
});

// Раздел «Макеты»: браузер кладёт файлы на Диск сам — в тесте это addFile после layoutUploadStart.
const layoutsSheetOf = h => h.sheets['Макеты'].data;
const seedLayouts = h => {
  h.sheets['Макеты'] = makeSheet('Макеты', [
    ['Компания', 'Артикул', 'Название', 'Размер', 'Версия', 'Файл', 'Спуск', 'Загрузил', 'Дата'],
    ['ГФ', '10165', '', '80х120', '3', 'ГФ_10165_3_80x120.jpg', '', 'перенос', '']
  ]);
};

test('layoutUploadStart/Finish: новая версия — JPEG, PDF и спуск в папку макета, строка на «Макеты», «Макет» артикула', () => {
  const h = loadCodeGs({ layouts: LAYOUTS, sheetOptions: { layoutColumn: true } });
  seedLayouts(h);
  const admin = body => plain(h.call({ password: ADMIN, ...body }));
  const folder = `${DISK_ROOT}/ГФ/ГФ_10165`;
  assert.equal(h.call({ action: 'layoutUploadStart', password: CLIENT, company: 'ГФ', sku: '10165', layoutFile: 'a.jpg' }).error.code, 'ADMIN_REQUIRED');
  assert.match(admin({ action: 'layoutUploadStart', company: 'ГФ', sku: '10165', layoutFile: 'a.png' }).error.message, /JPEG/);
  assert.match(admin({ action: 'layoutUploadStart', company: 'ГФ', sku: '10165', pdfFile: 'a.jpg' }).error.message, /PDF/);
  assert.match(admin({ action: 'layoutUploadStart', company: 'ГФ', sku: '10165', sourceFile: 'a.docx' }).error.message, /Спуск/);
  const start = admin({ action: 'layoutUploadStart', company: 'ГФ', sku: '10165', layoutFile: 'Новый макет.JPEG', pdfFile: 'печать.PDF', sourceFile: 'Салат финал.ai' });
  assert.equal(start.ok, true);
  assert.deepEqual([start.version, start.file, start.pdf, start.source], [4, 'ГФ_10165_4_80x120.jpg', 'ГФ_10165_4_80x120.pdf', 'ГФ_10165_4_80x120.ai']);
  assert.deepEqual(start.uploads.map(u => [u.kind, u.path]), [['layout', `${folder}/ГФ_10165_4_80x120.jpg`], ['pdf', `${folder}/ГФ_10165_4_80x120.pdf`], ['source', `${folder}/ГФ_10165_4_80x120.ai`]]);
  assert.ok(start.uploads.every(u => u.href.startsWith('https://')));
  const finish = { action: 'layoutUploadFinish', company: 'ГФ', sku: '10165', size: '80х120', version: 4, file: start.file, pdf: start.pdf, source: start.source };
  // Файл не дошёл — версия не пишется.
  assert.match(admin(finish).error.message, /не дошёл/);
  start.uploads.forEach(u => h.disk.addFile(u.path));
  assert.equal(admin(finish).ok, true);
  // На листе одна строка на макет: строка версии 3 удалена, осталась строка версии 4.
  assert.equal(layoutsSheetOf(h).filter(r => r[1] === '10165').length, 1);
  const header = layoutsSheetOf(h)[0];
  const row = layoutsSheetOf(h).find(r => r[1] === '10165');
  assert.deepEqual(['Файл', 'PDF', 'Спуск', 'Загрузил'].map(t => row[header.indexOf(t)]), ['ГФ_10165_4_80x120.jpg', 'ГФ_10165_4_80x120.pdf', 'ГФ_10165_4_80x120.ai', 'админ']);
  assert.equal(h.sheets[GF].data[2][7], 'ГФ_10165_4_80x120.jpg');
  // PDF у версии уже есть — второй с тем же именем не принимается.
  assert.match(admin({ action: 'layoutUploadStart', company: 'ГФ', sku: '10165', pdfFile: 'правка.pdf' }).error.message, /уже есть ГФ_10165_4_80x120\.pdf/);
  // Только спуск другого типа — к последней версии.
  const only = admin({ action: 'layoutUploadStart', company: 'ГФ', sku: '10165', sourceFile: 'правка.eps' });
  assert.deepEqual([only.version, only.file, only.pdf, only.source], [4, '', '', 'ГФ_10165_4_80x120.eps']);
  assert.ok(only.uploads.every(u => u.path.startsWith(`${folder}/`)));
});

test('deleteLayoutVersion: только последняя версия; у артикула встаёт предыдущая из «Архива», нет её — «Макет» пустой', () => {
  const folder = `${DISK_ROOT}/ГФ/ГФ_10165`;
  const h = loadCodeGs({ layouts: [], sheetOptions: { layoutColumn: true, gfLayouts: { 10165: 'ГФ_10165_4_80x120.jpg' } } });
  [`${DISK_ROOT}/ГФ`, folder, `${folder}/Архив`].forEach(p => h.disk.addDir(p));
  ['ГФ_10165_4_80x120.jpg', 'ГФ_10165_4_80x120.ai'].forEach(n => h.disk.addFile(`${folder}/${n}`));
  ['ГФ_10165_3_80x120.jpg', 'ГФ_10165_3_80x120.pdf', 'ГФ_10165_2_80x120.jpg'].forEach(n => h.disk.addFile(`${folder}/Архив/${n}`));
  h.sheets['Макеты'] = makeSheet('Макеты', [
    ['Компания', 'Артикул', 'Название', 'Размер', 'Версия', 'Файл', 'Спуск', 'Загрузил', 'Дата', 'PDF'],
    ['ГФ', '10165', '', '80х120', '4', 'ГФ_10165_4_80x120.jpg', 'ГФ_10165_4_80x120.ai', 'админ', '09.12.2026', '']
  ]);
  const admin = body => plain(h.call({ password: ADMIN, ...body }));
  assert.equal(admin({ action: 'deleteLayoutVersion', company: 'ГФ', sku: '10165', version: 3 }).error.code, 'LAYOUT_CHANGED');
  // Версия 4 стоит у артикула — всё равно удаляется; актуальной становится 3 из «Архива» (с её PDF).
  const done = admin({ action: 'deleteLayoutVersion', company: 'ГФ', sku: '10165', version: 4 });
  assert.deepEqual(done.trashed, ['ГФ_10165_4_80x120.jpg', 'ГФ_10165_4_80x120.ai']);
  assert.equal(done.current, 'ГФ_10165_3_80x120.jpg');
  assert.deepEqual(h.disk.filesIn(folder).sort(), ['ГФ_10165_3_80x120.jpg', 'ГФ_10165_3_80x120.pdf']);
  const rows = layoutsSheetOf(h).filter(r => r[1] === '10165');
  const header = layoutsSheetOf(h)[0];
  assert.deepEqual(rows.map(r => [r[header.indexOf('Версия')], r[header.indexOf('Файл')], r[header.indexOf('PDF')], r[header.indexOf('Дата')]]), [['3', 'ГФ_10165_3_80x120.jpg', 'ГФ_10165_3_80x120.pdf', '']]);
  assert.equal(h.sheets[GF].data[2][7], 'ГФ_10165_3_80x120.jpg');
  // Удаляем и её — из «Архива» возвращается 2; удаляем 2 — версий нет, «Макет» пустой.
  assert.equal(admin({ action: 'deleteLayoutVersion', company: 'ГФ', sku: '10165', version: 3 }).current, 'ГФ_10165_2_80x120.jpg');
  assert.equal(admin({ action: 'deleteLayoutVersion', company: 'ГФ', sku: '10165', version: 2 }).current, '');
  assert.equal(h.sheets[GF].data[2][7], '');
  assert.equal(layoutsSheetOf(h).filter(r => r[1] === '10165').length, 0);
  // Версий не осталось: пустой «Архив» и пустая папка макета — в корзину Диска (с 18.12.2026).
  assert.ok(h.disk.trash.includes(`${folder}/Архив`));
  assert.ok(h.disk.trash.includes(folder));
});

test('новая версия: прежние файлы макета уходят в «Архив» его папки; удаление последней возвращает предыдущую', () => {
  const folder = `${DISK_ROOT}/ГФ/ГФ_10165`;
  const h = loadCodeGs({ layouts: [], sheetOptions: { layoutColumn: true, gfLayouts: { 10165: 'ГФ_10165_3_80x120.jpg' } } });
  h.disk.addDir(`${DISK_ROOT}/ГФ`);
  h.disk.addDir(folder);
  ['ГФ_10165_3_80x120.jpg', 'ГФ_10165_3_80x120.ai', 'ГФ_10165_2_80x120.jpg'].forEach(name => h.disk.addFile(`${folder}/${name}`));
  seedLayouts(h);
  const admin = body => plain(h.call({ password: ADMIN, ...body }));
  // PDF у новой версии — по желанию, как и спуск (с 18.12.2026; с 11.12.2026 был обязателен).
  assert.equal(admin({ action: 'layoutUploadStart', company: 'ГФ', sku: '10165', layoutFile: 'новый.jpg' }).ok, true);
  const start = admin({ action: 'layoutUploadStart', company: 'ГФ', sku: '10165', layoutFile: 'новый.jpg', pdfFile: 'новый.pdf' });
  assert.equal(start.version, 4);
  start.uploads.forEach(u => h.disk.addFile(u.path));
  const done = admin({ action: 'layoutUploadFinish', company: 'ГФ', sku: '10165', size: '80х120', version: 4, file: start.file, pdf: start.pdf });
  assert.deepEqual(done.archived.sort(), ['ГФ_10165_2_80x120.jpg', 'ГФ_10165_3_80x120.ai', 'ГФ_10165_3_80x120.jpg']);
  assert.deepEqual(h.disk.filesIn(folder).sort(), ['ГФ_10165_4_80x120.jpg', 'ГФ_10165_4_80x120.pdf']);
  assert.deepEqual(h.disk.filesIn(`${folder}/Архив`).sort(), ['ГФ_10165_2_80x120.jpg', 'ГФ_10165_3_80x120.ai', 'ГФ_10165_3_80x120.jpg']);
  // На листе одна строка — актуальная версия 4.
  assert.deepEqual(admin({ action: 'layouts' }).layouts.find(l => l.sku === '10165').versions.map(v => v.version), [4]);
  // Версию 4 сделали ошибочно: «Макет» артикула вернули на 3 вручную, удаляем 4 — 3 возвращается из архива.
  h.sheets[GF].data[2][7] = 'ГФ_10165_3_80x120.jpg';
  assert.equal(admin({ action: 'deleteLayoutVersion', company: 'ГФ', sku: '10165', version: 4 }).ok, true);
  assert.deepEqual(h.disk.filesIn(folder).sort(), ['ГФ_10165_3_80x120.ai', 'ГФ_10165_3_80x120.jpg']);
});

test('layoutUploadStart: номер версии ставит скрипт, присланный номер не учитывается', () => {
  const h = loadCodeGs({ layouts: LAYOUTS });
  seedLayouts(h);
  const admin = body => plain(h.call({ password: ADMIN, ...body }));
  // Старшая версия ГФ 10165 — 3 (строки «Макетов» и файлы на Диске): новая — 4, даже если прислали 1 или 7.
  assert.equal(admin({ action: 'layoutUploadStart', company: 'ГФ', sku: '10165', version: 1, layoutFile: 'a.jpg', pdfFile: 'a.pdf' }).file, 'ГФ_10165_4_80x120.jpg');
  assert.equal(admin({ action: 'layoutUploadStart', company: 'ГФ', sku: '10165', version: 7, layoutFile: 'a.jpg', pdfFile: 'a.pdf' }).file, 'ГФ_10165_4_80x120.jpg');
  // Артикула нет на «Артикулах» — новый макет не создаётся.
  assert.match(admin({ action: 'layoutUploadStart', company: 'СВ', sku: '99999', size: '50x70', version: 1, layoutFile: 'b.jpg', pdfFile: 'b.pdf' }).error.message, /Артикула СВ 99999 нет на листе «Артикулы»/);
});

test('articleLayouts: категории для окна артикула — номер, размер, цветность, заказчик, без цен', () => {
  const h = loadCodeGs({ layouts: LAYOUTS });
  const reply = plain(h.call({ action: 'articleLayouts', password: ADMIN }));
  assert.ok(reply.categories.length > 0);
  reply.categories.forEach(category => assert.deepEqual(Object.keys(category).sort(), ['color', 'customer', 'id', 'size']));
  assert.ok(reply.categories.every(category => category.id && category.size));
});

test('спуск в PDF: имя с пометкой «_спуск», не совпадает с PDF версии; архив и возврат держат его с версией', () => {
  const h = loadCodeGs({ layouts: [] });
  const folder = `${DISK_ROOT}/ГФ/ГФ_10165`;
  [`${DISK_ROOT}/ГФ`, folder].forEach(p => h.disk.addDir(p));
  const admin = body => plain(h.call({ password: ADMIN, ...body }));
  const upload = (layoutFile, pdfFile, sourceFile) => {
    const start = admin({ action: 'layoutUploadStart', company: 'ГФ', sku: '10165', size: '80х120', layoutFile, pdfFile, sourceFile });
    assert.equal(start.error, undefined, JSON.stringify(start.error));
    start.uploads.forEach(u => h.disk.addFile(u.path));
    const done = admin({ action: 'layoutUploadFinish', company: 'ГФ', sku: '10165', size: start.size, version: start.version, file: start.file, pdf: start.pdf, source: start.source });
    assert.equal(done.error, undefined, JSON.stringify(done.error));
    return start;
  };
  const first = upload('a.jpg', 'печать.pdf', 'спуск.pdf');
  assert.equal(first.pdf, 'ГФ_10165_1_80x120.pdf');
  assert.equal(first.source, 'ГФ_10165_1_80x120_спуск.pdf');
  assert.deepEqual(h.disk.filesIn(folder).sort(), ['ГФ_10165_1_80x120.jpg', 'ГФ_10165_1_80x120.pdf', 'ГФ_10165_1_80x120_спуск.pdf']);
  // Новая версия: все три файла версии 1, включая спуск-PDF, уходят в «Архив».
  upload('b.jpg', 'b.pdf', '');
  assert.deepEqual(h.disk.filesIn(`${folder}/Архив`).sort(), ['ГФ_10165_1_80x120.jpg', 'ГФ_10165_1_80x120.pdf', 'ГФ_10165_1_80x120_спуск.pdf']);
  // Удалили версию 2 — версия 1 вернулась целиком, спуск и PDF разобраны верно.
  const back = admin({ action: 'deleteLayoutVersion', company: 'ГФ', sku: '10165', version: 2 });
  assert.equal(back.current, 'ГФ_10165_1_80x120.jpg');
  const sheet = h.sheets['Макеты'].data;
  const row = sheet.find(r => r[sheet[0].indexOf('Файл')] === 'ГФ_10165_1_80x120.jpg');
  assert.equal(row[sheet[0].indexOf('PDF')], 'ГФ_10165_1_80x120.pdf');
  assert.equal(row[sheet[0].indexOf('Спуск')], 'ГФ_10165_1_80x120_спуск.pdf');
});

test('saveArticle: макет уже лежит на Диске — прикрепляется к новому артикулу, строка на «Макеты», старые версии в «Архив»', () => {
  const h = loadCodeGs({ layouts: [] });
  const folder = `${DISK_ROOT}/ГФ/ГФ_30001`;
  [`${DISK_ROOT}/ГФ`, folder].forEach(p => h.disk.addDir(p));
  ['ГФ_30001_1_80x120.jpg', 'ГФ_30001_2_80x120.jpg', 'ГФ_30001_2_80x120.pdf', 'ГФ_30001_2_80x120_спуск.pdf'].forEach(name => h.disk.addFile(`${folder}/${name}`));
  const reply = plain(h.call({ action: 'saveArticle', password: ADMIN, company: 'ГФ', article: article() }));
  assert.equal(reply.ok, true);
  assert.deepEqual(reply.layout, { file: 'ГФ_30001_2_80x120.jpg', version: 2 });
  const row = h.sheets[GF].data[reply.row - 1];
  assert.equal(row[7], 'ГФ_30001_2_80x120.jpg');
  assert.deepEqual(h.disk.filesIn(`${folder}/Архив`), ['ГФ_30001_1_80x120.jpg']);
  const sheet = h.sheets['Макеты'].data;
  const line = sheet.find(r => r[sheet[0].indexOf('Файл')] === 'ГФ_30001_2_80x120.jpg');
  const at = title => line[sheet[0].indexOf(title)];
  assert.deepEqual([at('Версия'), at('PDF'), at('Спуск'), at('Загрузил')], ['2', 'ГФ_30001_2_80x120.pdf', 'ГФ_30001_2_80x120_спуск.pdf', 'найден на Диске']);
});

test('saveArticle: макет не в своей папке — переезжает в папку макета; файла нет — артикул сохраняется без макета', () => {
  const h = loadCodeGs({ layouts: [] });
  h.disk.addDir(`${DISK_ROOT}/ГФ`);
  h.disk.addFile(`${DISK_ROOT}/ГФ/ГФ_30001_80x120.jpg`);
  const reply = plain(h.call({ action: 'saveArticle', password: ADMIN, company: 'ГФ', article: article() }));
  assert.deepEqual(reply.layout, { file: 'ГФ_30001_80x120.jpg', version: 1 });
  assert.deepEqual(h.disk.filesIn(`${DISK_ROOT}/ГФ/ГФ_30001`), ['ГФ_30001_80x120.jpg']);
  const none = plain(h.call({ action: 'saveArticle', password: ADMIN, company: 'ГФ', article: article({ sku: '30002' }) }));
  assert.equal(none.ok, true);
  assert.equal(none.layout, undefined);
  assert.equal(h.sheets[GF].data[none.row - 1][7], '');
});
