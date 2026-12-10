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
const named = { company: 'СВ', sku: '', name: 'Бирка халат', size: '35х110', current: '', versions: [{ version: 1, file: 'СВ_бирка_1.jpg' }] };

test('layoutTitle: префикс и артикул, без артикула — префикс и название', () => {
  assert.equal(layoutTitle(article), 'ГФ 10165');
  assert.equal(layoutTitle(named), 'СВ · Бирка халат');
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

test('layoutChoiceProblem: макет — JPEG; PDF — .pdf; исходник — свой список; пустой файл — ошибка', () => {
  assert.equal(layoutChoiceProblem('layout', { name: 'a.JPG', size: 5 }), '');
  assert.match(layoutChoiceProblem('layout', { name: 'a.png', size: 5 }), /JPEG/);
  assert.equal(layoutChoiceProblem('pdf', { name: 'печать.PDF', size: 5 }), '');
  assert.match(layoutChoiceProblem('pdf', { name: 'a.jpg', size: 5 }), /PDF/);
  assert.match(layoutChoiceProblem('source', { name: 'a.pdf', size: 5 }), /Исходник/);
  assert.equal(layoutChoiceProblem('source', { name: 'Салат финал.ai', size: 5 }), '');
  assert.match(layoutChoiceProblem('source', { name: 'a.docx', size: 5 }), /Исходник/);
  assert.equal(layoutChoiceProblem('source', { name: 'a.ai', size: 0 }), 'Файл пустой');
  assert.equal(layoutChoiceProblem('layout', null), '');
});

test('layoutRef: с артикулом — компания и артикул, без — компания и название', () => {
  assert.deepEqual(layoutRef(article), { company: 'ГФ', sku: '10165' });
  assert.deepEqual(layoutRef(named), { company: 'СВ', name: 'Бирка халат' });
});
