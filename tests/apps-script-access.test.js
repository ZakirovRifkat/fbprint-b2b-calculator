// Доступы: роли, разрешения на листе «Доступы» и пользователи с листа «Пользователи».
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { TEST_PASSWORDS, loadCodeGs, plain } from './gas-harness.js';

const ADMIN = TEST_PASSWORDS.admin;
const DESIGNER = 'designer-pass-1';

function withDesigner() {
  const h = loadCodeGs({ layouts: [] });
  const saved = plain(h.call({ password: ADMIN, action: 'saveUser', name: 'Аня', role: 'дизайнер', newPassword: DESIGNER }));
  assert.equal(saved.ok, true);
  return h;
}

test('access: без листа «Доступы» — роли и разрешения по умолчанию', () => {
  const h = loadCodeGs();
  const reply = plain(h.call({ password: ADMIN, action: 'access' }));
  assert.deepEqual(reply.roles.map(role => role.name), ['Админ', 'Заказчик', 'Дизайнер']);
  assert.deepEqual(reply.grants['Заказчик'], ['calc', 'orders']);
  assert.deepEqual(reply.grants['Дизайнер'], ['layouts', 'layoutDownload', 'layoutUpload']);
  assert.equal(reply.grants['Админ'].length, reply.permissions.length);
});

test('вход админа по ADMIN_PASSWORD — все разрешения и роль «Админ»', () => {
  const h = loadCodeGs();
  const reply = plain(h.call({ password: ADMIN, action: 'catalog' }));
  assert.equal(reply.role, 'admin');
  assert.equal(reply.roleName, 'Админ');
  assert.ok(reply.permissions.includes('access') && reply.permissions.includes('layoutDelete'));
});

test('дизайнер: входит своим паролем, видит макеты, но не артикулы, заявки и удаление', () => {
  const h = withDesigner();
  const catalog = plain(h.call({ password: DESIGNER, action: 'catalog' }));
  assert.equal(catalog.roleName, 'Дизайнер');
  assert.equal(catalog.role, 'client');
  assert.deepEqual(catalog.permissions, ['layouts', 'layoutDownload', 'layoutUpload']);
  assert.deepEqual(catalog.companies, []);
  for (const action of ['articleLayouts', 'orders', 'deleteLayoutVersion', 'deleteLayoutDraft', 'access', 'customers']) {
    assert.equal(h.call({ password: DESIGNER, action }).error?.code, 'ADMIN_REQUIRED', action);
  }
  // Назначение, отвязка и смена компании — отдельное право «Назначать и отвязывать макеты» (с 18.12.2026):
  // по умолчанию у дизайнера его нет, админ выдаёт сам.
  for (const action of ['assignLayout', 'unassignLayout', 'moveLayoutDraft']) {
    assert.equal(h.call({ password: DESIGNER, action }).error.message, 'Не хватает доступа: «Назначать и отвязывать макеты». Его выдаёт администратор на странице «Доступы».', action);
  }
  // Отказ называет недостающее разрешение.
  assert.equal(h.call({ password: DESIGNER, action: 'deleteLayoutVersion' }).error.message, 'Не хватает доступа: «Удалять макеты». Его выдаёт администратор на странице «Доступы».');
  assert.match(h.call({ password: DESIGNER, action: 'techData' }).error.message, /«Скачивать техтаблицу»/);
  const layouts = plain(h.call({ password: DESIGNER, action: 'layouts' }));
  assert.notEqual(layouts.error?.code, 'ADMIN_REQUIRED');
  // «Добавить макет» у дизайнера: артикулы с размером приходят с «Макетами», без цен.
  assert.equal(layouts.error, undefined);
  assert.ok(layouts.articles.length > 0);
  const first = layouts.articles[0];
  assert.deepEqual(Object.keys(first).sort(), ['companyId', 'name', 'size', 'sku']);
  assert.ok(first.size);
  assert.equal(h.call({ password: DESIGNER, action: 'order', lines: [] }).error?.code, 'ADMIN_REQUIRED');
});

