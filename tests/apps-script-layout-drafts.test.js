// Макеты без артикула (с 18.12.2026): создание, назначение на артикул, отвязка, смена компании, удаление
// и запрет снимать версию, которая печаталась или попала в заявку.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DISK_ORDERS, DISK_ROOT, GF, TEST_PASSWORDS, loadCodeGs, makeSheet, plain } from './gas-harness.js';

const ADMIN = TEST_PASSWORDS.admin;
const ARTICLE = `${DISK_ROOT}/ГФ/ГФ_10165`;
const DRAFTS = `${DISK_ROOT}/ГФ/Без артикула`;
const HEADER = ['Компания', 'Артикул', 'Размер', 'Версия', 'Файл', 'Спуск', 'Загрузил', 'Дата', 'PDF', 'Напечатан', 'Дата печати', 'Имя'];

function setup({ rows = [], files = [] } = {}) {
  const h = loadCodeGs({ layouts: [], sheetOptions: { layoutColumn: true } });
  [`${DISK_ROOT}/ГФ`, `${DISK_ROOT}/СВ`, DISK_ORDERS].forEach(path => h.disk.addDir(path));
  files.forEach(path => {
    const parts = path.split('/');
    for (let i = 3; i < parts.length; i++) h.disk.addDir(parts.slice(0, i).join('/'));
    h.disk.addFile(path);
  });
  h.sheets['Макеты'] = makeSheet('Макеты', [HEADER, ...rows]);
  const admin = body => plain(h.call({ password: ADMIN, ...body }));
  const sheet = () => h.sheets['Макеты'].data;
  const cell = (row, title) => row[sheet()[0].indexOf(title)];
  return { h, admin, sheet, cell };
}

// Загрузка как у сайта: start → браузер кладёт файлы (addFile) → finish.
function upload(t, body) {
  const start = t.admin({ action: 'layoutUploadStart', ...body });
  assert.equal(start.error, undefined, JSON.stringify(start.error));
  start.uploads.forEach(item => t.h.disk.addFile(item.path));
  const done = t.admin({ action: 'layoutUploadFinish', company: body.company, sku: body.sku, name: body.name, size: start.size, version: start.version, file: start.file, pdf: start.pdf, source: start.source });
  assert.equal(done.error, undefined, JSON.stringify(done.error));
  return start;
}

test('макет без артикула: компания и имя на Диске; папка «Без артикула/<имя>», файлы по имени, PDF по желанию', () => {
  const t = setup();
  const start = upload(t, { company: 'ГФ', name: '  Акция   весна ', layoutFile: 'final (1).JPG', sourceFile: 'спуск.pdf' });
  assert.equal(start.name, 'Акция весна');
  assert.deepEqual(t.h.disk.filesIn(`${DRAFTS}/Акция весна`).sort(), ['Акция весна.jpg', 'Акция весна_спуск.pdf']);
  const row = t.sheet().find(r => t.cell(r, 'Имя') === 'Акция весна');
  assert.deepEqual(['Компания', 'Артикул', 'Файл', 'PDF', 'Спуск', 'Загрузил'].map(title => t.cell(row, title)), ['ГФ', '', 'Акция весна.jpg', '', 'Акция весна_спуск.pdf', 'админ']);
  // PDF добавляется потом; второй раз — нельзя.
  upload(t, { company: 'ГФ', name: 'Акция весна', pdfFile: 'печать.pdf' });
  assert.ok(t.h.disk.filesIn(`${DRAFTS}/Акция весна`).includes('Акция весна.pdf'));
  assert.match(t.admin({ action: 'layoutUploadStart', company: 'ГФ', name: 'Акция весна', pdfFile: 'ещё.pdf' }).error.message, /уже есть PDF/);
  // В разделе «Макеты» — отдельным списком, с путями файлов; среди макетов артикулов его нет.
  const reply = t.admin({ action: 'layouts' });
  assert.deepEqual(reply.drafts.map(d => [d.company, d.name, d.file, d.pdf, d.missing]), [['ГФ', 'Акция весна', 'Акция весна.jpg', 'Акция весна.pdf', false]]);
  assert.equal(reply.drafts[0].path, `${DRAFTS}/Акция весна/Акция весна.jpg`);
  assert.equal(reply.layouts.length, 0);
});

