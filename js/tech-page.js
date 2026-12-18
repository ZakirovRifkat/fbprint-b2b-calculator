// Страница «Техтаблица» — только у администратора. Адрес #tech?orders=FB-0041,FB-0043: заявки от старых к новым.
// Сайт загружает позиции заявок и данные техтаблицы (действие techData: листы «Формы» и «Машины», категории
// и артикулы) и показывает техтаблицу блоками. Машина строки — из артикула, форма — по размеру категории и машине.
// Если у машины есть разворот этой этикетки, у строки активна галочка «Разворот»: параметры, метры и рулоны
// пересчитываются. Над таблицей — фильтр по машинам: скрытые машины пропадают из таблицы, блок без строк — целиком.
// «Скачать» отдаёт файл по фильтру, «Скачать все» — без фильтра (js/tech-table.js). В таблицу Google ничего не пишется.
import { $, cell, integer, skeletonLine } from './format.js';
import { toast } from './toast.js';
import { orderLinesFor } from './orders.js';
import { saveWorkbook } from './excel.js';
import { postAction, can } from './admin.js';
import {
  blockTitle, buildTechWorkbook, filterTechModel, setTechMachine, setTechRotation, techBlockers, techFileName, techIssues,
  techMachineCounts, techMachineOptions,
  layoutsToMark, techModel, techModelLines, techRowValues
} from './tech-table.js';
import { openTechTable } from './tech-dialog.js';

