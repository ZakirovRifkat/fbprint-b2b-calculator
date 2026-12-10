// Раздел «Доступы» на сайте: черновик флажков и проверка названия новой роли.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { installFakeDocument } from './fake-dom.js';

installFakeDocument();
const { draftChanged, draftFrom, roleNameProblem } = await import('../js/access.js');

const data = {
  roles: [{ name: 'Админ', fixed: true, users: 0 }, { name: 'Заказчик', fixed: true, users: 1 }, { name: 'Дизайнер', fixed: false, users: 1 }],
  grants: { 'Админ': ['calc', 'access'], 'Заказчик': ['calc', 'orders'], 'Дизайнер': ['layouts'] }
};

test('draftChanged: флажок, новая или убранная роль — изменения; тот же набор — нет', () => {
  const draft = draftFrom(data);
  assert.equal(draftChanged(draft, data), false);
  draft[2].permissions.add('layoutUpload');
  assert.equal(draftChanged(draft, data), true);
  draft[2].permissions.delete('layoutUpload');
  assert.equal(draftChanged(draft, data), false);
  assert.equal(draftChanged([...draft, { name: 'Менеджер', permissions: new Set() }], data), true);
  assert.equal(draftChanged(draft.slice(0, 2), data), true);
});

test('roleNameProblem: пустое, длинное и повтор без учёта регистра и ё', () => {
  const draft = draftFrom(data);
  assert.equal(roleNameProblem('  ', draft), 'Введите название роли');
  assert.match(roleNameProblem('д'.repeat(41), draft), /40/);
  assert.match(roleNameProblem('дизайнер', draft), /уже есть/);
  assert.equal(roleNameProblem('Менеджер', draft), '');
});