test('имя на Диске: обязательно, без запрещённых знаков, свободно у компании (без учёта регистра и ё)', () => {
  const t = setup({ rows: [['ГФ', '', '', '', 'Ёлка.jpg', '', 'админ', '', '', '', '', 'Ёлка']] });
  const start = name => t.admin({ action: 'layoutUploadStart', company: 'ГФ', name, layoutFile: 'a.jpg' });
  assert.match(start('').error.message, /Укажите имя/);
  assert.match(start('a/b').error.message, /нельзя использовать знаки/);
  assert.match(start('x'.repeat(101)).error.message, /не длиннее 100/);
  assert.match(start('Макет_спуск').error.message, /_спуск/);
  assert.match(start('елка').error.message, /уже есть макет без артикула «елка»/);
  // У другой компании то же имя свободно.
  assert.equal(t.admin({ action: 'layoutUploadStart', company: 'СВ', name: 'Ёлка', layoutFile: 'a.jpg' }).ok, true);
});

test('файлы макетов без артикула не считаются макетами артикула: ни номер версии, ни привязка при создании артикула', () => {
  const t = setup({
    rows: [['ГФ', '', '', '', 'ГФ_10165_9.jpg', '', 'админ', '', '', '', '', 'ГФ_10165_9']],
    files: [`${DRAFTS}/ГФ_10165_9/ГФ_10165_9.jpg`]
  });
  // Файл «ГФ_10165_9.jpg» в «Без артикула» не делает следующую версию артикула десятой.
  assert.equal(t.admin({ action: 'layoutUploadStart', company: 'ГФ', sku: '10165', layoutFile: 'a.jpg' }).version, 1);
});

test('назначение: файлы переименовываются по артикулу и переезжают в его папку новой версией, прежняя — в «Архив»', () => {
  const t = setup({
    rows: [
      ['ГФ', '10165', '80х120', '3', 'ГФ_10165_3_80x120.jpg', '', 'перенос', '01.12.2026', 'ГФ_10165_3_80x120.pdf', '', '', ''],
      ['ГФ', '', '', '', 'Акция весна.jpg', 'Акция весна.ai', 'Аня', '15.12.2026', '', '', '', 'Акция весна']
    ],
    files: [`${ARTICLE}/ГФ_10165_3_80x120.jpg`, `${ARTICLE}/ГФ_10165_3_80x120.pdf`, `${DRAFTS}/Акция весна/Акция весна.jpg`, `${DRAFTS}/Акция весна/Акция весна.ai`]
  });
  t.h.sheets[GF].data[2][7] = 'ГФ_10165_3_80x120.jpg';
  assert.match(t.admin({ action: 'assignLayout', company: 'ГФ', name: 'Акция весна', sku: '99999' }).error.message, /нет на листе «Артикулы»/);
  assert.match(t.admin({ action: 'assignLayout', company: 'ГФ', name: 'Нет такого', sku: '10165' }).error.message, /уже нет/);
  const done = t.admin({ action: 'assignLayout', company: 'ГФ', name: 'Акция весна', sku: '10165' });
  assert.equal(done.ok, true, JSON.stringify(done.error));
  // Размер — из категории артикула (80x120), номер — следующий после 3, PDF не было — и нет.
  assert.deepEqual([done.version, done.file, done.pdf, done.source], [4, 'ГФ_10165_4_80x120.jpg', '', 'ГФ_10165_4_80x120.ai']);
  assert.deepEqual(t.h.disk.filesIn(ARTICLE).sort(), ['ГФ_10165_4_80x120.ai', 'ГФ_10165_4_80x120.jpg']);
  assert.deepEqual(t.h.disk.filesIn(`${ARTICLE}/Архив`).sort(), ['ГФ_10165_3_80x120.jpg', 'ГФ_10165_3_80x120.pdf']);
  assert.equal(t.h.disk.nodes.has(`${DRAFTS}/Акция весна`), false);
  // Одна строка артикула: версия 4, имя на Диске, «Загрузил» — кто создал макет. Строки макета без артикула нет.
  const rows = t.sheet().slice(1);
  assert.equal(rows.length, 1);
  assert.deepEqual(['Артикул', 'Версия', 'Файл', 'Имя', 'Загрузил'].map(title => t.cell(rows[0], title)), ['10165', '4', 'ГФ_10165_4_80x120.jpg', 'Акция весна', 'Аня']);
  assert.equal(t.h.sheets[GF].data[2][7], 'ГФ_10165_4_80x120.jpg');
  // Имя на Диске — и в свойстве JPEG: версия вспомнит его, вернувшись из «Архива».
  assert.equal(t.h.disk.props(`${ARTICLE}/ГФ_10165_4_80x120.jpg`).fbprint_name, 'Акция весна');
});

