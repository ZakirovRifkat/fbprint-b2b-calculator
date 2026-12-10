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
const upload = (h, over = {}) => h.call({ action: 'uploadLayout', password: ADMIN, company: 'ГФ', row: 3, sku: '10165', fileName: 'макет.jpg', type: 'image/jpeg', data: JPG, ...over });

test('layoutSizePart и layoutFileName: имя по правилу, занятое — со следующей версией', () => {
  const h = loadCodeGs();
  assert.equal(h.ctx.layoutSizePart('80 х 120'), '80x120');
  assert.equal(h.ctx.layoutSizePart('40,5 × 95,6'), '40,5x95,6');
  assert.equal(h.ctx.layoutSizePart(' D80 '), 'D80');
  assert.equal(h.ctx.layoutSizePart('60_70/1'), '60701');
  // Всегда с версией: первый макет — 1, дальше — старшая версия артикула + 1; файл без номера — версия 1.
  assert.equal(h.ctx.layoutFileName('ГФ', '19747', '80 х 120', 'jpg', []), 'ГФ_19747_1_80x120.jpg');
  assert.equal(h.ctx.layoutFileName('ГФ', '10338', 'D80', 'jpg', ['ГФ_10338_D80.jpg']), 'ГФ_10338_2_D80.jpg');
  // Версия считается по файлам своей компании: у СВ 15053 своя нумерация.
  assert.equal(h.ctx.layoutFileName('СВ', '15053', 'D35', 'jpg', ['ГФ_15053_3_D35.jpg']), 'СВ_15053_1_D35.jpg');
  assert.equal(h.ctx.layoutFileVersion('ГФ_10165_12_80x120.jpg'), 12);
  assert.equal(h.ctx.layoutFileName('СВ', '19392', '', 'png', []), 'СВ_19392_1.png');
  assert.equal(h.ctx.layoutFileName('ГФ', '10165', '80 х 120', 'jpg', ['гф_10165_80x120.JPG', 'ГФ_10165_2_80x120.jpg']), 'ГФ_10165_3_80x120.jpg');
  assert.equal(h.ctx.layoutFileName('ГФ', '10165', '80 х 120', 'jpg', ['ГФ_10165_3_80x120.jpg', 'ГФ_10350_7.jpg']), 'ГФ_10165_4_80x120.jpg');
});

test('uploadLayout: только администратору; тип, размер и строка проверяются до Диска', () => {
  const h = loadCodeGs({ layouts: LAYOUTS });
  assert.equal(upload(h, { password: CLIENT }).error.code, 'ADMIN_REQUIRED');
  assert.equal(upload(h, { type: 'image/gif' }).error.code, 'LAYOUT_UPLOAD_INVALID');
  // Картинка макета — только JPEG: PNG и PDF не принимаются (решение от 10.12.2026).
  assert.equal(upload(h, { type: 'image/png' }).error.code, 'LAYOUT_UPLOAD_INVALID');
  assert.equal(upload(h, { type: 'application/pdf' }).error.code, 'LAYOUT_UPLOAD_INVALID');
  assert.equal(upload(h, { data: '' }).error.code, 'LAYOUT_UPLOAD_INVALID');
  assert.equal(upload(h, { sku: '10167' }).error.code, 'ARTICLE_CHANGED');
  assert.deepEqual(h.disk.uploads, []);
  const noToken = loadCodeGs({ props: { YANDEX_DISK_TOKEN: null } });
  assert.equal(upload(noToken).error.code, 'LAYOUTS_NOT_CONFIGURED');
});

