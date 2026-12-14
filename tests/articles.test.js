// js/articles.js: тексты проблем, фильтры и счётчики вкладки «Артикулы», запросы к Apps Script.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { installFakeDocument } from './fake-dom.js';
import { memoryStorage, setStorage } from './helpers.js';

installFakeDocument();
const { articleCounts, articleLayoutsRequest, filterArticles, hasLayout, layoutPreviewsRequest, problemText, PREVIEW_BATCH } =
  await import('../js/articles.js');

const ok = (companyId, sku, name, layout) => ({ companyId, sku, name, layout, path: `disk:/r/${layout}`, url: 'https://disk.yandex.ru/client/disk/r', problem: '', candidates: [] });
const bad = (companyId, sku, name, problem, candidates = []) => ({ companyId, sku, name, layout: '', path: '', url: '', problem, candidates });

const LIST = [
  ok('global_food', '10165', 'Грудка куриная с картофелем', 'ГФ_10165_3_80x120.jpg'),
  ok('global_food', '15053', 'Стикер время для лисичек', 'ГФ_15053_D35.jpg'),
  bad('global_food', '13470', 'Щи из свежей капусты', 'missing'),
  ok('studio_vkusa', '15053', 'Стикер время для лисичек', 'ГФ_15053_D35.jpg'),
  bad('studio_vkusa', '15867', 'Салат крабовый', 'conflict', ['ГФ_15867_2_70x80.jpg', 'СВ_15867_60x230.jpg'])
];

test('problemText: понятная причина для каждой проблемы, у макета без проблем — пусто', () => {
  assert.equal(problemText(LIST[0]), '');
  assert.equal(problemText(LIST[2]), 'Макет не прикреплён. Загрузите файл');
  // «Несколько файлов» больше не бывает: по номеру файл не ищется.
  assert.equal(problemText(LIST[4]), '');
  assert.equal(problemText(bad('global_food', '10338', '', 'notFound', ['ГФ_10338_old.jpg'])),
    'В колонке «Макет» указан «ГФ_10338_old.jpg», но такого файла на Диске нет');
  assert.equal(hasLayout(LIST[0]), true);
  assert.equal(hasLayout(LIST[2]), false);
});

test('filterArticles: компания, только без макета, поиск по артикулу, названию и файлу', () => {
  const skus = options => filterArticles(LIST, options).map(a => `${a.companyId}/${a.sku}`);
  assert.equal(filterArticles(LIST).length, 5);
  assert.deepEqual(skus({ company: 'studio_vkusa' }), ['studio_vkusa/15053', 'studio_vkusa/15867']);
  assert.deepEqual(skus({ missing: true }), ['global_food/13470', 'studio_vkusa/15867']);
  assert.deepEqual(skus({ query: '1505' }), ['global_food/15053', 'studio_vkusa/15053']);
  assert.deepEqual(skus({ query: 'ЛИСИЧЕК студ' }), []);
  assert.deepEqual(skus({ query: 'щи свежей' }), ['global_food/13470']);
  assert.deepEqual(skus({ query: 'D35', company: 'global_food' }), ['global_food/15053']);
  assert.deepEqual(filterArticles(null), []);
});

// Два заказчика: «1» — Глобал Фуд и Студия Вкуса, «2» — компания без артикулов.
const COMPANIES = [
  { id: 'global_food', name: 'Глобал Фуд', customer: '1' },
  { id: 'studio_vkusa', name: 'Студия Вкуса', customer: '1' },
  { id: 'empty_co', name: 'Пустая', customer: '2' }
];

test('articleCounts: по компаниям, по заказчикам и без макета в выбранных', () => {
  assert.deepEqual(articleCounts(LIST, {}, COMPANIES), { byCompany: { all: 5, global_food: 3, studio_vkusa: 2 }, byCustomer: { all: 5, 1: 5 }, missing: 2 });
  assert.equal(articleCounts(LIST, { company: 'global_food' }, COMPANIES).missing, 1);
  assert.equal(articleCounts(LIST, { customer: '2' }, COMPANIES).missing, 0);
  assert.deepEqual(articleCounts(undefined), { byCompany: { all: 0 }, byCustomer: { all: 0 }, missing: 0 });
});

test('filterArticles по заказчику и customerFilterOptions: в списке — заказчики с артикулами и выбранный', async () => {
  const { customerFilterOptions } = await import('../js/articles.js');
  assert.equal(filterArticles(LIST, { customer: '1' }, COMPANIES).length, 5);
  assert.equal(filterArticles(LIST, { customer: '2' }, COMPANIES).length, 0);
  const customers = [{ id: '1', name: 'Глобал Фуд' }, { id: '2', name: 'Новый заказчик' }];
  const counts = articleCounts(LIST, {}, COMPANIES);
  assert.deepEqual(customerFilterOptions({ customers, counts, filter: { customer: 'all' } }).map(o => o.label), ['Все заказчики', 'Глобал Фуд']);
  assert.deepEqual(customerFilterOptions({ customers, counts, filter: { customer: '2' } }).map(o => o.value), ['all', '1', '2']);
});