test('назначение на артикул без макета — версия 1; перенос сорвался — файлы остаются в «Без артикула»', () => {
  const t = setup({
    rows: [['ГФ', '', '', '', 'Б.jpg', '', 'Аня', '', 'Б.pdf', '', '', 'Б']],
    files: [`${DRAFTS}/Б/Б.jpg`, `${DRAFTS}/Б/Б.pdf`]
  });
  t.h.disk.fail = req => (req.kind === 'move' && req.query.from.endsWith('Б.pdf') ? 500 : null);
  assert.ok(t.admin({ action: 'assignLayout', company: 'ГФ', name: 'Б', sku: '10167' }).error);
  assert.deepEqual(t.h.disk.filesIn(`${DRAFTS}/Б`).sort(), ['Б.jpg', 'Б.pdf']);
  assert.equal(t.sheet().slice(1).length, 1);
  t.h.disk.fail = null;
  const done = t.admin({ action: 'assignLayout', company: 'ГФ', name: 'Б', sku: '10167' });
  assert.deepEqual([done.version, done.file, done.pdf], [1, 'ГФ_10167_1_80x120.jpg', 'ГФ_10167_1_80x120.pdf']);
});

test('отвязка: последняя версия снова макет без артикула под своим именем, у артикула — предыдущая из «Архива»', () => {
  const t = setup({
    rows: [['ГФ', '10165', '80х120', '4', 'ГФ_10165_4_80x120.jpg', 'ГФ_10165_4_80x120_спуск.pdf', 'Аня', '15.12.2026', '', '', '', 'Акция весна']],
    files: [`${ARTICLE}/ГФ_10165_4_80x120.jpg`, `${ARTICLE}/ГФ_10165_4_80x120_спуск.pdf`, `${ARTICLE}/Архив/ГФ_10165_3_80x120.jpg`]
  });
  t.h.disk.nodes.get(`${ARTICLE}/Архив/ГФ_10165_3_80x120.jpg`).props = { fbprint_printed: 'FB-0040 · 01.12.2026', fbprint_name: 'Зима' };
  t.h.sheets[GF].data[2][7] = 'ГФ_10165_4_80x120.jpg';
  assert.equal(t.admin({ action: 'unassignLayout', company: 'ГФ', sku: '10165', version: 3 }).error.code, 'LAYOUT_CHANGED');
  const done = t.admin({ action: 'unassignLayout', company: 'ГФ', sku: '10165', version: 4 });
  assert.equal(done.ok, true, JSON.stringify(done.error));
  assert.deepEqual([done.name, done.current], ['Акция весна', 'ГФ_10165_3_80x120.jpg']);
  assert.deepEqual(t.h.disk.filesIn(`${DRAFTS}/Акция весна`).sort(), ['Акция весна.jpg', 'Акция весна_спуск.pdf']);
  assert.deepEqual(t.h.disk.filesIn(ARTICLE), ['ГФ_10165_3_80x120.jpg']);
  assert.equal(t.h.sheets[GF].data[2][7], 'ГФ_10165_3_80x120.jpg');
  // Вернувшаяся версия 3 помнит отметку печати и своё имя; макет без артикула — с прежним «Загрузил».
  const article = t.sheet().find(r => t.cell(r, 'Артикул') === '10165');
  assert.deepEqual(['Версия', 'Напечатан', 'Имя'].map(title => t.cell(article, title)), ['3', 'FB-0040', 'Зима']);
  const draft = t.sheet().find(r => t.cell(r, 'Имя') === 'Акция весна');
  assert.deepEqual(['Артикул', 'Файл', 'Спуск', 'Загрузил'].map(title => t.cell(draft, title)), ['', 'Акция весна.jpg', 'Акция весна_спуск.pdf', 'Аня']);
  // Версию 3 отвязать нельзя: она печаталась.
  const locked = t.admin({ action: 'unassignLayout', company: 'ГФ', sku: '10165', version: 3 });
  assert.equal(locked.error.code, 'LAYOUT_LOCKED');
  assert.match(locked.error.message, /уже печаталась/);
});