test('saveAccess: флажки по ролям, новая роль, «Админ» не теряет «Управлять доступами»', () => {
  const h = withDesigner();
  const admin = body => plain(h.call({ password: ADMIN, ...body }));
  const roles = [
    { name: 'Админ', permissions: ['calc'] },
    { name: 'Заказчик', permissions: ['calc', 'orders'] },
    { name: 'Дизайнер', permissions: ['layouts', 'layoutDownload', 'layoutUpload', 'layoutDelete'] },
    { name: 'Менеджер', permissions: ['orders', 'allCompanies', 'nope'] }
  ];
  const saved = admin({ action: 'saveAccess', roles });
  assert.equal(saved.ok, true);
  assert.deepEqual(saved.grants['Админ'], ['calc', 'access']);
  assert.deepEqual(saved.grants['Менеджер'], ['orders', 'allCompanies']);
  assert.deepEqual(plain(h.sheets['Доступы'].data[0]), ['Разрешение', 'Код', 'Админ', 'Заказчик', 'Дизайнер', 'Менеджер']);
  // Дизайнер теперь может удалять версии макетов: проверка пропускает.
  assert.notEqual(h.call({ password: DESIGNER, action: 'deleteLayoutVersion' }).error?.code, 'ADMIN_REQUIRED');
  // Запасной вход ADMIN_PASSWORD — по-прежнему всё.
  assert.ok(admin({ action: 'catalog' }).permissions.includes('layoutDelete'));
  assert.match(admin({ action: 'saveAccess', roles: roles.filter(role => role.name !== 'Заказчик') }).error.message, /Заказчик.*убрать нельзя/);
  assert.match(admin({ action: 'saveAccess', roles: roles.filter(role => role.name !== 'Дизайнер') }).error.message, /есть у пользователя Аня/);
  assert.match(admin({ action: 'saveAccess', roles: [...roles, { name: 'менеджер', permissions: [] }] }).error.message, /повторяться/);
});

test('права «Заказчика» постоянные: флажки на листе и присланные в saveAccess не меняют их', () => {
  const h = withDesigner();
  const admin = body => plain(h.call({ password: ADMIN, ...body }));
  const roles = [
    { name: 'Админ', permissions: [] },
    { name: 'Заказчик', permissions: ['calc', 'orders', 'layouts', 'layoutDownload', 'allCompanies'] },
    { name: 'Дизайнер', permissions: ['layouts'] }
  ];
  const saved = admin({ action: 'saveAccess', roles });
  assert.equal(saved.ok, true);
  assert.deepEqual(saved.grants['Заказчик'], ['calc', 'orders']);
  assert.equal(saved.roles.find(role => role.name === 'Заказчик').locked, true);
  assert.equal(saved.roles.find(role => role.name === 'Дизайнер').locked, false);
  // Флажок «Видеть макеты» у «Заказчика» поставили на листе руками — всё равно не действует.
  const sheet = h.sheets['Доступы'].data;
  const column = sheet[0].indexOf('Заказчик');
  sheet.find(row => row[1] === 'layouts')[column] = true;
  assert.deepEqual(admin({ action: 'access' }).grants['Заказчик'], ['calc', 'orders']);
});

test('saveUser и deleteUser: пользователь — системный заказчик; пароль обязателен у нового, не совпадает с чужим', () => {
  const h = withDesigner();
  const admin = body => plain(h.call({ password: ADMIN, ...body }));
  // Аня — строка на «Заказчиках»: номер −1, роль, «Системный» = да.
  const sheet = h.sheets['Заказчики'].data;
  const header = sheet[0];
  const anna = sheet.find(row => row[header.indexOf('Название')] === 'Аня');
  assert.equal(anna[header.indexOf('Роль')], 'Дизайнер');
  assert.equal(anna[header.indexOf('Системный')], 'да');
  const id = anna[header.indexOf('Заказчик')];
  assert.equal(id, '-1');
  assert.match(admin({ action: 'saveUser', name: 'Петя', role: 'Дизайнер' }).error.message, /Задайте пароль/);
  assert.match(admin({ action: 'saveUser', name: 'Петя', role: 'Дизайнер', newPassword: DESIGNER }).error.message, /занят/);
  assert.match(admin({ action: 'saveUser', name: 'Петя', role: 'Дизайнер', newPassword: ADMIN }).error.message, /занят/);
  assert.match(admin({ action: 'saveUser', name: 'Петя', role: 'Заказчик', newPassword: 'petya-pass-1' }).error.message, /Заказчики/);
  assert.match(admin({ action: 'saveUser', name: 'аня', role: 'Дизайнер', newPassword: 'petya-pass-1' }).error.message, /уже есть/);
  // Правка без пароля: пароль остаётся прежним.
  assert.equal(admin({ action: 'saveUser', id, name: 'Анна', role: 'Админ' }).ok, true);
  assert.equal(plain(h.call({ password: DESIGNER, action: 'catalog' })).roleName, 'Админ');
  // Обычного заказчика через deleteUser не удалить.
  assert.equal(admin({ action: 'deleteUser', id: '1' }).error.code, 'USER_CHANGED');
  assert.deepEqual(admin({ action: 'deleteUser', id }).users, []);
  assert.equal(h.call({ password: DESIGNER, action: 'catalog' }).error?.code, 'ACCESS_DENIED');
});