const COLOR_DEFAULT = 'Указать!';
const decimal = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 3 });
const meters = new Intl.NumberFormat('ru-RU', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const COLUMNS = [
  ['Заявки'], ['Артикул'], ['Версия', 'num'], ['Наименование'], ['Тираж', 'num'], ['Новый/Повтор'], ['Машина'], ['Разворот'], ['Печать'], ['Рапорт, мм', 'num'], ['Рядов', 'num'],
  ['На форме', 'num'], ['Ширина, мм', 'num'], ['П/м', 'num'], ['Шт. в роле', 'num'], ['П/м в роле', 'num']
];

// Что сейчас на странице: заявки, позиции, модель с выбранными машинами. Тот же адрес — та же модель,
// поэтому выбор машин переживает уход на другую вкладку и возвращение.
let page = null;
let busy = false;

// Адрес страницы по номерам заявок и обратно. Номер — как в списке заявок («FB-0041 от 07.11.2026»):
// буквы, цифры, пробелы, точки и дефисы. Остальное отбрасывается.
export function techHash(numbers) {
  return `#tech?orders=${numbers.map(encodeURIComponent).join(',')}`;
}

export function techHashOrders(hash = location.hash) {
  const match = String(hash).match(/^#tech(?:\?orders=([^&]*))?$/);
  if (!match || !match[1]) return [];
  return [...new Set(match[1].split(',').map(part => decodeURIComponent(part).trim()).filter(part => /^[\p{L}\d .-]+$/u.test(part)))];
}

export const isTechHash = (hash = location.hash) => /^#tech(\?|$)/.test(String(hash));

// Текст ошибки загрузки данных техтаблицы. Сервер объяснил причину — его текст; старый скрипт без techData
// отвечает UNKNOWN_ACTION; нет ответа — просьба повторить.
export function techErrorText(error) {
  if (error?.code === 'UNKNOWN_ACTION') return 'Сервер пока не отдаёт данные техтаблицы: нужно обновить развёртывание Apps Script';
  if (error?.code && error.reason) return error.reason.replace(/\.$/, '');
  return 'Не удалось загрузить данные техтаблицы. Попробуйте ещё раз';
}

// Ошибки над таблицей: без них по строке не собрать параметры печати, поэтому файл не скачивается.
export function techErrors({ noArticle = [], noCategory = [], noMachine = [] } = {}) {
  const notes = [];
  if (noMachine.length) notes.push(`У артикулов ${noMachine.join(', ')} не указана машина. Выберите её в строке таблицы или укажите на вкладке «Артикулы».`);
  if (noCategory.length) notes.push(`У артикулов ${noCategory.join(', ')} нет категории или её нет на листе «Категории». Укажите её на вкладке «Артикулы».`);
  if (noArticle.length) notes.push(`Артикулов ${noArticle.join(', ')} нет в каталоге: их удалили или сменили номер.`);
  return notes;
}

// Предупреждения над таблицей — по строке на тему: у машины нет формы под размер, размеры без форм вовсе
// (с машинами, которые могли бы их печатать), нет «Печати», машина не печатает краску, неизвестная машина,
// формы не сходятся с размером или машиной, ручьи категории против рядов формы, разные материалы в блоке,
// нет шт. в роле, материала или намотки у категории, заявки без позиций. Файл при этом собирается.
export function techWarnings({ noForm = [], unknownSizes = [], sizeCandidates = [], noPrint = [], paintMismatch = [], unknownMachine = [], formProblems = [], lanesMismatch = [], mixedMaterials = [], noRoll = [], noMaterial = [], noWinding = [], noLayout = [], layoutsChecked = true } = {}, empty = []) {
  const notes = [];
  if (!layoutsChecked) notes.push('Яндекс Диск не ответил: файлы макетов взяты только из колонки «Макет», у артикулов без неё «Новый/Повтор» не определён.');
  if (noLayout.length) notes.push(`У артикулов ${noLayout.join(', ')} не найден файл макета: «Новый/Повтор» не определить, в файле — «Повтор/Новый?».`);
  if (noForm.length) notes.push(`Нет формы у машины артикула: ${noForm.join('; ')}. Параметры этих строк в файле пустые — добавьте форму на лист «Формы» или смените машину артикула.`);
  if (unknownSizes.length) {
    const candidates = new Map(sizeCandidates.map(item => [item.size, item.machines]));
    const sizes = unknownSizes.map(size => {
      const list = candidates.get(size);
      if (!list) return size;
      if (!list.length) return `${size} — по пределам не подходит ни одна машина`;
      return `${size} — по пределам ${list.length > 1 ? 'подходят' : 'подходит'} ${list.join(', ')}`;
    });
    notes.push(`Форм этих размеров нет ни на одной машине: ${sizes.join('; ')}. В файле они в конце листа.`);
  }
  if (noPrint.length) notes.push(`У артикулов ${noPrint.join(', ')} не заполнена «Печать»: в файле «Указать!».`);
  if (paintMismatch.length) notes.push(`Машина не печатает краску артикула: ${paintMismatch.join(', ')}.`);
  if (unknownMachine.length) notes.push(`Машины нет на листе «Машины»: ${unknownMachine.join(', ')}.`);
  if (formProblems.length) notes.push(`Проверьте формы. ${formProblems.join('. ')}.`);
  if (lanesMismatch.length) notes.push(`Ручьи категории не совпадают с рядами формы: ${lanesMismatch.join(', ')}. Кратность тиража посчитана под другое число рядов — рулоны могут выйти неполными.`);
  if (mixedMaterials.length) notes.push(`В одном блоке разные материалы: ${mixedMaterials.join('; ')}. В итоге по ширине названы все материалы этой ширины.`);
  if (noRoll.length) notes.push(`У категории артикулов ${noRoll.join(', ')} не заполнено «Кол-во в роле»: метры посчитаны, рулоны — нет.`);
  if (noMaterial.length) notes.push(`У категории артикулов ${noMaterial.join(', ')} не заполнен «Материал»: в итоге блока назван «Термо Топ».`);
  if (noWinding.length) notes.push(`У категории артикулов ${noWinding.join(', ')} не заполнена «Намотка»: в файле она пустая.`);
  if (empty.length) notes.push(`Без позиций: ${empty.join(', ')}.`);
  return notes;
}

function plural(count) {
  const tail = count % 100;
  if (tail >= 11 && tail <= 14) return 'заявкам';
  if (count % 10 === 1) return 'заявке';
  return 'заявкам';
}

const numberCell = (value, format = decimal) => cell('td', value === '' || value === null || value === undefined ? '' : format.format(value), 'num');

// Почему у строки нет параметров печати — подсказка в ячейке «Машина».
const ISSUE_TEXT = {
  noArticle: 'Артикула нет в каталоге',
  noCategory: 'Нет категории',
  noMachine: 'Машина не указана',
  noForm: 'Нет формы этого размера'
};

// Ячейка «Машина»: список машин, сначала — машина артикула. Сменили — форма, параметры, метры и рулоны строки
// пересчитываются сразу (артикул в каталоге не меняется). Машина без формы этого размера — с пометкой.
// Артикула или категории нет — списка нет: без размера форму не подобрать.
function machineCell(row, index) {
  const td = document.createElement('td');
  td.dataset.cell = 'machine';
  if (row.issue === 'noArticle' || row.issue === 'noCategory') {
    td.textContent = row.machine || '—';
  } else {
    const select = document.createElement('select');
    select.dataset.machineKey = index;
    select.disabled = busy;
    select.setAttribute('aria-label', `Машина для артикула ${row.sku}`);
    const options = techMachineOptions(row, page.model).map(({ value, hasForm, printsColor }) => {
      const note = [
        value === row.articleMachine ? 'из артикула' : '',
        hasForm ? '' : 'нет формы',
        printsColor ? '' : `не печатает ${row.print}`
      ].filter(Boolean).join(', ');
      return new Option(note ? `${value} — ${note}` : value, value);
    });
    if (!row.machine) options.unshift(new Option('Выберите машину', ''));
    select.replaceChildren(...options);
    select.value = row.machine;
    if (row.machine !== row.articleMachine) {
      select.classList.add('is-changed');
      select.title = row.articleMachine ? `В артикуле — ${row.articleMachine}` : 'В артикуле машина не указана';
    }
    if (row.issue === 'noForm') select.classList.add('is-warning');
    select.addEventListener('change', () => {
      setTechMachine(row, select.value, page.model.forms);
      Object.assign(page.model, techIssues(page.model));
      render();
      $('#tech-grid').querySelector(`select[data-machine-key="${page.shown.indexOf(row)}"]`)?.focus();
    });
    td.append(select);
  }
  if (row.issue) {
    td.classList.add(row.issue === 'noForm' ? 'is-warning' : 'is-error');
    td.append(cell('small', ISSUE_TEXT[row.issue]));
  }
  return td;
}

// Ячейка «Новый/Повтор»: выбор, как в файле. Сайт ставит его по отметке о печати, технолог может поправить
// (решение от 10.12.2026); поправленная ячейка отмечена. Подсказка — какой файл макета проверялся.
function repeatCell(row, index) {
  const td = document.createElement('td');
  td.dataset.cell = 'repeat';
  if (row.autoRepeat === undefined) row.autoRepeat = row.repeat;
  const select = document.createElement('select');
  select.className = 'repeat-select';
  select.dataset.repeatKey = index;
  select.disabled = busy;
  select.setAttribute('aria-label', `Новый или повтор для артикула ${row.sku}`);
  const options = [new Option('Новый', 'Новый'), new Option('Повтор', 'Повтор')];
  if (!row.repeat) options.unshift(new Option('Не определён', ''));
  select.replaceChildren(...options);
  select.value = row.repeat || '';
  select.dataset.state = row.repeat === 'Повтор' ? 'repeat' : row.repeat === 'Новый' ? 'new' : 'unknown';
  const changed = row.repeat !== row.autoRepeat;
  select.classList.toggle('is-changed', changed);
  select.title = [row.layout ? `Макет: ${row.layout}` : 'Файл макета не найден: в файле будет «Повтор/Новый?»',
    changed ? `Сайт определил: ${row.autoRepeat || 'не определён'}` : ''].filter(Boolean).join('. ');
  select.addEventListener('change', () => {
    row.repeat = select.value;
    render();
    $('#tech-grid').querySelector(`select[data-repeat-key="${index}"]`)?.focus();
  });
  td.append(select);
  return td;
}

// Ячейка «Разворот»: галочка. Активна, только если у машины артикула есть разворот этой этикетки.
function rotationCell(row, index) {
  const td = document.createElement('td');
  td.dataset.cell = 'rotation';
  const box = document.createElement('input');
  box.type = 'checkbox';
  box.dataset.key = index;
  box.checked = row.turned;
  box.disabled = busy || !row.rotated;
  box.setAttribute('aria-label', row.rotated
    ? `Разворот ${row.rotated.size} для артикула ${row.sku}`
    : `Разворота нет для артикула ${row.sku}`);
  box.title = row.rotated ? `Печатать разворотом: форма ${row.rotated.size}, ${row.machine}` : 'У этой машины нет разворота этой этикетки';
  box.addEventListener('change', () => {
    setTechRotation(row, box.checked);
    Object.assign(page.model, techIssues(page.model));
    render();
    $('#tech-grid').querySelector(`input[data-key="${index}"]`)?.focus();
  });
  td.append(box);
  return td;
}

function itemRow(group, row, index) {
  const tr = document.createElement('tr');
  const form = row.form;
  const values = techRowValues(row.quantity, form?.params ?? null, form ? row.roll ?? null : null);
  const [rapport, lanes, perForm, width] = form?.params ?? [];
  const name = cell('td', row.name, 'name');
  tr.append(
    // Номера заявок — с неразрывным дефисом: «FB‑0041» не переносится посередине, переносы — между заявками.
    cell('td', (row.orders ?? []).map(number => number.replace(/-/g, '‑')).join(', '), 'orders'),
    cell('td', row.sku, 'sku'),
    cell('td', row.version ?? '—', 'version'),
    name,
    numberCell(row.quantity, integer),
    repeatCell(row, index),
    machineCell(row, index),
    rotationCell(row, index),
    cell('td', row.print || COLOR_DEFAULT, row.print ? 'print' : 'missing'),
    numberCell(rapport), numberCell(lanes), numberCell(perForm), numberCell(width),
    numberCell(values.meters, meters),
    cell('td', values.rollText, 'num'),
    cell('td', values.rollMetersText, 'num')
  );
  return { tr, meters: Number(values.meters) || 0 };
}

// Модель по фильтру машин: её показывает таблица и скачивает «Скачать».
const shownModel = () => filterTechModel(page.model, page.hidden);

// Можно ли скачать модель: есть строки и нет ошибок, без которых не собрать параметры.
const canDownload = model => Boolean(model?.groups.length) && techBlockers(model).length === 0;

// Подпись машины в фильтре; без машины — «Без машины».
const machineLabel = machine => machine || 'Без машины';

// Фильтр по машинам — выпадающий список с галочками, можно выбрать несколько. Отмечена — машина видна.
// На кнопке списка — что выбрано: «все», «Nilpeter, CDS» или «не выбраны».
function renderFilter() {
  const counts = techMachineCounts(page.model);
  $('#tech-machines').replaceChildren(...counts.map(({ machine, rows }) => {
    const label = document.createElement('label');
    const box = document.createElement('input');
    box.type = 'checkbox';
    box.dataset.machine = machine;
    box.checked = !page.hidden.has(machine);
    box.disabled = busy;
    label.append(box, cell('span', machineLabel(machine)), cell('small', String(rows)));
    return label;
  }));
  const shown = counts.filter(({ machine }) => !page.hidden.has(machine)).map(({ machine }) => machineLabel(machine));
  $('#tech-machine-summary').textContent = shown.length === counts.length ? 'все' : shown.length ? shown.join(', ') : 'не выбраны';
  let note = '';
  if (!shown.length) note = 'Выберите хотя бы одну машину, чтобы скачать по фильтру.';
  else if (shown.length < counts.length) note = '«Скачать» — только выбранные машины, «Скачать все» — все.';
  $('#tech-filter-note').textContent = note;
}

function toggleMachine(machine, on) {
  if (busy || page?.status !== 'ready') return;
  if (on) page.hidden.delete(machine);
  else page.hidden.add(machine);
  render();
  [...$('#tech-machines').querySelectorAll('input')].find(box => box.dataset.machine === machine)?.focus();
}

// Таблица блок за блоком, как в файле, — только машины, которые не скрыты фильтром.
function renderTable() {
  const table = $('#tech-grid');
  const head = document.createElement('thead');
  const headRow = document.createElement('tr');
  headRow.append(...COLUMNS.map(([text, kind]) => {
    const th = cell('th', text, kind);
    th.scope = 'col';
    return th;
  }));
  head.append(headRow);
  let index = 0;
  let total = 0;
  const model = shownModel();
  // Строки по номеру галочки «Разворот»: номер — порядок строки в показанной таблице.
  page.shown = model.groups.flatMap(group => group.rows);
  const bodies = model.groups.map(group => {
    const body = document.createElement('tbody');
    const title = document.createElement('tr');
    title.className = 'tech-block';
    const th = document.createElement('th');
    th.colSpan = COLUMNS.length;
    th.scope = 'rowgroup';
    th.textContent = `Этикетки ${group.block.unknown ? group.block.size : blockTitle(group.block)}`;
    if (group.block.unknown) th.append(cell('small', 'нет формы: параметры заполнит технолог'));
    title.append(th);
    const rows = group.rows.map(row => itemRow(group, row, index++));
    const quantity = group.rows.reduce((sum, row) => sum + row.quantity, 0);
    total += quantity;
    const sum = document.createElement('tr');
    sum.className = 'tech-total';
    const label = cell('td', 'Итого по блоку');
    label.colSpan = 4;
    const filler = cell('td', '');
    filler.colSpan = 8;
    const tail = cell('td', '');
    tail.colSpan = 2;
    sum.append(label, numberCell(quantity, integer), filler, numberCell(rows.reduce((acc, item) => acc + item.meters, 0), meters), tail);
    body.append(title, ...rows.map(item => item.tr), sum);
    return body;
  });
  const foot = document.createElement('tfoot');
  const final = document.createElement('tr');
  const label = cell('td', 'Общий тираж');
  label.colSpan = 4;
  const rest = cell('td', '');
  rest.colSpan = COLUMNS.length - 5;
  final.append(label, numberCell(total, integer), rest);
  foot.append(final);
  table.replaceChildren(head, ...bodies, foot);
}

// Состояние страницы: загрузка, ошибка, нет заявок или готовая таблица.
function render() {
  const status = page?.status ?? 'empty';
  $('#tech-view').ariaBusy = String(status === 'loading');
  const numbers = page?.numbers ?? [];
  $('#tech-summary').textContent = numbers.length
    ? `По ${plural(numbers.length)} ${numbers.map(number => number.split(' от ')[0].replace(/-/g, '‑')).join(', ')}. Машина — из артикула, её можно сменить в строке: рапорт, ряды, форма, ширина, метры и рулоны подтянутся сразу. Если у машины есть разворот этикетки, его можно включить галочкой. Фильтр по машинам скрывает их строки: «Скачать» отдаёт таблицу по фильтру, «Скачать все» — целиком.`
    : 'Заявки не выбраны. Нажмите «Выбрать другие заявки» и отметьте нужные.';
  $('#tech-loading').hidden = status !== 'loading';
  if (status === 'loading' && !$('#tech-loading').childElementCount) {
    $('#tech-loading').append(...Array.from({ length: 6 }, (_, index) => skeletonLine(index % 3 ? '' : 'short')));
  }
  $('#tech-error').hidden = status !== 'error';
  $('#tech-error-text').textContent = status === 'error' ? page.error : '';
  const ready = status === 'ready';
  const errors = ready ? techErrors(page.model) : [];
  $('#tech-problems').replaceChildren(...errors.map(note => cell('p', note)), ...(errors.length ? [cell('p', 'Пока это не исправлено, файл не скачать. После правки обновите страницу.')] : []));
  $('#tech-problems').hidden = !errors.length;
  const warnings = ready ? techWarnings(page.model, page.empty) : [];
  $('#tech-warnings').replaceChildren(...warnings.map(note => cell('p', note)));
  $('#tech-warnings').hidden = !warnings.length;
  $('#tech-toolbar').hidden = !ready;
  $('#tech-table-wrap').hidden = !ready;
  setButtons();
  if (ready) {
    renderFilter();
    renderTable();
  } else $('#tech-grid').replaceChildren();
}

async function load(numbers) {
  const key = numbers.join(',');
  page = { key, numbers, status: 'loading' };
  render();
  const current = page;
  try {
    const lines = [];
    const empty = [];
    for (const number of numbers) {
      let own;
      try {
        own = await orderLinesFor(number);
      } catch (error) {
        console.warn(`Позиции заявки ${number} не загружены:`, error);
        throw new Error(`Не удалось загрузить позиции заявки ${number}. Попробуйте ещё раз`);
      }
      if (!own.length) empty.push(number);
      // Номер заявки у каждой позиции: в техтаблице у артикула видно, из каких заявок он (без даты: «FB-0041»).
      const order = number.split(' от ')[0];
      lines.push(...own.map(line => ({ ...line, order })));
    }
    if (!lines.length) throw new Error('В выбранных заявках нет позиций: их отправили до того, как сайт начал их сохранять');
    let tech;
    try {
      tech = await postAction('techData', {}, 30000);
    } catch (error) {
      console.warn('Данные техтаблицы не загружены:', error);
      throw new Error(techErrorText(error));
    }
    if (page !== current) return;
    Object.assign(page, { status: 'ready', lines, empty, model: techModel(lines, tech, { orders: numbers }), hidden: new Set() });
  } catch (error) {
    if (page !== current) return;
    Object.assign(page, { status: 'error', error: `${error.message}.` });
  }
  render();
}

// Открыта страница техтаблицы: те же заявки, что уже на странице, — ничего не загружаем заново.
// Новые заявки или прошлая ошибка — загружаем. Вызывается при смене адреса и после входа.
export function loadTechPage({ retry = false } = {}) {
  if (!isTechHash() || !can('techTable')) return;
  const numbers = techHashOrders();
  if (!numbers.length) {
    page = null;
    render();
    return;
  }
  // Таблица уже на странице: не перерисовываем, иначе фоновое обновление заявок сбросит открытый список машин.
  const key = numbers.join(',');
  if (page?.key === key && (page.status === 'loading' || (page.status === 'ready' && !retry))) return;
  load(numbers);
}

// Роль сменилась на клиентскую или выход — страница забывает заявки и выбор машин.
export function forgetTechPage() {
  page = null;
}

// Кнопки скачивания: «Скачать» — по фильтру, «Скачать все» — вся модель.
function setButtons() {
  const ready = page?.status === 'ready';
  $('#tech-download').disabled = busy || !ready || !canDownload(shownModel());
  $('#tech-download-all').disabled = busy || !ready || !canDownload(page.model);
  $('#tech-pick').disabled = busy;
}

function setBusy(value) {
  busy = value;
  $('#tech-download').ariaBusy = String(busy);
  $('#tech-download-label').textContent = busy ? 'Готовим файл…' : 'Скачать';
  setButtons();
  $('#tech-machines').querySelectorAll('input').forEach(box => { box.disabled = busy; });
  $('#tech-grid').querySelectorAll('input[data-key]').forEach(box => {
    const row = page?.shown?.[Number(box.dataset.key)];
    box.disabled = busy || !row?.rotated;
  });
  $('#tech-grid').querySelectorAll('select[data-machine-key]').forEach(select => { select.disabled = busy; });
}

// all — без фильтра. По фильтру в имени файла — видимые машины.
async function download({ all = false } = {}) {
  if (busy || page?.status !== 'ready') return;
  const model = all ? page.model : shownModel();
  if (!canDownload(model)) return;
  const machines = all || !page.hidden.size ? [] : techMachineCounts(model).map(item => item.machine);
  setBusy(true);
  try {
    const { book } = await buildTechWorkbook(techModelLines(page.lines, model), { model });
    await saveWorkbook(book, techFileName(new Date(), machines));
    toast(machines.length ? `Техтаблица скачана: ${machines.map(machineLabel).join(', ')}.` : 'Техтаблица скачана.');
  } catch (error) {
    console.warn('Техтаблица не собрана:', error);
    toast('Не удалось собрать файл техтаблицы. Попробуйте ещё раз.', { persist: true });
    setBusy(false);
    return;
  }
  await markPrinted(model);
  setBusy(false);
}

// Новые макеты скачанной техтаблицы — отметка о печати на листе «Макеты» вместе с номерами заявок. В следующих заявках
// они станут «Повтор»; эта же техтаблица, скачанная ещё раз, покажет их «Новый».
async function markPrinted(model) {
  const items = layoutsToMark(model);
  if (!items.length) return;
  try {
    await postAction('markPrinted', { orders: model.orders, items }, 30000);
  } catch (error) {
    console.warn('Напечатанные макеты не отмечены:', error);
    toast('Файл скачан, но новые макеты не отмечены как напечатанные. В следующей техтаблице они снова будут «Новый».', { persist: true });
  }
}

export function initTechPage() {
  $('#tech-download').addEventListener('click', () => download());
  $('#tech-download-all').addEventListener('click', () => download({ all: true }));
  $('#tech-machines').addEventListener('change', event => {
    const box = event.target.closest('input[data-machine]');
    if (box) toggleMachine(box.dataset.machine, box.checked);
  });
  // Список закрывается кликом мимо него и по Esc.
  document.addEventListener('click', event => {
    const select = $('#tech-machine-select');
    if (select.open && !select.contains(event.target)) select.open = false;
  });
  $('#tech-machine-select').addEventListener('keydown', event => {
    if (event.key !== 'Escape') return;
    $('#tech-machine-select').open = false;
    $('#tech-machine-select summary').focus();
  });
  $('#tech-pick').addEventListener('click', () => openTechTable(page?.numbers ?? []));
  $('#tech-retry').addEventListener('click', () => loadTechPage({ retry: true }));
}
