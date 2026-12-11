// Вкладка «Категории» у администратора: категории листа «Категории» — цены, тиражи, кратность.
// Сайт меняет только то, что на листе вводится руками, и H/O (кратность, сниженный тираж «от»).
// Срочная цена, «до» и цена сниженного тиража остаются формулами таблицы: здесь они только показаны.
import { $, money, skeletonLine } from './format.js';
import { adminErrorText, can, postAction, setFormReadOnly, TRASH_ICON } from './admin.js';
import { confirmAction } from './confirm.js';
import { toast } from './toast.js';

export const categoryRowsRequest = () => postAction('categoryRows', {}, 30000);
export const saveCategoryRequest = fields => postAction('saveCategory', fields, 30000);
export const deleteCategoryRequest = fields => postAction('deleteCategory', fields, 30000);

// Коэффициенты формул листа: L = D × 1,5, R = D × 1,35, Q = E − 1.
export const URGENT_RATE = 1.5;
export const REDUCED_RATE = 1.35;

// Число из поля формы: «1,13» → 1.13, «8 000» → 8000. Пусто или не число — null.
export function formNumber(value) {
  const raw = String(value ?? '').trim().replace(/\s/g, '').replace(',', '.');
  if (!/^\d+(\.\d+)?$/.test(raw)) return null;
  const number = Number(raw);
  return number > 0 ? number : null;
}

// Что посчитает таблица по полям формы: срочная цена, кратность, сниженный тираж «от»–«до» и его цена.
export function categoryPreview(form) {
  const price = formNumber(form.price);
  const minimum = formNumber(form.minimum);
  const roll = formNumber(form.roll);
  const lanes = formNumber(form.lanes);
  return {
    // Что дали бы формулы таблицы, если поле оставить пустым.
    multipleByFormula: roll !== null && lanes !== null ? roll * lanes : null,
    reducedFromByFormula: roll,
    urgent: price === null ? null : price * URGENT_RATE,
    reducedPrice: price === null ? null : price * REDUCED_RATE,
    multiple: formNumber(form.multiple) ?? (roll !== null && lanes !== null ? roll * lanes : null),
    reducedFrom: formNumber(form.reducedFrom) ?? roll,
    reducedTo: minimum === null ? null : minimum - 1
  };
}

// Изменения цен при правке: [«Стоимость: 1,13 ₽ → 1,20 ₽», …]. Пусто — цены те же.
export function priceChanges(category, form) {
  const changes = [];
  const before = { price: Number(category.price), emergency: Number(category.emergency) };
  const after = { price: formNumber(form.price), emergency: formNumber(form.emergency) };
  const label = { price: 'Стоимость', emergency: 'Экстренный заказ' };
  ['price', 'emergency'].forEach(key => {
    if (after[key] !== null && Math.abs(after[key] - before[key]) > 1e-9) {
      changes.push(`${label[key]}: ${money.format(before[key])} → ${money.format(after[key])}`);
    }
  });
  if (after.price !== null && Math.abs(after.price - before.price) > 1e-9) {
    changes.push(`Срочный заказ: ${money.format(before.price * URGENT_RATE)} → ${money.format(after.price * URGENT_RATE)}`);
    changes.push(`Сниженный тираж: ${money.format(before.price * REDUCED_RATE)} → ${money.format(after.price * REDUCED_RATE)}`);
  }
  return changes;
}

// Номера намотки в списке формы.
export const WINDINGS = [1, 2, 3, 4];

