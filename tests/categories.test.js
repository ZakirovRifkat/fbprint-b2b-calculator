// js/categories.js: числа из формы, что посчитает таблица, подтверждение смены цен, значения для правки.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { installFakeDocument } from './fake-dom.js';

installFakeDocument();
const { autoFieldHint, categoryFormValues, categoryPreview, categorySaveFields, formNumber, formulaValue, priceChanges, parseSize, composeSize } = await import('../js/categories.js');

test('formNumber: запятая, пробелы, пусто и мусор', () => {
  assert.equal(formNumber('1,13'), 1.13);
  assert.equal(formNumber(' 8 000 '), 8000);
  assert.equal(formNumber(''), null);
  assert.equal(formNumber('0'), null);
  assert.equal(formNumber('abc'), null);
  assert.equal(formNumber('-5'), null);
});

test('categoryPreview: формулы таблицы — срочно ×1,5, сниженный ×1,35, «до» = минимум − 1, пустые H и O по умолчанию', () => {
  const preview = categoryPreview({ price: '2', minimum: '4000', roll: '1000', lanes: '3', multiple: '', reducedFrom: '' });
  assert.equal(preview.urgent, 3);
  assert.ok(Math.abs(preview.reducedPrice - 2.7) < 1e-9);
  assert.equal(preview.multiple, 3000);
  assert.equal(preview.reducedFrom, 1000);
  assert.equal(preview.reducedTo, 3999);
  const manual = categoryPreview({ price: '', minimum: '', roll: '1000', lanes: '', multiple: '500', reducedFrom: '800' });
  assert.deepEqual([manual.urgent, manual.multiple, manual.reducedFrom, manual.reducedTo], [null, 500, 800, null]);
  assert.deepEqual([manual.multipleByFormula, manual.reducedFromByFormula], [null, 1000]);
});

test('priceChanges: только изменённые цены, со срочной и сниженной', () => {
  const category = { price: 1.13, emergency: 2.26 };
  assert.deepEqual(priceChanges(category, { price: '1,13', emergency: '2,26' }), []);
  const plainSpaces = list => list.map(item => item.replace(/\s/g, ' '));
  const changes = plainSpaces(priceChanges(category, { price: '1,2', emergency: '2,26' }));
  assert.equal(changes.length, 3);
  assert.match(changes[0], /^Стоимость: 1,13 ₽ → 1,20 ₽$/);
  assert.match(changes[1], /^Срочный заказ: /);
  assert.match(changes[2], /^Сниженный тираж: /);
  assert.deepEqual(plainSpaces(priceChanges(category, { price: '1,13', emergency: '3' })), ['Экстренный заказ: 2,26 ₽ → 3,00 ₽']);
});

test('categoryFormValues: кратность и «от» видны всегда, и посчитанные формулой; числа с запятой', () => {
  const values = categoryFormValues({ size: '60 х 100', color: 'Ч/Б', price: 1.13, emergency: 2.26, minimum: 4000, roll: 2000, lanes: null, multiple: 4000, multipleFormula: true, reducedFrom: 1000, reducedFromFormula: false, material: 'Термо Топ', winding: 3 });
  assert.deepEqual(values, { customer: '', material: 'Термо Топ', winding: '3', size: '60 х 100', color: 'Ч/Б', price: '1,13', emergency: '2,26', minimum: '4000', roll: '2000', lanes: '', multiple: '4000', reducedFrom: '1000' });
  // Старый скрипт без материала и намотки — поля пустые.
  const old = categoryFormValues({ size: '80 х 120', color: 'Цветная', price: 2, emergency: 4, minimum: 1000, roll: null, lanes: null, multiple: 1000, reducedFrom: null });
  assert.deepEqual([old.material, old.winding], ['', '']);
});

test('кратность и «от»: значение по формуле, подсказка, при сохранении равное формуле уходит пустым', () => {
  const form = { roll: '2000', lanes: '4', multiple: '8000', reducedFrom: '2000' };
  assert.equal(formulaValue(form, 'multiple'), '8000');
  assert.equal(formulaValue(form, 'reducedFrom'), '2000');
  assert.equal(formulaValue({ roll: '', lanes: '4' }, 'multiple'), '');
  assert.equal(autoFieldHint(form, 'multiple'), 'Считается: в роле × ручьёв. Можно поменять');
  assert.equal(autoFieldHint(form, 'reducedFrom'), 'Считается: как «в роле». Можно поменять');
  assert.equal(autoFieldHint({ ...form, multiple: '6000' }, 'multiple').replace(/\s/g, ' '), 'Своё значение. По формуле — 8 000. Очистите поле, чтобы вернуть');
  // Равное формуле — пусто: в таблице остаётся формула. Своё — как есть.
  assert.deepEqual(categorySaveFields(form), { ...form, multiple: '', reducedFrom: '' });
  assert.deepEqual(categorySaveFields({ ...form, multiple: '6 000', reducedFrom: '1500' }), { ...form, multiple: '6 000', reducedFrom: '1500' });
});

test('материал и намотка: подсказки материалов и текст в таблице', async () => {
  const { categoryValues, picklistOptions, productionText } = await import('../js/categories.js');
  assert.deepEqual(categoryValues([{ material: 'п/гл' }, { material: 'Термо Топ' }, { material: '' }, { material: 'Термо Топ' }, {}], 'material'), ['п/гл', 'Термо Топ']);
  const labels = options => options.map(option => `${option.value}=${option.label}`);
  // Варианты из пиклиста; значение из таблицы не из пиклиста — с пометкой.
  assert.deepEqual(labels(picklistOptions(['Цветная', 'Ч/Б'], 'Ч/Б', [], 'Выберите цветность')), ['=Выберите цветность', 'Цветная=Цветная', 'Ч/Б=Ч/Б']);
  assert.deepEqual(labels(picklistOptions(['Цветная'], 'Пустышка', [], 'Выберите цветность')), ['=Выберите цветность', 'Цветная=Цветная', 'Пустышка=Пустышка — нет в списке «Пиклисты»']);
  // Пиклиста нет — запасной список.
  assert.deepEqual(labels(picklistOptions(null, '', ['Термо Топ'], 'Выберите материал')), ['=Выберите материал', 'Термо Топ=Термо Топ']);
  assert.equal(productionText({ material: 'Термо Топ', winding: 3 }), 'Термо Топ · намотка 3');
  assert.equal(productionText({ material: 'п/гл', winding: null }), 'п/гл');
  assert.equal(productionText({ material: '', winding: null }), 'Материал и намотка не указаны');
});

test('parseSize и composeSize: две стороны через «х» без пробелов, меньшая первой; круглая — D', () => {
  assert.deepEqual(parseSize('80 х 120'), { round: false, a: '80', b: '120' });
  assert.deepEqual(parseSize('72,6х77'), { round: false, a: '72,6', b: '77' });
  assert.deepEqual(parseSize('D110'), { round: true, a: '110', b: '' });
  assert.deepEqual(parseSize('D=105'), { round: true, a: '105', b: '' });
  assert.deepEqual(parseSize('что-то'), { round: false, a: 'что-то', b: '' });
  assert.equal(composeSize({ round: false, a: '120', b: '80' }), '80х120');
  assert.equal(composeSize({ round: false, a: '77', b: '72.6' }), '72,6х77');
  assert.equal(composeSize({ round: true, a: '110', b: '999' }), 'D110');
  assert.equal(composeSize({ round: false, a: '80', b: '' }), '');
  assert.equal(composeSize({ round: false, a: 'восемь', b: '120' }), '');
});