test('отвязка: нет имени — его спрашивают; имя занято — тоже; файл в папке заявки — нельзя, как и удалить', () => {
  const t = setup({
    rows: [
      ['ГФ', '10165', '80х120', '2', 'ГФ_10165_2_80x120.jpg', '', 'админ', '', '', '', '', ''],
      ['ГФ', '', '', '', 'Занято.jpg', '', 'Аня', '', '', '', '', 'Занято']
    ],
    files: [`${ARTICLE}/ГФ_10165_2_80x120.jpg`, `${DRAFTS}/Занято/Занято.jpg`]
  });
  const unassign = name => t.admin({ action: 'unassignLayout', company: 'ГФ', sku: '10165', version: 2, name });
  assert.equal(unassign('').error.code, 'LAYOUT_NAME_REQUIRED');
  const taken = unassign('занято').error;
  assert.equal(taken.code, 'LAYOUT_NAME_REQUIRED');
  assert.match(taken.message, /уже есть макет без артикула/);
  // Файл версии уже скопирован в папку заявки — отвязать и удалить нельзя.
  t.h.disk.addDir(`${DISK_ORDERS}/FB-0051 10.20.30`);
  t.h.disk.addFile(`${DISK_ORDERS}/FB-0051 10.20.30/ГФ_10165_2_80x120.jpg`);
  const locked = unassign('Новое');
  assert.equal(locked.error.code, 'LAYOUT_LOCKED');
  assert.match(locked.error.message, /попала в заявку FB-0051/);
  assert.match(t.admin({ action: 'deleteLayoutVersion', company: 'ГФ', sku: '10165', version: 2 }).error.message, /попала в заявку FB-0051.*нельзя удалить/);
  // В разделе «Макеты» версия помечена: заявки, где она лежит.
  assert.deepEqual(t.admin({ action: 'layouts' }).layouts[0].versions[0].orders, ['FB-0051']);
  t.h.disk.nodes.delete(`${DISK_ORDERS}/FB-0051 10.20.30/ГФ_10165_2_80x120.jpg`);
  const done = unassign('Новое');
  assert.equal(done.ok, true, JSON.stringify(done.error));
  assert.equal(done.current, '');
  assert.equal(t.h.sheets[GF].data[2][7], '');
  assert.deepEqual(t.h.disk.filesIn(`${DRAFTS}/Новое`), ['Новое.jpg']);
  // Версий у артикула не осталось — его пустая папка уходит в корзину Диска.
  assert.ok(t.h.disk.trash.includes(ARTICLE));
  assert.equal(t.h.disk.nodes.has(ARTICLE), false);
});

test('отвязка последней версии: в «Архиве» остались файлы — папка артикула остаётся вместе с ними', () => {
  const t = setup({
    rows: [['ГФ', '10165', '80х120', '2', 'ГФ_10165_2_80x120.jpg', '', 'Аня', '', '', '', '', 'Б']],
    files: [`${ARTICLE}/ГФ_10165_2_80x120.jpg`, `${ARTICLE}/Архив/заметки.txt`]
  });
  const done = t.admin({ action: 'unassignLayout', company: 'ГФ', sku: '10165', version: 2 });
  assert.equal(done.ok, true, JSON.stringify(done.error));
  assert.equal(done.current, '');
  assert.deepEqual(t.h.disk.filesIn(`${ARTICLE}/Архив`), ['заметки.txt']);
  assert.equal(t.h.disk.trash.includes(ARTICLE), false);
  assert.equal(t.h.disk.trash.includes(`${ARTICLE}/Архив`), false);
});