test('запросы: articleLayouts и layoutPreviews уходят с паролем и путями', async () => {
  const requests = [];
  const local = memoryStorage();
  local.setItem('fbprint-access-password', 'admin-test-pass');
  setStorage('localStorage', local);
  setStorage('sessionStorage', memoryStorage());
  globalThis.window = { FBPRINT_CONFIG: { apiUrl: 'https://script.example.test/exec' } };
  globalThis.fetch = async (url, options) => {
    requests.push(JSON.parse(options.body));
    return { json: async () => ({ ok: true, articles: [], previews: {} }) };
  };
  await articleLayoutsRequest();
  await layoutPreviewsRequest(['disk:/r/a.jpg']);
  assert.deepEqual(requests.map(r => r.action), ['articleLayouts', 'layoutPreviews']);
  assert.deepEqual(requests[1].paths, ['disk:/r/a.jpg']);
  assert.equal(requests[0].password, 'admin-test-pass');
  assert.equal(PREVIEW_BATCH, 12);
});

test('articleSavePayload: новый артикул — компания из формы; правка — строка, прежний артикул и компания строки', async () => {
  const { articleSavePayload, sheetSize } = await import('../js/articles.js');
  const form = { company: 'studio_vkusa', category: '27', sku: ' 30001 ', size: '80 х 120', color: 'Цветная', name: ' ЭТИКЕТКА ', run: '500', layout: 'старое.jpg', machine: ' Gallus ', print: 'CMYK' };
  assert.deepEqual(articleSavePayload(form), {
    company: 'studio_vkusa',
    article: { category: '27', sku: '30001', size: '80 х 120', color: 'Цветная', name: 'ЭТИКЕТКА', machine: 'Gallus', print: 'CMYK' }
  });
  const edited = articleSavePayload({ ...form, company: '' }, { companyId: 'global_food', row: 14, sku: '19743' });
  assert.equal(edited.company, 'global_food');
  assert.equal(edited.row, 14);
  assert.equal(edited.originalSku, '19743');
  assert.equal(sheetSize('80 × 120'), '80х120');
  assert.equal(sheetSize('40,5 х 95,6'), '40,5х95,6');
});

test('машина и печать: список красок машины, чужая печать с пометкой, текст карточки, проверка формы', async () => {
  const { articleFormProblem, machineText, printOptions } = await import('../js/articles.js');
  const machines = [{ name: 'Nilpeter', paints: ['Pantones', 'Черн.'] }, { name: 'Gallus', paints: ['CMYK', 'Pantones'] }];
  const labels = options => options.map(option => `${option.value}=${option.label}`);
  assert.deepEqual(labels(printOptions(machines, 'Gallus', 'CMYK')), ['=Выберите печать', 'CMYK=CMYK', 'Pantones=Pantones']);
  // Печать, которую машина не печатает, остаётся видна — её не теряем молча.
  assert.deepEqual(labels(printOptions(machines, 'Nilpeter', 'CMYK')), ['=Выберите печать', 'Pantones=Pantones', 'Черн.=Черн.', 'CMYK=CMYK — Nilpeter не печатает']);
  assert.deepEqual(labels(printOptions(machines, '', '')), ['=Сначала выберите машину']);
  // Пиклист «Печать»: краски машины, которых в нём нет, не предлагаются; текущая не из пиклиста — с пометкой.
  assert.deepEqual(labels(printOptions(machines, 'Gallus', '', ['CMYK'])), ['=Выберите печать', 'CMYK=CMYK']);
  assert.deepEqual(labels(printOptions(machines, 'Gallus', 'Pantones', ['CMYK'])), ['=Выберите печать', 'CMYK=CMYK', 'Pantones=Pantones — нет в списке «Пиклисты»']);
  assert.equal(machineText({ machine: 'Gallus', print: 'CMYK' }), 'Gallus · CMYK');
  assert.equal(machineText({ machine: '', print: '' }), 'Машина и печать не указаны');
  const values = { sku: '30001', name: 'ЭТИКЕТКА', category: '28', machine: 'Gallus', print: 'CMYK' };
  assert.match(articleFormProblem({ ...values, category: '' }), /Укажите категорию/);
  assert.equal(articleFormProblem(values, { machinesShown: true }), '');
  assert.match(articleFormProblem({ ...values, machine: '' }, { machinesShown: true }), /машину/);
  assert.equal(articleFormProblem({ ...values, print: '' }, { machinesShown: true }), 'Укажите печать');
  // Старый скрипт без машин — поля не требуются.
  assert.equal(articleFormProblem({ ...values, machine: '', print: '' }), '');
  assert.equal(articleFormProblem({ ...values, sku: ' ' }), 'Укажите артикул');
});

