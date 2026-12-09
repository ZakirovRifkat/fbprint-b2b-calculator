// Раздел «Макеты» на сайте: подпись макета, текущая версия, фильтр.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { installFakeDocument } from './fake-dom.js';

installFakeDocument();
const { currentVersion, filterLayouts, layoutTitle } = await import('../js/layouts.js');

const article = {
  company: 'ГФ', sku: '10165', name: 'Салат', size: '80х120', current: 'ГФ_10165_3_80x120.jpg',
  versions: [{ version: 4, file: 'ГФ_10165_4_80x120.jpg' }, { version: 3, file: 'ГФ_10165_3_80x120.jpg' }]
};
const named = { company: 'СВ', sku: '', name: 'Бирка халат', size: '35х110', current: '', versions: [{ version: 1, file: 'СВ_бирка_1.jpg' }] };

test('layoutTitle: префикс и артикул, без артикула — префикс и название', () => {
  assert.equal(layoutTitle(article), 'ГФ 10165');
  assert.equal(layoutTitle(named), 'СВ · Бирка халат');
});

test('currentVersion: версия из «Макета» артикула, иначе самая новая', () => {
  assert.equal(currentVersion(article).version, 3);
  assert.equal(currentVersion(named).version, 1);
  assert.equal(currentVersion({ ...article, current: 'гф_10165_4_80X120.JPG'.replace('X', 'x') }).version, 4);
  assert.equal(currentVersion({ ...article, versions: [] }), null);
});

test('filterLayouts: по компании и по тексту — артикул, название, имя файла', () => {
  const list = [article, named];
  assert.deepEqual(filterLayouts(list, { company: 'СВ', query: '' }), [named]);
  assert.deepEqual(filterLayouts(list, { company: '', query: 'халат' }), [named]);
  assert.deepEqual(filterLayouts(list, { company: '', query: '10165_4' }), [article]);
  assert.deepEqual(filterLayouts(list, { company: 'ГФ', query: 'халат' }), []);
});
