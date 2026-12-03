// «Создать техтаблицу» на вкладке «Заявки» — только у администратора.
// Окно устроено как «Создать письмо заказчику»: админ отмечает заявки в списке. «Показать техтаблицу» закрывает окно
// и открывает страницу «Техтаблица» (js/tech-page.js) с этими заявками. В таблицу Google ничего не пишется.
import { state } from './state.js';
import { $, cell } from './format.js';
import { dateTime, orderStatus, statusLabels } from './orders.js';
import { isTechHash, loadTechPage, techHash } from './tech-page.js';

const selected = new Set();

function plural(count) {
  const tail = count % 100;
  if (tail >= 11 && tail <= 14) return 'заявок';
  if (count % 10 === 1) return 'заявка';
  if (count % 10 >= 2 && count % 10 <= 4) return 'заявки';
  return 'заявок';
}

// Номера отмеченных заявок от старых к новым — в таком порядке позиции идут в таблицу.
export function techOrderNumbers(list, picked) {
  return list.map(entry => entry.number).filter(number => picked.has(number)).reverse();
}

function renderList() {
  const list = $('#tech-table-list');
  list.replaceChildren(...state.ordersList.map(entry => {
    const item = document.createElement('li');
    const label = document.createElement('label');
    const box = document.createElement('input');
    box.type = 'checkbox';
    box.value = entry.number;
    box.checked = selected.has(entry.number);
    box.addEventListener('change', () => {
      if (box.checked) selected.add(entry.number);
      else selected.delete(entry.number);
      renderSummary();
    });
    const sentAt = new Date(entry.sentAt);
    const text = document.createElement('span');
    text.className = 'email-order-text';
    text.append(
      cell('strong', entry.number),
      cell('span', [Number.isNaN(sentAt.getTime()) ? '' : dateTime.format(sentAt), entry.company, statusLabels[orderStatus(entry)]].filter(Boolean).join(' · '))
    );
    label.append(box, text);
    item.append(label);
    return item;
  }));
  if (!state.ordersList.length) list.replaceChildren(cell('li', 'Заявок пока нет.', 'empty'));
  renderSummary();
}

function renderSummary() {
  // Удалённая заявка выпадает из выбора.
  const known = new Set(state.ordersList.map(entry => entry.number));
  [...selected].forEach(number => { if (!known.has(number)) selected.delete(number); });
  const count = selected.size;
  $('#tech-table-count').textContent = count ? `Выбрано: ${count} ${plural(count)}` : 'Ничего не выбрано';
  const all = $('#tech-table-all');
  all.textContent = known.size > 0 && count === known.size ? 'Снять все' : 'Выбрать все';
  all.hidden = !known.size;
  $('#tech-table-show').disabled = !count;
}

// picked — заявки, отмеченные сразу: со страницы техтаблицы окно открывается с её заявками.
export function openTechTable(picked = []) {
  selected.clear();
  picked.forEach(number => selected.add(number));
  renderList();
  $('#tech-table-dialog').showModal();
}

// Окно закрывается, адрес меняется на страницу техтаблицы. Те же заявки, что уже открыты, — адрес не меняется,
// поэтому страницу просим загрузиться сами (после ошибки она загрузит заново).
function showTechPage() {
  if (!selected.size) return;
  const hash = techHash(techOrderNumbers(state.ordersList, selected));
  $('#tech-table-dialog').close();
  if (location.hash === hash && isTechHash()) loadTechPage();
  else location.hash = hash;
}

export function initTechTable() {
  $('#tech-table').addEventListener('click', () => openTechTable());
  $('#tech-table-all').addEventListener('click', () => {
    const all = state.ordersList.map(entry => entry.number);
    if (selected.size === all.length) selected.clear();
    else all.forEach(number => selected.add(number));
    renderList();
  });
  $('#tech-table-form').addEventListener('submit', event => {
    event.preventDefault();
    showTechPage();
  });
  const close = () => $('#tech-table-dialog').close();
  $('#tech-table-cancel').addEventListener('click', close);
  $('#close-tech-table').addEventListener('click', close);
}

// Список заявок обновился (фоновая загрузка, удаление) — окно показывает свежий.
export function refreshTechTable() {
  if ($('#tech-table-dialog')?.open) renderList();
}
