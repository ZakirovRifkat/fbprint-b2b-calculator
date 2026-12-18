// Раздел «Макеты» на сайте: подпись макета, текущая версия, фильтр.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { installFakeDocument } from './fake-dom.js';

installFakeDocument();
const { filterLayouts, latestVersion, layoutChoiceProblem, layoutRef, layoutTitle } = await import('../js/layouts.js');

const article = {
  company: 'ГФ', sku: '10165', name: 'Салат', size: '80х120', current: 'ГФ_10165_3_80x120.jpg',
  versions: [{ version: 4, file: 'ГФ_10165_4_80x120.jpg' }, { version: 3, file: 'ГФ_10165_3_80x120.jpg' }]
};
const named = { company: 'СВ', sku: '19921', name: 'Бирка халат', size: '35х110', current: '', versions: [{ version: 1, file: 'СВ_19921_1_35x110.jpg' }] };

test('layoutTitle: префикс и артикул', () => {
  assert.equal(layoutTitle(article), 'ГФ 10165');
  assert.equal(layoutTitle(named), 'СВ 19921');
});

test('latestVersion: версия с самым большим номером, даже если у артикула стоит другая', () => {
  assert.equal(latestVersion(article).version, 4);
  assert.equal(latestVersion({ ...article, versions: [...article.versions].reverse() }).version, 4);
  assert.equal(latestVersion(named).version, 1);
  assert.equal(latestVersion({ ...article, versions: [] }), null);
});
test('filterLayouts: по компании и по тексту — артикул, название, имя файла', () => {
  const list = [article, named];
  assert.deepEqual(filterLayouts(list, { company: 'СВ', query: '' }), [named]);
  assert.deepEqual(filterLayouts(list, { company: '', query: 'халат' }), [named]);
  assert.deepEqual(filterLayouts(list, { company: '', query: '10165_4' }), [article]);
  assert.deepEqual(filterLayouts(list, { company: 'ГФ', query: 'халат' }), []);
});

test('layoutChoiceProblem: макет — JPEG; PDF — .pdf; спуск — свой список; пустой файл — ошибка', () => {
  assert.equal(layoutChoiceProblem('layout', { name: 'a.JPG', size: 5 }), '');
  assert.match(layoutChoiceProblem('layout', { name: 'a.png', size: 5 }), /JPEG/);
  assert.equal(layoutChoiceProblem('pdf', { name: 'печать.PDF', size: 5 }), '');
  assert.match(layoutChoiceProblem('pdf', { name: 'a.jpg', size: 5 }), /PDF/);
  assert.equal(layoutChoiceProblem('source', { name: 'спуск.PDF', size: 5 }), '');
  assert.equal(layoutChoiceProblem('source', { name: 'Салат финал.ai', size: 5 }), '');
  assert.match(layoutChoiceProblem('source', { name: 'a.docx', size: 5 }), /Спуск/);
  assert.equal(layoutChoiceProblem('source', { name: 'a.ai', size: 0 }), 'Файл пустой');
  assert.equal(layoutChoiceProblem('layout', null), '');
});

test('layoutRef: компания и артикул', () => {
  assert.deepEqual(layoutRef(article), { company: 'ГФ', sku: '10165' });
  assert.deepEqual(layoutRef(named), { company: 'СВ', sku: '19921' });
});

test('companyArticles и newLayoutProblem: подсказки артикулов компании и проверки «Добавить макет»', async () => {
  const { companyArticles, newLayoutProblem } = await import('../js/layouts.js');
  const articles = [{ companyId: 'ГФ', sku: '10165' }, { companyId: 'СВ', sku: '1' }, { companyId: 'ГФ', sku: '9' }];
  assert.deepEqual(companyArticles(articles, 'ГФ').map(a => a.sku), ['9', '10165']);
  const ok = { company: 'ГФ', sku: '99999', size: '50х70', picture: { name: 'a.jpg' }, name: 'Салат' };
  assert.equal(newLayoutProblem(ok), '');
  assert.equal(newLayoutProblem({ ...ok, company: '' }), 'Выберите компанию');
  assert.match(newLayoutProblem({ ...ok, size: '' }), /размер/);
  assert.match(newLayoutProblem({ ...ok, picture: null }), /JPEG/);
  assert.match(newLayoutProblem({ ...ok, name: ' ' }), /имя макета на Диске/);
  // Без артикула — макет без артикула: размер не нужен. PDF не нужен никогда (с 18.12.2026).
  assert.equal(newLayoutProblem({ ...ok, sku: '', size: '' }), '');
});

test('имя на Диске: по умолчанию из имени JPEG; правила те же, что у скрипта', async () => {
  const { defaultLayoutName, layoutNameProblem, cleanLayoutName } = await import('../js/layouts.js');
  assert.equal(defaultLayoutName('final  (1).JPG'), 'final (1)');
  assert.equal(defaultLayoutName('Акция.весна.jpeg'), 'Акция.весна');
  assert.equal(cleanLayoutName('  Акция   весна '), 'Акция весна');
  assert.equal(layoutNameProblem('Акция весна'), '');
  assert.match(layoutNameProblem(''), /Укажите/);
  assert.match(layoutNameProblem('a:b'), /нельзя использовать/);
  assert.match(layoutNameProblem('x'.repeat(101)), /100/);
  assert.match(layoutNameProblem('.скрытый'), /точкой/);
  assert.match(layoutNameProblem('Макет_СПУСК'), /_спуск/);
});

