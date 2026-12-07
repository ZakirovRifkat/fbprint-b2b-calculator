// Заказчики: вход по паролю заказчика (хеш на листе), каждый видит только своё, действия админа.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { COMPANIES, GF, LINES, ORDERS, TEST_PASSWORDS, companiesSheet, customersSheet, defaultSheets, loadCodeGs, makeSheet, plain, putOrder } from './gas-harness.js';

const ADMIN = TEST_PASSWORDS.admin;
const CLIENT = TEST_PASSWORDS.client;

// Второй заказчик «Демо» с компанией ДМ, своей категорией 2 и артикулом ДМ 50001.
function twoCustomers() {
  const all = defaultSheets();
  all['Заказчики'] = customersSheet([['1', 'Глобал Фуд'], ['2', 'Демо']]);
  all['Компании'] = companiesSheet([...COMPANIES, { prefix: 'ДМ', name: 'Демо-компания', customer: '2' }]);
  const categories = all['Категории'].data;
  categories[0][20] = 'Заказчик';
  categories[1][20] = '1';
  categories.push(['2', '50x50', 'цвет', 5, 500, '', '', 500, '', 10, '', 7.5, '', '', '', '', '', '', '', '', '2']);
  all[GF].data.push(['2', 'ДМ', '50001', '', '', 'Этикетка Демо', '']);
  return all;
}

const admin = (h, body) => plain(h.call({ password: ADMIN, ...body }));

test('пароль заказчика: админ задаёт, на листе только соль и хеш; вход открывает каталог своего заказчика', () => {
  const h = loadCodeGs({ sheets: twoCustomers() });
  assert.equal(admin(h, { action: 'setCustomerPassword', id: '2', newPassword: 'demo-pass-1' }).ok, true);
  const row = h.sheets['Заказчики'].data[2];
  assert.equal(row[0], '2');
  assert.ok(row[2] && /^[0-9a-f]{64}$/.test(row[3]), 'соль и хеш записаны');
  assert.ok(!row.includes('demo-pass-1'), 'сам пароль не записан');

  const demo = plain(h.call({ action: 'catalog', password: 'demo-pass-1' }));
  assert.equal(demo.role, 'client');
  assert.deepEqual(demo.companies.map(item => item.id), ['ДМ']);
  assert.deepEqual(demo.categories.map(item => item.id), ['2']);
  assert.deepEqual(demo.articles.map(item => `${item.companyId} ${item.sku}`), ['ДМ 50001']);

  // Общий пароль — пока вход за заказчика 1: его компании и категории.
  const legacy = plain(h.call({ action: 'catalog', password: CLIENT }));
  assert.deepEqual(legacy.companies.map(item => item.id), ['ГФ', 'СВ']);
  assert.deepEqual(legacy.categories.map(item => item.id), ['1']);
  assert.ok(legacy.articles.every(item => item.companyId !== 'ДМ'));

  // Админ видит всё.
  const all = admin(h, { action: 'catalog' });
  assert.deepEqual(all.companies.map(item => item.id), ['ГФ', 'СВ', 'ДМ']);
  assert.equal(all.categories.length, 2);

  // Неверный пароль — отказ.
  assert.equal(plain(h.call({ action: 'catalog', password: 'demo-pass-2' })).error.code, 'ACCESS_DENIED');
});

test('setCustomerPassword: длина, пробелы, занятый пароль, неизвестный заказчик, только админ', () => {
  const h = loadCodeGs({ sheets: twoCustomers() });
  const set = (id, newPassword) => admin(h, { action: 'setCustomerPassword', id, newPassword });
  assert.equal(set('2', 'кратко').error.code, 'PASSWORD_INVALID');
  assert.match(set('2', '1234567').error.message, /не короче 8/);
  assert.match(set('2', ' demo-pass-1').error.message, /пробелы/);
  assert.match(set('2', ADMIN).error.message, /занят/);
  assert.match(set('2', CLIENT).error.message, /занят/);
  assert.equal(set('1', 'shared-pass-1').ok, true);
  assert.match(set('2', 'shared-pass-1').error.message, /занят/);
  assert.equal(set('9', 'demo-pass-1').error.code, 'CUSTOMER_CHANGED');
  assert.equal(plain(h.call({ action: 'setCustomerPassword', password: CLIENT, id: '2', newPassword: 'demo-pass-9' })).error.code, 'ADMIN_REQUIRED');
  // Новый пароль заменяет старый.
  assert.equal(set('1', 'shared-pass-2').ok, true);
  assert.equal(plain(h.call({ action: 'catalog', password: 'shared-pass-1' })).error.code, 'ACCESS_DENIED');
  assert.equal(plain(h.call({ action: 'catalog', password: 'shared-pass-2' })).role, 'client');
});