test('uploadLayout: новый файл без токена в PUT, имя в «Макет» у всех строк артикула, старый остаётся, строка на «Макеты»', () => {
  const h = loadCodeGs({ layouts: LAYOUTS, sheetOptions: { layoutColumn: true } });
  h.sheets[GF].data[2][3] = '80 х 120';
  const reply = upload(h);
  assert.equal(reply.ok, true);
  assert.equal(reply.name, 'ГФ_10165_4_80x120.jpg');
  // Новая версия — в папке макета: Макеты/ГФ/ГФ_10165/.
  assert.deepEqual(h.disk.uploads.map(u => [u.path, u.auth]), [[`${DISK_ROOT}/ГФ/ГФ_10165/ГФ_10165_4_80x120.jpg`, '']]);
  assert.ok(h.disk.uploads[0].bytes > 0);
  assert.equal(sheetRow(h, GF, 3)[7], 'ГФ_10165_4_80x120.jpg');
  // Версии не удаляются: старый файл на месте, в корзину ничего не ушло.
  assert.deepEqual(plain(reply.trashed), []);
  assert.deepEqual(h.disk.trash, []);
  assert.deepEqual(h.disk.filesUnder(DISK_ROOT).filter(n => n.includes('10165')).sort(), ['ГФ_10165_3_80x120.jpg', 'ГФ_10165_4_80x120.jpg']);
  // Новая версия записана на лист «Макеты».
  const layouts = h.sheets['Макеты'].data;
  assert.deepEqual(plain(layouts[0]), ['Компания', 'Артикул', 'Название', 'Размер', 'Версия', 'Файл', 'Исходник', 'Загрузил', 'Дата', 'PDF']);
  assert.deepEqual(plain(layouts[1].slice(0, 8)), ['ГФ', '10165', '', '80 х 120', '4', 'ГФ_10165_4_80x120.jpg', '', 'админ']);
});

test('uploadLayout: один номер у двух компаний — меняется только строка и файл своей компании', () => {
  const h = loadCodeGs({ layouts: [...LAYOUTS, 'СВ_15053_D35.jpg'], sheetOptions: { layoutColumn: true } });
  const rows = h.sheets[GF].data.map((r, i) => [r[1], r[2], i + 1]).filter(([, sku]) => sku === '15053');
  const gfRow = rows.find(([prefix]) => prefix === 'ГФ')[2];
  const svRow = rows.find(([prefix]) => prefix === 'СВ')[2];
  const svBefore = h.sheets[GF].data[svRow - 1][7] ?? '';
  const reply = upload(h, { row: gfRow, sku: '15053' });
  assert.equal(reply.name, 'ГФ_15053_2.jpg');
  assert.equal(h.sheets[GF].data[gfRow - 1][7], 'ГФ_15053_2.jpg');
  assert.equal(h.sheets[GF].data[svRow - 1][7] ?? '', svBefore, 'строка СВ 15053 не тронута');
  assert.deepEqual(plain(reply.trashed), [], 'ни один файл не в корзине');
  assert.ok(h.disk.filesIn(DISK_ROOT).includes('СВ_15053_D35.jpg'));
});

test('uploadLayout: старые файлы не трогаются — ни из «Макета», ни с тем же номером', () => {
  const h = loadCodeGs({ layouts: LAYOUTS, sheetOptions: { layoutColumn: true, gfLayouts: { 10350: 'ГФ_10350_1.jpg' } } });
  const row = h.sheets[GF].data.findIndex(r => r[2] === '10350') + 1;
  const reply = upload(h, { row, sku: '10350' });
  assert.deepEqual(plain(reply.trashed), []);
  assert.deepEqual(h.disk.filesUnder(DISK_ROOT).filter(n => n.includes('10350')).sort(), ['ГФ_10350_1.jpg', 'ГФ_10350_2.jpg', reply.name].sort());
  assert.equal(h.sheets[GF].data[row - 1][7], reply.name);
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
  h.sheets[GF].data[2][3] = '80 х 120';
  assert.equal(h.call({ action: 'uploadLayout', password: ADMIN, company: 'ГФ', row: 3, sku: '10165', fileName: 'макет.jpg', type: 'image/jpeg', data: JPG }).name, 'ГФ_10165_4_80x120.jpg');
  assert.equal(h.sheets[GF].data[2][8], 4);
});

