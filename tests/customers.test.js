// Заказчики на сайте: проверки форм, отбор категорий артикула по заказчику, старые коды компаний в черновике.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { installFakeDocument } from './fake-dom.js';

installFakeDocument();
const { companyProblem, companyRows, isCustomersHash, normalPrefix, passwordProblem, passwordText } = await import('../js/customers.js');
const { categoriesForCompany } = await import('../js/articles.js');
const { customerLabel } = await import('../js/categories.js');

test('passwordProblem: не короче 8 знаков и без пробелов по краям', () => {
  assert.equal(passwordProblem('1234567'), 'Пароль — не короче 8 знаков');
  assert.equal(passwordProblem(' 12345678'), 'Уберите пробелы в начале и в конце пароля');
  assert.equal(passwordProblem('demo-pass-1'), '');
  assert.equal(passwordText({ hasPassword: true }), 'Пароль задан');
  assert.equal(passwordText({ hasPassword: false }), 'Пароль не задан');
});

test('companyProblem: префикс 1–6 букв или цифр, название и заказчик; у правки — только заказчик', () => {
  assert.match(companyProblem({ prefix: 'Н_1', name: 'Нова', customer: '1' }), /Префикс/);
  assert.match(companyProblem({ prefix: 'АБВГДЕЖ', name: 'Нова', customer: '1' }), /Префикс/);
  assert.equal(companyProblem({ prefix: 'НВ', name: ' ', customer: '1' }), 'Укажите название компании');
  assert.equal(companyProblem({ prefix: 'НВ', name: 'Нова', customer: '' }), 'Выберите заказчика');
  assert.equal(companyProblem({ prefix: 'НВ', name: 'Нова', customer: '1' }), '');
  assert.equal(companyProblem({ prefix: 'ГФ', name: 'Глобал Фуд', customer: '2' }, true), '');
});

test('companyProblem: префикс и название не повторяются — без регистра и с «ё» = «е»', () => {
  const companies = [{ id: 'ГФ', name: 'Глобал Фуд' }, { id: 'СВ', name: 'Студия Вкуса' }];
  assert.equal(companyProblem({ prefix: 'гф', name: 'Нова', customer: '1' }, false, companies), 'Префикс ГФ уже у компании «Глобал Фуд»');
  assert.equal(companyProblem({ prefix: 'НВ', name: ' студия вкуса ', customer: '1' }, false, companies), 'Компания «Студия Вкуса» уже есть, её префикс СВ');
  assert.equal(companyProblem({ prefix: 'НВ', name: 'Нова', customer: '1' }, false, companies), '');
  // Правка: префикс не проверяется, своё название — не повтор, чужое — повтор, пустое — нельзя.
  assert.equal(companyProblem({ prefix: 'ГФ', name: 'Глобал Фуд', customer: '2' }, true, companies), '');
  assert.equal(companyProblem({ prefix: 'ГФ', name: 'Студия вкуса', customer: '2' }, true, companies), 'Компания «Студия Вкуса» уже есть, её префикс СВ');
  assert.equal(companyProblem({ prefix: 'ГФ', name: ' ', customer: '2' }, true, companies), 'Укажите название компании');
  assert.equal(normalPrefix(' гф1 '), 'ГФ1');
});

test('companyRows: все компании по префиксу, с названием заказчика; без заказчика — пустое имя', () => {
  const customers = [{ id: '1', name: 'Глобал Фуд', companies: [{ id: 'СВ', name: 'Студия Вкуса' }, { id: 'ГФ', name: 'Глобал Фуд' }] }, { id: '2', name: 'Демо', companies: [] }];
  const rows = companyRows(customers, [{ id: 'СТ', name: 'Старая', customer: '9' }]);
  assert.deepEqual(rows.map(row => [row.id, row.customer, row.customerName]), [['ГФ', '1', 'Глобал Фуд'], ['СВ', '1', 'Глобал Фуд'], ['СТ', '9', '']]);
  assert.deepEqual(companyRows(undefined, undefined), []);
  assert.equal(isCustomersHash('#companies'), true);
  assert.equal(isCustomersHash('#articles'), false);
});

test('categoriesForCompany: категории только заказчика компании; без заказчика — все', () => {
  const companies = [{ id: 'ГФ', customer: '1' }, { id: 'ДМ', customer: '2' }, { id: 'СТ', customer: '' }];
  const categories = [{ id: '1', customer: '1' }, { id: '2', customer: '2' }, { id: '3', customer: '' }];
  assert.deepEqual(categoriesForCompany(categories, companies, 'ГФ').map(item => item.id), ['1', '3']);
  assert.deepEqual(categoriesForCompany(categories, companies, 'ДМ').map(item => item.id), ['2', '3']);
  assert.deepEqual(categoriesForCompany(categories, companies, 'СТ').map(item => item.id), ['1', '2', '3']);
  assert.deepEqual(categoriesForCompany(undefined, companies, 'ГФ'), []);
});

test('customerLabel: название, неизвестный номер, пусто', () => {
  const customers = [{ id: '1', name: 'Глобал Фуд' }];
  assert.equal(customerLabel(customers, '1'), 'Глобал Фуд');
  assert.equal(customerLabel(customers, '7'), 'заказчик 7');
  assert.equal(customerLabel(customers, ''), 'Заказчик не указан');
});

test('migrateLineKey: старые коды компаний в черновике → префиксы', async () => {
  const { migrateLineKey } = await import('../js/order.js');
  assert.equal(migrateLineKey('global_food/10165'), 'ГФ/10165');
  assert.equal(migrateLineKey('studio_vkusa/15053'), 'СВ/15053');
  assert.equal(migrateLineKey('ГФ/10165'), 'ГФ/10165');
  assert.equal(migrateLineKey('demo_a/1001'), 'demo_a/1001');
});