test('заявки: заказчик видит только заявки своих компаний и заказывает только за них', () => {
  const h = loadCodeGs({ sheets: twoCustomers() });
  admin(h, { action: 'setCustomerPassword', id: '2', newPassword: 'demo-pass-1' });
  putOrder(h, 'FB-0001 от 01.12.2026', new Date('2026-12-01T10:00:00Z'), [['Глобал Фуд', '10165']]);
  putOrder(h, 'FB-0002 от 01.12.2026', new Date('2026-12-01T11:00:00Z'), [['Демо-компания', '50001']]);
  const numbers = password => plain(h.call({ action: 'orders', password })).orders.map(item => item.number);
  assert.deepEqual(numbers('demo-pass-1'), ['FB-0002 от 01.12.2026']);
  assert.ok(!numbers(CLIENT).includes('FB-0002 от 01.12.2026'));
  assert.equal(numbers(ADMIN).length, 2);
  // Позиции чужой заявки — пусто.
  assert.deepEqual(plain(h.call({ action: 'orderLines', password: 'demo-pass-1', number: 'FB-0001 от 01.12.2026' })).lines, []);
  assert.equal(plain(h.call({ action: 'orderLines', password: 'demo-pass-1', number: 'FB-0002 от 01.12.2026' })).lines.length, 1);
  // Заявка за чужую компанию не принимается.
  const foreign = plain(h.order([['Глобал Фуд', '10165']], 'demo-pass-1'));
  assert.equal(foreign.error.code, 'INVALID_ORDER');
  assert.match(foreign.error.message, /компания/);
  assert.equal(plain(h.order([['Демо-компания', '50001']], 'demo-pass-1')).ok, true);
});

test('customers, saveCustomer, saveCompany: список с компаниями, новый заказчик, новая компания и смена заказчика', () => {
  const h = loadCodeGs({ sheets: twoCustomers() });
  const list = admin(h, { action: 'customers' });
  assert.deepEqual(list.customers.map(item => [item.id, item.name, item.hasPassword, item.companies.map(c => c.id).join(',')]),
    [['1', 'Глобал Фуд', false, 'ГФ,СВ'], ['2', 'Демо', false, 'ДМ']]);
  assert.equal(list.nextId, '3');

  assert.match(admin(h, { action: 'saveCustomer', name: '' }).error.message, /название/);
  assert.match(admin(h, { action: 'saveCustomer', name: 'демо' }).error.message, /уже есть/);
  assert.deepEqual(admin(h, { action: 'saveCustomer', name: 'Новый заказчик' }), { ok: true, id: '3', moved: 0 });
  assert.equal(admin(h, { action: 'saveCustomer', id: '3', name: 'Новый заказчик 2' }).ok, true);
  assert.equal(h.sheets['Заказчики'].data[3][1], 'Новый заказчик 2');

  const company = body => admin(h, { action: 'saveCompany', ...body });
  assert.match(company({ prefix: 'Н_1', name: 'Нова', customer: '3' }).error.message, /Префикс/);
  assert.match(company({ prefix: 'ГФ', name: 'Нова', customer: '3' }).error.message, /уже у компании «Глобал Фуд»/);
  assert.match(company({ prefix: 'НВ', name: 'глобал фуд', customer: '3' }).error.message, /уже есть/);
  assert.match(company({ prefix: 'НВ', name: 'Нова', customer: '9' }).error.message, /заказчика/);
  assert.match(company({ prefix: 'гф', name: 'Нова', customer: '3' }).error.message, /уже у компании «Глобал Фуд»/);
  // Префикс пишется заглавными.
  assert.deepEqual(company({ prefix: 'нв', name: 'Нова', customer: '3' }), { ok: true, id: 'НВ' });
  // Правка: без названия — только заказчик.
  assert.equal(company({ prefix: 'НВ', customer: '2', editing: true }).ok, true);
  // Название можно сменить, но не на чужое; префикс остаётся прежним.
  assert.match(company({ prefix: 'НВ', name: 'глобал фуд', customer: '2', editing: true }).error.message, /уже есть/);
  assert.deepEqual(company({ prefix: 'НВ', name: 'Новая', customer: '2', editing: true }), { ok: true, id: 'НВ' });
  assert.equal(company({ prefix: 'НВ', name: 'Новая', customer: '2', editing: true }).ok, true, 'своё же название — не повтор');
  assert.equal(admin(h, { action: 'customers' }).customers.find(item => item.id === '2').companies.find(c => c.id === 'НВ').name, 'Новая');
  const after = admin(h, { action: 'customers' });
  assert.deepEqual(after.customers.find(item => item.id === '2').companies.map(c => c.id), ['ДМ', 'НВ']);
  assert.equal(admin(h, { action: 'customers', password: CLIENT }).error?.code ?? plain(h.call({ action: 'customers', password: CLIENT })).error.code, 'ADMIN_REQUIRED');
});