test('layouts: макеты с листа «Макеты» — версии новые сверху, текущая из «Макета» артикула; только админу', () => {
  const h = loadCodeGs({ layouts: [...LAYOUTS, 'ГФ_10165_4_80x120.jpg'], sheetOptions: { layoutColumn: true, gfLayouts: { 10165: 'ГФ_10165_4_80x120.jpg' } } });
  h.sheets['Макеты'] = makeSheet('Макеты', [
    ['Компания', 'Артикул', 'Название', 'Размер', 'Версия', 'Файл', 'Исходник', 'Загрузил', 'Дата'],
    ['ГФ', '10165', '', '80х120', '3', 'ГФ_10165_3_80x120.jpg', '', 'перенос', ''],
    ['ГФ', '10165', '', '80х120', '4', 'ГФ_10165_4_80x120.jpg', '', 'админ', '08.12.2026'],
    ['ГФ', '', 'Бирка халат', '35х110', '1', 'ГФ_пропал.jpg', '', 'дизайнер', '']
  ]);
  assert.equal(h.call({ action: 'layouts', password: CLIENT }).error.code, 'ADMIN_REQUIRED');
  const reply = plain(h.call({ action: 'layouts', password: ADMIN }));
  assert.equal(reply.ok, true);
  const [article, named] = reply.layouts;
  assert.deepEqual([article.company, article.sku, article.name, article.current], ['ГФ', '10165', 'Этикетка 10165', 'ГФ_10165_4_80x120.jpg']);
  assert.deepEqual(article.versions.map(v => [v.version, v.file, v.by, v.missing]), [[4, 'ГФ_10165_4_80x120.jpg', 'админ', false], [3, 'ГФ_10165_3_80x120.jpg', 'перенос', false]]);
  assert.equal(article.versions[0].path, path('ГФ_10165_4_80x120.jpg'));
  // Макет без артикула — по названию; файла нет на Диске — missing.
  assert.deepEqual([named.sku, named.name, named.inArticles, named.versions[0].missing], ['', 'Бирка халат', false, true]);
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
    ['Компания', 'Артикул', 'Название', 'Размер', 'Версия', 'Файл', 'Исходник', 'Загрузил', 'Дата'],
    ['ГФ', '10165', '', '80х120', '3', 'ГФ_10165_3_80x120.jpg', '', 'перенос', '']
  ]);
};

test('layoutUploadStart/Finish: новая версия — JPEG, PDF и исходник в папку макета, строка на «Макеты», «Макет» артикула', () => {
  const h = loadCodeGs({ layouts: LAYOUTS, sheetOptions: { layoutColumn: true } });
  seedLayouts(h);
  const admin = body => plain(h.call({ password: ADMIN, ...body }));
  const folder = `${DISK_ROOT}/ГФ/ГФ_10165`;
  assert.equal(h.call({ action: 'layoutUploadStart', password: CLIENT, company: 'ГФ', sku: '10165', layoutFile: 'a.jpg' }).error.code, 'ADMIN_REQUIRED');
  assert.match(admin({ action: 'layoutUploadStart', company: 'ГФ', sku: '10165', layoutFile: 'a.png' }).error.message, /JPEG/);
  assert.match(admin({ action: 'layoutUploadStart', company: 'ГФ', sku: '10165', pdfFile: 'a.jpg' }).error.message, /PDF/);
  assert.match(admin({ action: 'layoutUploadStart', company: 'ГФ', sku: '10165', sourceFile: 'a.pdf' }).error.message, /Исходник/);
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
  assert.deepEqual(['Файл', 'PDF', 'Исходник', 'Загрузил'].map(t => row[header.indexOf(t)]), ['ГФ_10165_4_80x120.jpg', 'ГФ_10165_4_80x120.pdf', 'ГФ_10165_4_80x120.ai', 'админ']);
  assert.equal(h.sheets[GF].data[2][7], 'ГФ_10165_4_80x120.jpg');
  // PDF у версии уже есть — второй с тем же именем не принимается.
  assert.match(admin({ action: 'layoutUploadStart', company: 'ГФ', sku: '10165', pdfFile: 'правка.pdf' }).error.message, /уже есть ГФ_10165_4_80x120\.pdf/);
  // Только исходник другого типа — к последней версии.
  const only = admin({ action: 'layoutUploadStart', company: 'ГФ', sku: '10165', sourceFile: 'правка.eps' });
  assert.deepEqual([only.version, only.file, only.pdf, only.source], [4, '', '', 'ГФ_10165_4_80x120.eps']);
  assert.ok(only.uploads.every(u => u.path.startsWith(`${folder}/`)));
});