test('versionLock: печаталась или уже в заявке — снять с артикула нельзя', async () => {
  const { versionLock } = await import('../js/layouts.js');
  assert.equal(versionLock(null), '');
  assert.equal(versionLock({ version: 2, printed: false, orders: [] }), '');
  assert.equal(versionLock({ version: 2, printed: true, orders: ['FB-0051'] }), 'Версия 2 уже печаталась');
  assert.equal(versionLock({ version: 3, orders: ['FB-0051'] }), 'Версия 3 уже в заявке FB-0051');
  assert.equal(versionLock({ version: 3, orders: ['FB-0051', 'FB-0053'] }), 'Версия 3 уже в заявках FB-0051, FB-0053');
});

test('filterDrafts и assignHint: макеты без артикула по компании и тексту; подсказка, какой версией станет макет', async () => {
  const { filterDrafts, assignHint } = await import('../js/layouts.js');
  const drafts = [{ company: 'ГФ', name: 'Акция весна', file: 'Акция весна.jpg' }, { company: 'СВ', name: 'Ёлка', file: 'Ёлка.jpg', pdf: 'Ёлка.pdf' }];
  assert.deepEqual(filterDrafts(drafts, { company: 'СВ', query: '' }).map(d => d.name), ['Ёлка']);
  assert.deepEqual(filterDrafts(drafts, { company: '', query: 'елка.pdf' }).map(d => d.name), ['Ёлка']);
  assert.deepEqual(filterDrafts(drafts, { company: 'ГФ', query: 'елка' }), []);
  assert.match(assignHint([article], 'ГФ', '10165'), /сейчас версия 4/);
  assert.match(assignHint([article], 'ГФ', '10167'), /станет версией 1/);
  assert.match(assignHint([article], 'ГФ', ''), /Только артикулы компании/);
});

test('layoutsLink и parseLayoutsLink: адрес «Макетов» с фильтром по артикулу и обратно', async () => {
  const { layoutsLink, parseLayoutsLink } = await import('../js/layouts-link.js');
  const link = layoutsLink('ГФ', '19685');
  assert.deepEqual(parseLayoutsLink(link), { company: 'ГФ', sku: '19685', add: false });
  assert.deepEqual(parseLayoutsLink(layoutsLink('СВ', '19295', { add: true })), { company: 'СВ', sku: '19295', add: true });
  assert.equal(parseLayoutsLink('#layouts'), null);
  assert.equal(parseLayoutsLink('#articles?sku=1'), null);
});

test('articlesWithoutLayout: в «Добавить макет» — только артикулы компании без макета', async () => {
  const { articlesWithoutLayout } = await import('../js/layouts.js');
  const articles = [{ companyId: 'ГФ', sku: '1' }, { companyId: 'ГФ', sku: '2' }, { companyId: 'СВ', sku: '1' }];
  const layouts = [{ company: 'ГФ', sku: '1', versions: [{ version: 1 }] }, { company: 'ГФ', sku: '2', versions: [] }];
  assert.deepEqual(articlesWithoutLayout(articles, layouts, 'ГФ').map(item => item.sku), ['2']);
  assert.deepEqual(articlesWithoutLayout(articles, layouts, 'СВ').map(item => item.sku), ['1']);
});

test('base64Blob: байты из base64 и тип картинки', async () => {
  const { base64Blob } = await import('../js/layout-visual.js');
  const blob = base64Blob(Buffer.from('jpg-bytes').toString('base64'), 'image/jpeg');
  assert.equal(blob.type, 'image/jpeg');
  assert.equal(Buffer.from(await blob.arrayBuffer()).toString(), 'jpg-bytes');
});

test('trashText: что уйдёт в корзину, глагол по числу', async () => {
  const { trashText } = await import('../js/layouts.js');
  assert.equal(trashText({}), 'Файл макета уйдёт в корзину Яндекс Диска, оттуда его можно восстановить.');
  assert.equal(trashText({ pdf: 'a.pdf' }), 'Файл макета и PDF уйдут в корзину Яндекс Диска, оттуда их можно восстановить.');
  assert.equal(trashText({ pdf: 'a.pdf', source: 'a.ai' }), 'Файл макета, PDF и спуск уйдут в корзину Яндекс Диска, оттуда их можно восстановить.');
});

test('loadLayouts: свежий список во время загрузки — дожидается её и загружает ещё раз', async () => {
  const { memoryStorage, setStorage } = await import('./helpers.js');
  const { applyAccess } = await import('../js/admin.js');
  const { loadLayouts } = await import('../js/layouts.js');
  setStorage('localStorage', memoryStorage());
  setStorage('sessionStorage', memoryStorage());
  globalThis.window = { FBPRINT_CONFIG: { apiUrl: 'https://script.example.test/exec' } };
  globalThis.location = { hash: '#layouts' };
  applyAccess({ permissions: ['layouts'] });
  const calls = [];
  const replies = [];
  globalThis.fetch = (url, options) => {
    calls.push(JSON.parse(options.body).action);
    return new Promise(resolve => replies.push(() => resolve({ json: async () => ({ ok: true, layouts: [], drafts: [], companies: [], articles: [] }) })));
  };
  const first = loadLayouts();
  await new Promise(resolve => setTimeout(resolve, 0));
  // Правка закончилась, пока шла загрузка: нужен свежий список.
  const fresh = loadLayouts({ force: true });
  await new Promise(resolve => setTimeout(resolve, 0));
  assert.deepEqual(calls, ['layouts']);
  replies.shift()();
  await first;
  await new Promise(resolve => setTimeout(resolve, 0));
  // Первая загрузка закончилась — началась вторая, уже после правки.
  assert.deepEqual(calls, ['layouts', 'layouts']);
  replies.shift()();
  await fresh;
  assert.equal(replies.length, 0);
});