// Значения поля key, уже записанные в категориях, без повторов, по алфавиту. Запасной список, если пиклиста нет.
export function categoryValues(list, key) {
  return [...new Set((Array.isArray(list) ? list : []).map(item => String(item[key] ?? '').trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'ru'));
}

// Пункты выпадающего списка из пиклиста: пустой пункт, варианты, а значение из таблицы, которого в пиклисте нет, —
// с пометкой, чтобы его не потерять молча. Пиклиста нет (старый скрипт или нет листа) — варианты из fallback.
export function picklistOptions(picklist, current, fallback, placeholder) {
  const values = Array.isArray(picklist) ? picklist : (Array.isArray(fallback) ? fallback : []);
  const options = [{ value: '', label: placeholder }, ...values.map(value => ({ value, label: value }))];
  if (current && !values.includes(current)) options.push({ value: current, label: `${current} — нет в списке «Пиклисты»` });
  return options;
}

// Материал и намотка в таблице категорий: «Термо Топ · намотка 3». Пусто — «не указаны».
export function productionText(category) {
  const parts = [];
  if (category?.material) parts.push(category.material);
  if (category?.winding !== null && category?.winding !== undefined && category?.winding !== '') parts.push(`намотка ${category.winding}`);
  return parts.length ? parts.join(' · ') : 'Материал и намотка не указаны';
}

// Поля, которые форма заполняет сама, пока их не поправили руками: кратность и сниженный тираж «от».
export const AUTO_FIELDS = ['multiple', 'reducedFrom'];

// ───── Размер этикетки ─────
// В таблице размер одного вида: «80х120» (кириллическая «х», без пробелов, меньшая сторона первой) или «D110».
// В окне — две стороны или диаметр; «х» ставит сайт. Скрипт приводит размер к тому же виду ещё раз.
const SIDE = /^\d+(?:[,.]\d+)?$/;
const sideText = value => String(value ?? '').trim().replace('.', ',');
const sideNumber = value => Number(sideText(value).replace(',', '.'));

// «80 х 120», «120x80», «D110» → { round, a, b } для полей окна. Не разобрать — всё в первом поле.
export function parseSize(size) {
  const compact = String(size ?? '').replace(/\s+/g, '').replace(/[xX×*Х]/g, 'х');
  const round = compact.match(/^[dDдД][=-]?(\d+(?:[,.]\d+)?)$/);
  if (round) return { round: true, a: sideText(round[1]), b: '' };
  const sides = compact.match(/^(\d+(?:[,.]\d+)?)х(\d+(?:[,.]\d+)?)$/);
  if (sides) return { round: false, a: sideText(sides[1]), b: sideText(sides[2]) };
  return { round: false, a: String(size ?? ''), b: '' };
}

// Поля окна → размер для таблицы. Не хватает стороны или не число — ''.
export function composeSize({ round, a, b }) {
  const first = sideText(a);
  if (!SIDE.test(first.replace(',', '.'))) return '';
  if (round) return `D${first}`;
  const second = sideText(b);
  if (!SIDE.test(second.replace(',', '.'))) return '';
  return sideNumber(first) <= sideNumber(second) ? `${first}х${second}` : `${second}х${first}`;
}

// Поля размера в окне → скрытое поле size; у круглой — одно поле «Диаметр».
function syncSize() {
  const round = $('#category-size-round').checked;
  $('#category-size-b').hidden = round;
  $('#category-size-x').hidden = round;
  $('#category-size-a').setAttribute('aria-label', round ? 'Диаметр, мм' : 'Первая сторона, мм');
  $('#category-size-a').placeholder = round ? '110' : '80';
  $('#category-form').elements.size.value = composeSize({ round, a: $('#category-size-a').value, b: $('#category-size-b').value });
}

function fillSize(size) {
  const parts = parseSize(size);
  $('#category-size-round').checked = parts.round;
  $('#category-size-a').value = parts.a;
  $('#category-size-b').value = parts.b;
  syncSize();
}

// Значение по формуле для поля формы, текстом: «8000». Не посчитать — пусто.
export function formulaValue(form, key) {
  const preview = categoryPreview(form);
  const value = key === 'multiple' ? preview.multipleByFormula : preview.reducedFromByFormula;
  return value === null ? '' : String(value);
}

// Поля для отправки: кратность и «от», равные формуле, уходят пустыми — в таблице остаётся формула.
export function categorySaveFields(form) {
  const fields = { ...form };
  AUTO_FIELDS.forEach(key => {
    const own = formNumber(fields[key]);
    const byFormula = formNumber(formulaValue(form, key));
    if (own !== null && byFormula !== null && Math.abs(own - byFormula) < 1e-9) fields[key] = '';
  });
  return fields;
}

// Значения формы для правки. Кратность и «от» показываются всегда, и посчитанные формулой тоже.
export function categoryFormValues(category) {
  const value = item => (item === null || item === undefined ? '' : String(item).replace('.', ','));
  return {
    customer: category.customer ?? '',
    material: category.material ?? '',
    winding: value(category.winding),
    size: category.size,
    color: category.color,
    price: value(category.price),
    emergency: value(category.emergency),
    minimum: value(category.minimum),
    roll: value(category.roll),
    lanes: value(category.lanes),
    multiple: value(category.multiple),
    reducedFrom: value(category.reducedFrom)
  };
}

const view = { list: [], nextId: 1, loaded: false, loading: null, error: '', customers: null };

// Подпись заказчика категории: «Глобал Фуд»; нет такого — «заказчик 3»; не указан — «Заказчик не указан».
export function customerLabel(customers, id) {
  if (!id) return 'Заказчик не указан';
  return customers?.find(item => item.id === id)?.name || `заказчик ${id}`;
}
const customerName = id => customerLabel(view.customers, id);

// Список «Заказчик»: у новой категории при одном заказчике он выбран сразу. Заказчик категории, которого нет
// на листе «Заказчики», остаётся пунктом с пометкой. Старый скрипт заказчиков не отдаёт — поля нет.
function fillCustomerSelect(form, category) {
  const select = form.elements.customer;
  const shown = Array.isArray(view.customers);
  $('#category-customer-field').hidden = !shown;
  select.disabled = !shown;
  if (!shown) return;
  const current = category?.customer ?? '';
  const options = [new Option('Выберите заказчика', ''), ...view.customers.map(item => new Option(item.name, item.id))];
  if (current && !view.customers.some(item => item.id === current)) options.push(new Option(`${current} — нет на листе «Заказчики»`, current));
  select.replaceChildren(...options);
  select.value = current || (view.customers.length === 1 ? view.customers[0].id : '');
}
let editing = null;
let readOnly = false; // окно открыто только посмотреть: нет права «Добавлять и менять категории»
let refreshCatalog = null;

function node(tag, className, text) {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (text !== undefined && text !== null && text !== '') element.textContent = text;
  return element;
}

const integer = new Intl.NumberFormat('ru-RU');
const count = value => (value === null || value === undefined || value === '' ? '—' : integer.format(Number(value)));
const price = value => (value === null || value === undefined || value === '' ? '—' : money.format(Number(value)));

export async function loadCategories({ force = false } = {}) {
  if (!can('categories') || location.hash !== '#categories') return;
  if (view.loading) return view.loading;
  if (view.loaded && !force) {
    renderCategories();
    return;
  }
  view.error = '';
  view.loading = (async () => {
    await Promise.resolve();
    try {
      const payload = await categoryRowsRequest();
      view.list = Array.isArray(payload.categories) ? payload.categories : [];
      view.nextId = Number(payload.nextId) || 1;
      // Варианты цветности и материала с листа «Пиклисты». Старый скрипт их не отдаёт.
      view.picklists = payload.picklists && typeof payload.picklists === 'object' ? payload.picklists : {};
      // Заказчики — для списка «Заказчик». Старый скрипт их не отдаёт: тогда поля нет.
      view.customers = Array.isArray(payload.customers) ? payload.customers : null;
      view.loaded = true;
    } catch (error) {
      console.warn('Категории не загружены:', error);
      view.error = adminErrorText(error, 'Категории не загрузились');
    } finally {
      view.loading = null;
      renderCategories();
    }
  })();
  renderCategories();
  return view.loading;
}

export function renderCategories() {
  $('#add-category').hidden = !can('categoryEdit');
  const body = $('#category-rows');
  if (!body) return;
  $('#categories-view').ariaBusy = String(Boolean(view.loading));
  $('#categories-error').hidden = !view.error;
  $('#categories-error').textContent = view.error;
  // Первая загрузка — серые строки в той же таблице, как заготовки у артикулов и заявок.
  const waiting = Boolean(view.loading) && !view.loaded;
  $('#categories-table').hidden = !view.loaded && !waiting;
  if (waiting) body.replaceChildren(...skeletonRows());
  if (!view.loaded) return;
  body.replaceChildren(...view.list.map(categoryRow));
}

function skeletonRows(count = 6) {
  return Array.from({ length: count }, () => {
    const row = node('tr', 'category-skeleton');
    row.setAttribute('aria-hidden', 'true');
    for (let column = 0; column < 10; column += 1) {
      const td = node('td');
      if (column < 9) td.append(skeletonLine(column === 1 ? '' : 'short'));
      row.append(td);
    }
    return row;
  });
}

function cellWith(label, ...content) {
  const td = node('td');
  td.dataset.label = label;
  td.append(...content);
  return td;
}

function categoryRow(category) {
  const row = node('tr');
  const id = node('th', 'category-id', category.id);
  id.scope = 'row';
  const name = node('div', 'category-name');
  name.append(node('strong', '', category.size), node('span', '', category.color));
  // Старый скрипт материал и намотку не отдаёт — тогда их не показываем.
  if ('material' in category) {
    const production = node('span', 'category-production', productionText(category));
    if (!category.material || category.winding === null || category.winding === undefined) production.dataset.state = 'missing';
    name.append(production);
  }
  if (view.customers) name.append(node('span', 'category-customer', customerName(category.customer)));
  const reduced = category.reducedFrom === null
    ? node('span', 'category-muted', 'нет')
    : node('span', '', `${count(category.reducedFrom)}–${count(category.reducedTo)} шт. · ${price(category.reducedPrice)}`);
  const multiple = node('span', '', count(category.multiple));
  if (category.multipleFormula) multiple.title = 'Считается в таблице: в роле × ручьёв';

  const actions = node('div', 'category-actions');
  // Без права менять — то же окно, только посмотреть.
  const editable = can('categoryEdit');
  const editButton = node('button', 'text-button', editable ? 'Изменить' : 'Открыть');
  editButton.type = 'button';
  editButton.setAttribute('aria-label', `${editable ? 'Изменить' : 'Открыть'} категорию ${category.id}`);
  editButton.addEventListener('click', () => openCategoryForm(category));
  const remove = node('button', 'article-delete');
  remove.type = 'button';
  remove.title = 'Удалить категорию';
  remove.setAttribute('aria-label', `Удалить категорию ${category.id}`);
  remove.innerHTML = TRASH_ICON;
  remove.addEventListener('click', () => deleteCategoryWithConfirm(category, remove));
  actions.append(editButton);
  if (can('categoryDelete')) actions.append(remove);

  row.append(
    id,
    cellWith('Этикетка', name),
    cellWith('Стоимость', node('span', 'category-price', price(category.price))),
    cellWith('Срочно', node('span', '', price(category.urgent))),
    cellWith('Экстренно', node('span', '', price(category.emergency))),
    cellWith('Мин. тираж', node('span', '', count(category.minimum))),
    cellWith('Кратность', multiple),
    cellWith('Сниженный тираж', reduced),
    cellWith('Артикулов', node('span', '', String(category.articles))),
    cellWith('', actions)
  );
  return row;
}

// ───── Форма ─────

function formFields() {
  return Object.fromEntries(new FormData($('#category-form')).entries());
}

// Подсказка под кратностью и «от»: считается само или своё значение и что дала бы формула.
export function autoFieldHint(form, key) {
  const rule = key === 'multiple' ? 'в роле × ручьёв' : 'как «в роле»';
  const byFormula = formNumber(formulaValue(form, key));
  const own = formNumber(form[key]);
  if (own === null || byFormula === null || Math.abs(own - byFormula) < 1e-9) return `Считается: ${rule}. Можно поменять`;
  return `Своё значение. По формуле — ${count(byFormula)}. Очистите поле, чтобы вернуть`;
}

// Пока поле не правили руками, оно повторяет формулу: меняются «в роле» и «ручьёв» — меняется и оно.
function fillAutoFields(event) {
  const form = $('#category-form');
  const name = event?.target?.name;
  if (AUTO_FIELDS.includes(name)) {
    // Ввели своё — поле больше не следует формуле; стёрли — снова следует.
    form.elements[name].dataset.auto = form.elements[name].value.trim() ? '' : '1';
    if (event.type === 'input') return;
  }
  const fields = formFields();
  AUTO_FIELDS.forEach(key => {
    const element = form.elements[key];
    const value = formulaValue(fields, key);
    // Формулу не посчитать (нет «в роле» или «ручьёв») — число из таблицы не стираем.
    if (element.dataset.auto && value) element.value = value;
  });
}

function renderPreview(event) {
  fillAutoFields(event);
  const fields = formFields();
  const preview = categoryPreview(fields);
  $('#category-urgent').textContent = price(preview.urgent);
  $('#category-multiple-hint').textContent = autoFieldHint(fields, 'multiple');
  $('#category-from-hint').textContent = autoFieldHint(fields, 'reducedFrom');
  $('#category-reduced').textContent = preview.reducedFrom === null || preview.reducedTo === null
    ? '—'
    : `${count(preview.reducedFrom)}–${count(preview.reducedTo)} шт. · ${price(preview.reducedPrice)}`;
}

export function openCategoryForm(category = null) {
  editing = category;
  readOnly = Boolean(category) && !can('categoryEdit');
  const form = $('#category-form');
  setFormReadOnly(form, false, {});
  form.reset();
  $('#category-form-title').textContent = category ? `Категория ${category.id}` : `Новая категория ${view.nextId}`;
  $('#category-form-error').hidden = true;
  const fillSelect = (select, key, placeholder) => {
    const options = picklistOptions(view.picklists?.[key], category?.[key] ?? '', categoryValues(view.list, key), placeholder);
    select.replaceChildren(...options.map(item => new Option(item.label, item.value)));
  };
  fillSelect(form.elements.color, 'color', 'Выберите цветность');
  fillSelect(form.elements.material, 'material', 'Выберите материал');
  fillCustomerSelect(form, category);
  const winding = $('#category-winding');
  const current = category?.winding === null || category?.winding === undefined ? '' : String(category.winding);
  const windings = WINDINGS.map(String);
  // Намотка из таблицы вне списка остаётся видна, чтобы её не потерять молча.
  if (current && !windings.includes(current)) windings.push(current);
  winding.replaceChildren(new Option('Выберите намотку', ''), ...windings.map(number => new Option(number, number)));
  const production = view.list.some(item => 'material' in item);
  [form.elements.material, winding].forEach(element => {
    element.closest('label').hidden = !production;
    element.disabled = !production;
  });
  const values = category ? categoryFormValues(category) : {};
  Object.entries(values).forEach(([key, value]) => { form.elements[key].value = value; });
  fillSize(category?.size ?? '');
  // В таблице формула (или категория новая) — поле считается само.
  AUTO_FIELDS.forEach(key => { form.elements[key].dataset.auto = !category || category[`${key}Formula`] ? '1' : ''; });
  renderPreview();
  setBusy(false);
  setFormReadOnly(form, readOnly, { submit: $('#category-submit'), cancel: $('#category-cancel') });
  $('#category-dialog').showModal();
  $(readOnly ? '#category-cancel' : '#category-size-a').focus();
}

function setBusy(busy) {
  $('#category-submit').disabled = busy;
  $('#category-submit').ariaBusy = String(busy);
  $('#category-submit-label').textContent = busy ? 'Сохраняем…' : 'Сохранить';
}

async function submitCategoryForm(event) {
  event.preventDefault();
  if (readOnly) return;
  const fields = formFields();
  if (!fields.size) {
    $('#category-form-error').textContent = $('#category-size-round').checked
      ? 'Укажите диаметр этикетки в миллиметрах, например 110'
      : 'Укажите обе стороны этикетки в миллиметрах, например 80 и 120';
    $('#category-form-error').hidden = false;
    $('#category-size-a').focus();
    return;
  }
  if (editing) {
    const changes = priceChanges(editing, fields);
    if (changes.length) {
      const confirmed = await confirmAction({
        title: `Поменять цены категории ${editing.id}?`,
        message: `${changes.join('. ')}. Новые цены сразу увидят все клиенты. Отправленные заявки не изменятся.`,
        confirmLabel: 'Поменять цены'
      });
      if (!confirmed) return;
    }
  }
  const error = $('#category-form-error');
  error.hidden = true;
  setBusy(true);
  try {
    const payload = { category: categorySaveFields(fields) };
    if (editing) Object.assign(payload, { row: editing.row, id: editing.id });
    const reply = await saveCategoryRequest(payload);
    $('#category-dialog').close();
    toast(editing ? `Категория ${reply.id} сохранена.` : `Категория ${reply.id} добавлена в таблицу, строка ${reply.row}.`);
    await loadCategories({ force: true });
    refreshCatalog?.();
  } catch (failure) {
    error.textContent = adminErrorText(failure, 'Категория не сохранена');
    error.hidden = false;
  } finally {
    setBusy(false);
  }
}

async function deleteCategoryWithConfirm(category, button) {
  if (category.articles > 0) {
    toast(`В категории ${category.id} ${category.articles} арт. Сначала перенесите их в другую категорию на вкладке «Артикулы».`, { persist: true });
    return;
  }
  const confirmed = await confirmAction({
    title: `Удалить категорию ${category.id}?`,
    message: `Строка ${category.row} исчезнет с листа «Категории», строки ниже сдвинутся вверх. Отменить нельзя.`,
    confirmLabel: 'Удалить'
  });
  if (!confirmed) return;
  button.disabled = true;
  try {
    await deleteCategoryRequest({ row: category.row, id: category.id });
    toast(`Категория ${category.id} удалена.`);
    await loadCategories({ force: true });
    refreshCatalog?.();
  } catch (failure) {
    button.disabled = false;
    toast(adminErrorText(failure, 'Категория не удалена'), { persist: true });
  }
}

export function initCategories({ onCatalogChange } = {}) {
  refreshCatalog = onCatalogChange;
  $('#add-category').addEventListener('click', () => openCategoryForm());
  $('#category-form').addEventListener('submit', submitCategoryForm);
  // Размер: каждая правка сторон сразу собирается в скрытое поле; галочка «Круглая» оставляет одно поле.
  ['#category-size-a', '#category-size-b'].forEach(selector => $(selector).addEventListener('input', syncSize));
  $('#category-size-round').addEventListener('change', () => {
    syncSize();
    $('#category-size-a').focus();
  });
  $('#category-form').addEventListener('input', renderPreview);
  // Стёрли кратность или «от» и ушли из поля — возвращается значение по формуле.
  $('#category-form').addEventListener('change', event => { if (AUTO_FIELDS.includes(event.target.name)) renderPreview(event); });
  $('#category-cancel').addEventListener('click', () => $('#category-dialog').close());
  $('#close-category-dialog').addEventListener('click', () => $('#category-dialog').close());
  $('#category-dialog').addEventListener('cancel', event => {
    if ($('#category-submit').disabled) event.preventDefault();
  });
}

export function forgetCategories() {
  view.list = [];
  view.loaded = false;
  view.error = '';
  if ($('#category-dialog')?.open) $('#category-dialog').close();
}