test('категории: заказчик обязателен; артикул берёт категорию только своего заказчика', () => {
  const h = loadCodeGs({ sheets: twoCustomers() });
  const rowsReply = admin(h, { action: 'categoryRows' });
  assert.deepEqual(rowsReply.customers.map(item => item.id), ['1', '2']);
  assert.deepEqual(rowsReply.categories.map(item => [item.id, item.customer]), [['1', '1'], ['2', '2']]);

  const category = { size: '50 х 90', color: 'Цветная', price: '1,40', emergency: '2,8', minimum: '6000', roll: '1500', lanes: '2', multiple: '', reducedFrom: '' };
  assert.equal(admin(h, { action: 'saveCategory', category }).error.message, 'Укажите заказчика');
  assert.match(admin(h, { action: 'saveCategory', category: { ...category, customer: '9' } }).error.message, /Заказчика 9 нет/);
  const saved = admin(h, { action: 'saveCategory', category: { ...category, customer: '2' } });
  assert.equal(saved.ok, true);
  assert.equal(h.sheets['Категории'].data[saved.row - 1][20], '2');

  // Артикул ГФ с категорией заказчика 2 — отказ.
  const article = { category: '2', sku: '30001', name: 'ЭТИКЕТКА', layout: '' };
  const foreign = admin(h, { action: 'saveArticle', company: 'ГФ', article });
  assert.match(foreign.error.message, /другого заказчика/);
  assert.equal(admin(h, { action: 'saveArticle', company: 'ДМ', article }).ok, true);
});

test('saveCustomer с companies: отмеченные компании переходят к заказчику, снятые остаются без заказчика', () => {
  const h = loadCodeGs({ sheets: twoCustomers() });
  const owners = () => Object.fromEntries(admin(h, { action: 'customers' }).customers.map(item => [item.id, item.companies.map(c => c.id).join(',')]));
  // Неизвестный префикс — ничего не пишется, даже название.
  const stale = admin(h, { action: 'saveCustomer', id: '2', name: 'Демо 2', companies: ['ДМ', 'ЗЗ'] });
  assert.match(stale.error.message, /Компании ЗЗ уже нет/);
  assert.equal(admin(h, { action: 'customers' }).customers[1].name, 'Демо');
  // СВ уходит от заказчика 1 к заказчику 2, регистр префикса не важен.
  assert.deepEqual(admin(h, { action: 'saveCustomer', id: '2', name: 'Демо', companies: ['ДМ', 'св'] }), { ok: true, id: '2', moved: 1 });
  assert.deepEqual(owners(), { 1: 'ГФ', 2: 'СВ,ДМ' });
  // Сняли ДМ — компания без заказчика.
  assert.equal(admin(h, { action: 'saveCustomer', id: '2', name: 'Демо', companies: ['СВ'] }).moved, 1);
  assert.deepEqual(owners(), { 1: 'ГФ', 2: 'СВ' });
  assert.deepEqual(admin(h, { action: 'customers' }).orphans.map(c => c.id), ['ДМ']);
  // Новый заказчик сразу с компанией.
  assert.deepEqual(admin(h, { action: 'saveCustomer', name: 'Третий', companies: ['ДМ'] }), { ok: true, id: '3', moved: 1 });
  assert.deepEqual(owners(), { 1: 'ГФ', 2: 'СВ', 3: 'ДМ' });
  // Без поля companies компании не трогаются.
  assert.equal(admin(h, { action: 'saveCustomer', id: '3', name: 'Третий заказчик' }).moved, 0);
  assert.deepEqual(owners(), { 1: 'ГФ', 2: 'СВ', 3: 'ДМ' });
});