test('системный заказчик не виден среди заказчиков, ему нельзя дать компанию и сменить пароль с «Заказчиков»', () => {
  const h = withDesigner();
  const admin = body => plain(h.call({ password: ADMIN, ...body }));
  const customers = admin({ action: 'customers' });
  assert.deepEqual(customers.customers.map(item => item.name), ['Глобал Фуд']);
  // Номера не перемешиваются: следующий заказчик — 2, следующий системный — −2.
  assert.equal(customers.nextId, '2');
  assert.equal(admin({ action: 'saveUser', name: 'Петя', role: 'Дизайнер', newPassword: 'petya-pass-1' }).id, '-2');
  assert.equal(admin({ action: 'saveCustomer', name: 'Новый' }).id, '2');
  assert.equal(admin({ action: 'saveCompany', prefix: 'ДЗ', name: 'Дизайн', customer: '-1' }).error.code, 'COMPANY_INVALID');
  assert.equal(admin({ action: 'setCustomerPassword', id: '-1', newPassword: 'other-pass-1' }).error.code, 'CUSTOMER_CHANGED');
  assert.equal(admin({ action: 'saveCustomer', id: '-1', name: 'Аня' }).error.code, 'CUSTOMER_CHANGED');
  assert.equal(admin({ action: 'access' }).roles.find(role => role.name === 'Заказчик').users, 2);
});

test('загрузка макета: в «Загрузил» — имя пользователя, а не «админ»', () => {
  const h = withDesigner();
  const as = body => plain(h.call({ password: DESIGNER, ...body }));
  const start = as({ action: 'layoutUploadStart', company: 'ГФ', sku: '10165', layoutFile: 'новый.jpg', pdfFile: 'новый.pdf' });
  assert.equal(start.error, undefined);
  start.uploads.forEach(u => h.disk.addFile(u.path));
  const done = as({ action: 'layoutUploadFinish', company: 'ГФ', sku: '10165', size: start.size, version: start.version, file: start.file, pdf: start.pdf });
  assert.equal(done.error, undefined);
  const sheet = h.sheets['Макеты'].data;
  const row = sheet.find(r => r[sheet[0].indexOf('Файл')] === start.file);
  assert.equal(row[sheet[0].indexOf('Загрузил')], 'Аня');
});

test('«Назначать и отвязывать макеты»: выдали дизайнеру — назначает, отвязывает и меняет компанию, но не удаляет', () => {
  const h = withDesigner();
  const admin = body => plain(h.call({ password: ADMIN, ...body }));
  const saved = admin({ action: 'saveAccess', roles: [
    { name: 'Админ', permissions: [] },
    { name: 'Заказчик', permissions: [] },
    { name: 'Дизайнер', permissions: ['layouts', 'layoutDownload', 'layoutUpload', 'layoutAssign'] }
  ] });
  assert.equal(saved.ok, true);
  assert.deepEqual(saved.grants['Дизайнер'], ['layouts', 'layoutDownload', 'layoutUpload', 'layoutAssign']);
  for (const action of ['assignLayout', 'unassignLayout', 'moveLayoutDraft']) {
    assert.notEqual(h.call({ password: DESIGNER, action }).error?.code, 'ADMIN_REQUIRED', action);
  }
  for (const action of ['deleteLayoutVersion', 'deleteLayoutDraft']) {
    assert.equal(h.call({ password: DESIGNER, action }).error?.code, 'ADMIN_REQUIRED', action);
  }
});

test('лист «Доступы» без строки «Назначать и отвязывать макеты» (заполнен до 18.12.2026): у «Админа» она есть, у остальных — нет', () => {
  const h = withDesigner();
  const admin = body => plain(h.call({ password: ADMIN, ...body }));
  admin({ action: 'saveAccess', roles: [
    { name: 'Админ', permissions: ['layouts', 'layoutUpload', 'layoutDelete'] },
    { name: 'Заказчик', permissions: [] },
    { name: 'Дизайнер', permissions: ['layouts', 'layoutDownload', 'layoutUpload'] }
  ] });
  const sheet = h.sheets['Доступы'].data;
  sheet.splice(sheet.findIndex(row => row[1] === 'layoutAssign'), 1);
  const grants = admin({ action: 'access' }).grants;
  assert.ok(grants['Админ'].includes('layoutAssign'));
  assert.equal(grants['Дизайнер'].includes('layoutAssign'), false);
});