test('удаление версии: напечатанную нельзя', () => {
  const t = setup({
    rows: [['ГФ', '10165', '80х120', '2', 'ГФ_10165_2_80x120.jpg', '', 'админ', '', '', 'FB-0040', '01.12.2026', '']],
    files: [`${ARTICLE}/ГФ_10165_2_80x120.jpg`]
  });
  const reply = t.admin({ action: 'deleteLayoutVersion', company: 'ГФ', sku: '10165', version: 2 });
  assert.equal(reply.error.code, 'LAYOUT_LOCKED');
  assert.match(reply.error.message, /Версия 2 уже печаталась \(FB-0040\): её нельзя удалить/);
  assert.deepEqual(t.h.disk.filesIn(ARTICLE), ['ГФ_10165_2_80x120.jpg']);
});

test('смена компании: папка макета без артикула переезжает; занятое имя у новой компании — отказ', () => {
  const t = setup({
    rows: [
      ['ГФ', '', '', '', 'А.jpg', '', 'Аня', '', 'А.pdf', '', '', 'А'],
      ['СВ', '', '', '', 'Б.jpg', '', 'Аня', '', '', '', '', 'Б'],
      ['ГФ', '', '', '', 'Б.jpg', '', 'Аня', '', '', '', '', 'Б']
    ],
    files: [`${DRAFTS}/А/А.jpg`, `${DRAFTS}/А/А.pdf`, `${DISK_ROOT}/СВ/Без артикула/Б/Б.jpg`, `${DRAFTS}/Б/Б.jpg`]
  });
  assert.match(t.admin({ action: 'moveLayoutDraft', company: 'ГФ', name: 'Б', toCompany: 'СВ' }).error.message, /уже есть макет без артикула «Б»/);
  assert.match(t.admin({ action: 'moveLayoutDraft', company: 'ГФ', name: 'А', toCompany: 'ГФ' }).error.message, /уже у компании ГФ/);
  const done = t.admin({ action: 'moveLayoutDraft', company: 'ГФ', name: 'А', toCompany: 'СВ' });
  assert.equal(done.ok, true, JSON.stringify(done.error));
  assert.deepEqual(t.h.disk.filesIn(`${DISK_ROOT}/СВ/Без артикула/А`).sort(), ['А.jpg', 'А.pdf']);
  assert.equal(t.h.disk.nodes.has(`${DRAFTS}/А`), false);
  assert.equal(t.cell(t.sheet().find(r => t.cell(r, 'Имя') === 'А'), 'Компания'), 'СВ');
  // Теперь его можно назначить только на артикул СВ.
  assert.equal(t.admin({ action: 'assignLayout', company: 'СВ', name: 'А', sku: '20001' }).version, 1);
});

test('удаление макета без артикула: файлы и папка — в корзину Диска, строка — с листа', () => {
  const t = setup({
    rows: [['ГФ', '', '', '', 'А.jpg', 'А.ai', 'Аня', '', '', '', '', 'А']],
    files: [`${DRAFTS}/А/А.jpg`, `${DRAFTS}/А/А.ai`]
  });
  const done = t.admin({ action: 'deleteLayoutDraft', company: 'ГФ', name: 'а' });
  assert.equal(done.ok, true, JSON.stringify(done.error));
  assert.deepEqual(done.trashed, ['А.jpg', 'А.ai']);
  assert.ok(t.h.disk.trash.includes(`${DRAFTS}/А`));
  assert.equal(t.sheet().length, 1);
  assert.equal(t.admin({ action: 'deleteLayoutDraft', company: 'ГФ', name: 'А' }).error.code, 'LAYOUT_CHANGED');
});

test('правка под блокировкой дописывает таблицу до ответа (SpreadsheetApp.flush): список сразу после неё — новый', () => {
  const t = setup({ rows: [['ГФ', '', '', '', 'А.jpg', '', 'Аня', '', '', '', '', 'А']], files: [`${DRAFTS}/А/А.jpg`] });
  const events = [];
  t.h.fakes.SpreadsheetApp.flush = () => events.push(`flush:${t.sheet().length}`);
  assert.equal(t.admin({ action: 'deleteLayoutDraft', company: 'ГФ', name: 'А' }).ok, true);
  // Строка уже удалена, когда таблица дописывается: на листе остался только заголовок.
  assert.deepEqual(events, ['flush:1']);
});