test('заявки по префиксам: на листы пишутся префиксы, смешанная заявка видна заказчику, старые названия читаются', () => {
  const h = loadCodeGs();
  // Новая заявка двух компаний: сайт шлёт companyId, на листах — префиксы.
  const sent = plain(h.order([['Глобал Фуд', '10165'], ['Студия Вкуса', '19018']], CLIENT, {}));
  assert.equal(sent.ok, true);
  const orderRow = h.sheets[ORDERS].data.find(row => row[0] === sent.number);
  assert.equal(orderRow[2], 'ГФ, СВ');
  assert.deepEqual(h.sheets[LINES].data.filter(row => row[0] === sent.number).map(row => row[1]), ['ГФ', 'СВ']);
  // Старая строка с названиями — тоже чья-то заявка.
  putOrder(h, 'FB-0090 от 01.12.2026', new Date('2026-12-01T10:00:00Z'), [['Глобал Фуд', '10165'], ['Студия Вкуса', '19018']]);
  const orders = plain(h.call({ action: 'orders', password: CLIENT })).orders;
  const mixed = orders.filter(item => item.company === 'Глобал Фуд, Студия Вкуса').map(item => [item.number, item.companyIds.join(',')]);
  assert.deepEqual(mixed, [['FB-0090 от 01.12.2026', 'ГФ,СВ'], [sent.number, 'ГФ,СВ']]);
  const lines = plain(h.call({ action: 'orderLines', password: CLIENT, number: sent.number })).lines;
  assert.deepEqual(lines.map(line => [line.companyId, line.company]), [['ГФ', 'Глобал Фуд'], ['СВ', 'Студия Вкуса']]);
  // Переименование видно сразу: в ответе текущее название, на листе по-прежнему префикс.
  h.sheets['Компании'].data[1][1] = 'Глобал Фуд Плюс';
  const renamed = plain(h.call({ action: 'orders', password: CLIENT })).orders.find(item => item.number === sent.number);
  assert.equal(renamed.company, 'Глобал Фуд Плюс, Студия Вкуса');
  assert.equal(h.sheets[ORDERS].data.find(row => row[0] === sent.number)[2], 'ГФ, СВ');
});

test('заявка: companyId сайта важнее названия; неизвестный префикс — отказ', () => {
  const h = loadCodeGs();
  const line = (company, companyId) => ({ company, companyId, sku: '10165', name: 'Этикетка 10165', quantity: 1000, urgency: 'Стандартный', unitPrice: 2, total: 2000 });
  // Название устарело, префикс верный — заявка принимается и пишется с префиксом.
  const sent = plain(h.call({ action: 'order', password: CLIENT, total: 2000, lines: [line('Старое имя', 'ГФ')] }));
  assert.equal(sent.ok, true);
  assert.equal(h.sheets[LINES].data.find(row => row[0] === sent.number)[1], 'ГФ');
  assert.equal(plain(h.call({ action: 'order', password: CLIENT, total: 2000, lines: [line('Нет такой', 'ЗЗ')] })).error.code, 'INVALID_ORDER');
});