test('layoutUploadStart: макет без артикула — название в имени файла и папки, первая версия', () => {
  const h = loadCodeGs({ layouts: LAYOUTS });
  const start = plain(h.call({ password: ADMIN, action: 'layoutUploadStart', company: 'СВ', name: 'Бирка халат_махровый', size: '110 x 35', layoutFile: 'x.jpg' }));
  assert.deepEqual([start.version, start.file, start.size], [1, 'СВ_Бирка-халат-махровый_1_35x110.jpg', '35х110']);
  assert.equal(start.uploads[0].path, `${DISK_ROOT}/СВ/СВ_Бирка-халат-махровый/СВ_Бирка-халат-махровый_1_35x110.jpg`);
});

test('deleteLayoutVersion: только последняя версия; у артикула встаёт предыдущая из «Архива», нет её — «Макет» пустой', () => {
  const folder = `${DISK_ROOT}/ГФ/ГФ_10165`;
  const h = loadCodeGs({ layouts: [], sheetOptions: { layoutColumn: true, gfLayouts: { 10165: 'ГФ_10165_4_80x120.jpg' } } });
  [`${DISK_ROOT}/ГФ`, folder, `${folder}/Архив`].forEach(p => h.disk.addDir(p));
  ['ГФ_10165_4_80x120.jpg', 'ГФ_10165_4_80x120.ai'].forEach(n => h.disk.addFile(`${folder}/${n}`));
  ['ГФ_10165_3_80x120.jpg', 'ГФ_10165_3_80x120.pdf', 'ГФ_10165_2_80x120.jpg'].forEach(n => h.disk.addFile(`${folder}/Архив/${n}`));
  h.sheets['Макеты'] = makeSheet('Макеты', [
    ['Компания', 'Артикул', 'Название', 'Размер', 'Версия', 'Файл', 'Исходник', 'Загрузил', 'Дата', 'PDF'],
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
});

test('saveLayoutInfo: название и размер макета без артикула во всех его строках', () => {
  const h = loadCodeGs({ layouts: LAYOUTS });
  h.sheets['Макеты'] = makeSheet('Макеты', [
    ['Компания', 'Артикул', 'Название', 'Размер', 'Версия', 'Файл', 'Исходник', 'Загрузил', 'Дата'],
    ['СВ', '', 'Бирка', '35х110', '1', 'СВ_Бирка_1_35x110.jpg', '', 'админ', ''],
    ['СВ', '', 'Бирка', '35х110', '2', 'СВ_Бирка_2_35x110.jpg', '', 'админ', ''],
    ['СВ', '', 'Ярлык', '30х40', '1', 'СВ_Ярлык_1_30x40.jpg', '', 'админ', '']
  ]);
  const admin = body => plain(h.call({ password: ADMIN, ...body }));
  assert.match(admin({ action: 'saveLayoutInfo', company: 'СВ', name: 'Бирка', newName: 'ярлык', size: '' }).error.message, /уже есть/);
  assert.match(admin({ action: 'saveLayoutInfo', company: 'СВ', name: 'Бирка', newName: 'Бирка халат', size: 'большой' }).error.message, /две стороны/);
  assert.equal(admin({ action: 'saveLayoutInfo', company: 'СВ', name: 'Бирка', newName: 'Бирка халат', size: '40 x 120' }).ok, true);
  assert.deepEqual(layoutsSheetOf(h).slice(1, 3).map(r => [r[2], r[3], r[5]]), [['Бирка халат', '40х120', 'СВ_Бирка_1_35x110.jpg'], ['Бирка халат', '40х120', 'СВ_Бирка_2_35x110.jpg']]);
});

test('новая версия: прежние файлы макета уходят в «Архив» его папки; удаление последней возвращает предыдущую', () => {
  const folder = `${DISK_ROOT}/ГФ/ГФ_10165`;
  const h = loadCodeGs({ layouts: [], sheetOptions: { layoutColumn: true, gfLayouts: { 10165: 'ГФ_10165_3_80x120.jpg' } } });
  h.disk.addDir(`${DISK_ROOT}/ГФ`);
  h.disk.addDir(folder);
  ['ГФ_10165_3_80x120.jpg', 'ГФ_10165_3_80x120.ai', 'ГФ_10165_2_80x120.jpg'].forEach(name => h.disk.addFile(`${folder}/${name}`));
  seedLayouts(h);
  const admin = body => plain(h.call({ password: ADMIN, ...body }));
  const start = admin({ action: 'layoutUploadStart', company: 'ГФ', sku: '10165', layoutFile: 'новый.jpg' });
  assert.equal(start.version, 4);
  start.uploads.forEach(u => h.disk.addFile(u.path));
  const done = admin({ action: 'layoutUploadFinish', company: 'ГФ', sku: '10165', size: '80х120', version: 4, file: start.file });
  assert.deepEqual(done.archived.sort(), ['ГФ_10165_2_80x120.jpg', 'ГФ_10165_3_80x120.ai', 'ГФ_10165_3_80x120.jpg']);
  assert.deepEqual(h.disk.filesIn(folder), ['ГФ_10165_4_80x120.jpg']);
  assert.deepEqual(h.disk.filesIn(`${folder}/Архив`).sort(), ['ГФ_10165_2_80x120.jpg', 'ГФ_10165_3_80x120.ai', 'ГФ_10165_3_80x120.jpg']);
  // На листе одна строка — актуальная версия 4.
  assert.deepEqual(admin({ action: 'layouts' }).layouts.find(l => l.sku === '10165').versions.map(v => v.version), [4]);
  // Версию 4 сделали ошибочно: «Макет» артикула вернули на 3 вручную, удаляем 4 — 3 возвращается из архива.
  h.sheets[GF].data[2][7] = 'ГФ_10165_3_80x120.jpg';
  assert.equal(admin({ action: 'deleteLayoutVersion', company: 'ГФ', sku: '10165', version: 4 }).ok, true);
  assert.deepEqual(h.disk.filesIn(folder).sort(), ['ГФ_10165_3_80x120.ai', 'ГФ_10165_3_80x120.jpg']);
});

test('layoutUploadStart: версию можно задать; занятая — ошибка, файл не перезаписывается', () => {
  const h = loadCodeGs({ layouts: LAYOUTS });
  seedLayouts(h);
  const admin = body => plain(h.call({ password: ADMIN, ...body }));
  assert.match(admin({ action: 'layoutUploadStart', company: 'ГФ', sku: '10165', version: 3, layoutFile: 'a.jpg' }).error.message, /Версия 3 у этого макета уже есть/);
  assert.match(admin({ action: 'layoutUploadStart', company: 'ГФ', sku: '10165', version: 0, layoutFile: 'a.jpg' }).error.message, /целое число/);
  const custom = admin({ action: 'layoutUploadStart', company: 'ГФ', sku: '10165', version: 7, layoutFile: 'a.jpg' });
  assert.equal(custom.file, 'ГФ_10165_7_80x120.jpg');
  // Новый артикул, которого нет на «Артикулах»: только макет, первая версия.
  const fresh = admin({ action: 'layoutUploadStart', company: 'СВ', sku: '99999', size: '50x70', version: 1, layoutFile: 'b.jpg' });
  assert.equal(fresh.uploads[0].path, `${DISK_ROOT}/СВ/СВ_99999/СВ_99999_1_50x70.jpg`);
});
