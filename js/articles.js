// Вкладка «Артикулы» у администратора: каждый артикул обеих компаний с его макетом на Яндекс Диске.
// Только просмотр. Ссылка открывает файл в Диске у того, кто вошёл в этот аккаунт Яндекса.
// Превью скачивает Apps Script с токеном и отдаёт картинкой: файлы на Диске не публикуются.
import { state } from './state.js';
import { $, plural } from './format.js';
import { TRASH_ICON, adminErrorText, can, postAction, setFormReadOnly } from './admin.js';
import { confirmAction } from './confirm.js';
import { toast } from './toast.js';
import { layoutVersion } from './tech-table.js';
import { downloadLayoutFile, forgetLayoutVisuals, showLayoutVisual } from './layout-visual.js';
import { layoutsLink } from './layouts-link.js';

// Превью за один запрос к Apps Script и сколько таких запросов идёт одновременно.
export const PREVIEW_BATCH = 12;
export const PREVIEW_PARALLEL = 2;

const ALL = 'all';

// Ключ поиска: нижний регистр, «ё» → «е».
const searchKey = value => String(value ?? '').toLowerCase().replace(/ё/g, 'е').trim();

// Что не так с макетом артикула. Пустая строка — макет есть.
export function problemText(article) {
  const candidates = Array.isArray(article?.candidates) ? article.candidates : [];
  switch (article?.problem) {
    // Макет — только файл из колонки «Макет»: по номеру в имени файл не ищется.
    case 'missing':
      return 'Макет не прикреплён. Загрузите файл';
    case 'notFound':
      return `В колонке «Макет» указан «${candidates[0] ?? ''}», но такого файла на Диске нет`;
    default:
      return '';
  }
}

export const hasLayout = article => Boolean(article?.path) && !article?.problem;

// Артикулы под фильтры: компания, только без макета, поиск по артикулу, названию и имени файла.
// Заказчик компании артикула: companies — [{ id, customer }].
const customerOf = (companies, companyId) => (companies ?? []).find(company => company.id === companyId)?.customer ?? '';

export function filterArticles(list, { customer = ALL, company = ALL, missing = false, query = '' } = {}, companies = []) {
  const words = searchKey(query).split(/\s+/).filter(Boolean);
  return (Array.isArray(list) ? list : []).filter(article => {
    if (customer !== ALL && customerOf(companies, article.companyId) !== customer) return false;
    if (company !== ALL && article.companyId !== company) return false;
    if (missing && hasLayout(article)) return false;
    if (!words.length) return true;
    const haystack = searchKey(`${article.sku} ${article.name} ${article.layout}`);
    return words.every(word => haystack.includes(word));
  });
}

// Числа в списках: артикулов у каждой компании и у каждого заказчика, без макета — в выбранных заказчике и компании.
export function articleCounts(list, { customer = ALL, company = ALL } = {}, companies = []) {
  const items = Array.isArray(list) ? list : [];
  const byCompany = { [ALL]: items.length };
  const byCustomer = { [ALL]: items.length };
  items.forEach(article => {
    byCompany[article.companyId] = (byCompany[article.companyId] ?? 0) + 1;
    const owner = customerOf(companies, article.companyId);
    if (owner) byCustomer[owner] = (byCustomer[owner] ?? 0) + 1;
  });
  const scope = filterArticles(items, { customer, company }, companies);
  return { byCompany, byCustomer, missing: scope.filter(article => !hasLayout(article)).length };
}

// Пункты списка «Заказчик» — просто названия, без чисел: заказчики, у которых есть артикулы (и выбранный сейчас).
// Фильтра по компании нет (пользователь, 14.12.2026): только по заказчику. → [{ value, label }].
export function customerFilterOptions({ customers = [], counts, filter }) {
  const options = [{ value: ALL, label: 'Все заказчики' }];
  (customers ?? []).forEach(item => {
    if ((counts.byCustomer[item.id] ?? 0) || item.id === filter.customer) options.push({ value: item.id, label: item.name });
  });
  return options;
}

export const articleLayoutsRequest = () => postAction('articleLayouts', {}, 60000);
export const saveArticleRequest = fields => postAction('saveArticle', fields, 30000);

export const deleteArticleRequest = fields => postAction('deleteArticle', fields, 30000);

// Поля формы артикула → тело запроса saveArticle. original — артикул, который правят (null — новый).
export function articleSavePayload(form, original = null) {
  const article = {};
  // «Макет» в форме не вводится: его пишет загрузка в разделе «Макеты».
  ['category', 'sku', 'size', 'color', 'name', 'machine', 'print'].forEach(key => {
    article[key] = String(form[key] ?? '').trim();
  });
  const payload = { company: original?.companyId ?? String(form.company ?? ''), article };
  if (original) {
    payload.row = original.row;
    payload.originalSku = original.sku;
  }
  return payload;
}

// Пункты списка «Печать»: краски машины в порядке листа «Машины», только те, что есть в пиклисте «Печать»
// (prints; null — пиклиста нет, берутся все краски машины). Текущая печать артикула, которой у машины нет
// или нет в пиклисте, остаётся в списке с пометкой — чтобы её не потерять молча. Машина не выбрана — только пустой пункт.
export function printOptions(machines, machineName, current = '', prints = null) {
  const machine = (Array.isArray(machines) ? machines : []).find(item => item.name === machineName);
  const known = Array.isArray(prints) ? prints : null;
  const paints = (machine ? machine.paints : []).filter(paint => !known || known.includes(paint));
  const options = [{ value: '', label: machine ? 'Выберите печать' : 'Сначала выберите машину' }];
  paints.forEach(paint => options.push({ value: paint, label: paint }));
  if (current && !paints.includes(current)) {
    const why = known && !known.includes(current) ? 'нет в списке «Пиклисты»' : machine ? `${machine.name} не печатает` : '';
    options.push({ value: current, label: why ? `${current} — ${why}` : current });
  }
  return options;
}

// Машина и печать на карточке: «Gallus · CMYK». Пусто — подсказка, что их нужно указать.
export function machineText(article) {
  const parts = [article?.machine, article?.print].map(value => String(value ?? '').trim()).filter(Boolean);
  return parts.length ? parts.join(' · ') : 'Машина и печать не указаны';
}

// Размер категории в окне артикула — как в таблице, без пробелов: «80 × 120» → «80х120».
export const sheetSize = size => String(size ?? '').replace(/(\d)\s*[xхXХ*×]\s*(?=\d)/g, '$1х');

export const layoutPreviewsRequest = (paths, size) => postAction('layoutPreviews', size ? { paths, size } : { paths }, 60000);

// ───── Загрузка списка ─────

const view = {
  list: [],
  companies: [],
  customers: [],
  loaded: false,
  loading: null,
  error: '',
  filter: { customer: ALL, company: ALL, missing: false, query: '' }
};

// Загружает список, если вкладка открыта у администратора. force — заново, даже если уже загружен.
export async function loadArticles({ force = false } = {}) {
  if (!can('articles') || location.hash !== '#articles') return;
  if (view.loading) return view.loading;
  if (view.loaded && !force) {
    renderArticles();
    return;
  }
  view.error = '';
  // Флаг загрузки ставится до отрисовки — иначе первый кадр вкладки пустой, без индикатора.
  view.loading = (async () => {
    await Promise.resolve();
    try {
      const payload = await articleLayoutsRequest();
      view.list = Array.isArray(payload.articles) ? payload.articles : [];
      view.companies = Array.isArray(payload.companies) ? payload.companies : [];
      // Заказчики для фильтра; старый ответ без них — номера заказчиков из компаний вместо названий.
      view.customers = Array.isArray(payload.customers)
        ? payload.customers
        : [...new Set(view.companies.map(item => item.customer).filter(Boolean))].map(id => ({ id, name: `Заказчик ${id}` }));
      view.files = Number(payload.files) || 0;
      view.fileNames = Array.isArray(payload.fileNames) ? payload.fileNames : [];
      // Старый скрипт машин не отдаёт: тогда полей «Машина» и «Печать» в форме нет.
      view.machines = Array.isArray(payload.machines) ? payload.machines : [];
      // Категории — из ответа «Артикулов»: каталог с ценами отдаёт их не каждой роли.
      view.categories = Array.isArray(payload.categories) ? payload.categories : (state.data.categories ?? []);
      // Пиклист «Печать» с листа «Пиклисты». Нет — печать выбирается из красок машины.
      view.prints = Array.isArray(payload.picklists?.print) ? payload.picklists.print : null;
      view.loaded = true;
      view.loadedAt = new Date().toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' });
      // Превью могли поменяться на Диске — после обновления списка запрашиваем их заново.
      if (force) previews.clear();
    } catch (error) {
      console.warn('Артикулы не загружены:', error);
      view.error = adminErrorText(error, 'Артикулы не загрузились');
    } finally {
      view.loading = null;
      renderArticles();
    }
  })();
  renderArticles();
  return view.loading;
}

// ───── Отрисовка ─────

function node(tag, className, text) {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (text !== undefined && text !== null && text !== '') element.textContent = text;
  return element;
}

function companyName(id) {
  return view.companies.find(company => company.id === id)?.name ?? id;
}

function renderToolbar(counts) {
  const select = $('#articles-customer');
  select.replaceChildren(...customerFilterOptions({ customers: view.customers, counts, filter: view.filter }).map(item => new Option(item.label, item.value)));
  select.value = view.filter.customer;
  const missing = $('#articles-missing');
  missing.setAttribute('aria-pressed', String(view.filter.missing));
  $('#articles-missing-count').textContent = counts.missing;
}

function syncText() {
  // Пока список грузится, вместо надписи — заготовки карточек.
  if (!view.loaded) return '';
  return `Файлов в папке макетов: ${view.files}. Обновлено в ${view.loadedAt}`;
}

export function renderArticles() {
  $('#add-article').hidden = !can('articleEdit');
  const root = $('#article-cards');
  if (!root) return;
  $('#articles-sync').textContent = syncText();
  $('#articles-view').ariaBusy = String(Boolean(view.loading));
  $('#articles-toolbar').hidden = !view.loaded;

  const error = $('#articles-error');
  error.hidden = !view.error;
  error.textContent = view.error;

  if (!view.loaded) {
    root.replaceChildren(...(view.loading ? skeletonCards() : []));
    $('#articles-none').hidden = true;
    return;
  }
  const counts = articleCounts(view.list, view.filter, view.companies);
  renderToolbar(counts);
  const shown = filterArticles(view.list, view.filter, view.companies);
  $('#articles-none').hidden = shown.length > 0;
  $('#articles-none').textContent = view.filter.missing && !view.filter.query
    ? 'У всех артикулов есть макет.'
    : 'Ничего не нашлось. Проверьте артикул или название.';
  $('#articles-shown').textContent = shown.length === view.list.length
    ? ''
    : ` · Показано ${shown.length} ${plural(shown.length, 'артикул', 'артикула', 'артикулов')} из ${view.list.length}`;
  root.replaceChildren(...shown.map(articleCard));
  observePreviews(root);
}

// Пока список грузится — серые карточки той же сетки: видно, что идёт загрузка и что здесь будет.
function skeletonCards(count = 8) {
  return Array.from({ length: count }, () => {
    const card = node('li', 'article-card article-skeleton');
    card.setAttribute('aria-hidden', 'true');
    const preview = node('div', 'article-preview');
    const body = node('div', 'article-body');
    body.append(node('span', 'skeleton-line skeleton-line--short'), node('span', 'skeleton-line'), node('span', 'skeleton-line skeleton-line--mid'));
    card.append(preview, body);
    return card;
  });
}

function articleCard(article) {
  const card = node('li', 'article-card');
  const ok = hasLayout(article);
  card.dataset.state = ok ? 'ok' : 'problem';

  const preview = node(ok ? 'button' : 'div', 'article-preview');
  if (ok) {
    preview.type = 'button';
    preview.setAttribute('aria-label', `Открыть артикул ${article.sku}`);
    preview.dataset.path = article.path;
    preview.addEventListener('click', () => openArticleForm(article));
    paintPreview(preview);
  } else {
    preview.append(node('span', 'article-preview-note', 'Нет макета'));
  }
  card.append(preview);
  // Версия макета — тегом в верхнем левом углу карточки: по ней печатник берёт форму.
  // Старый скрипт её не отдаёт — считаем по имени файла.
  if (ok) {
    const version = node('span', 'article-version', `Версия ${article.version ?? layoutVersion(article.layout)}`);
    card.append(version);
  }

  const body = node('div', 'article-body');
  const head = node('p', 'article-head');
  head.append(node('strong', '', article.sku), node('span', '', [companyName(article.companyId), article.size].filter(Boolean).join(' · ')));
  body.append(head, node('h2', 'article-name', article.name || 'Без названия'));
  if (view.machines?.length) {
    const machine = node('p', 'article-machine', machineText(article));
    if (!article.machine || !article.print) machine.dataset.state = 'missing';
    body.append(machine);
  }
  if (ok) {
    // Имя файла — скачивание по временной ссылке Яндекса, как на странице «Макеты». Без разрешения — просто текст.
    if (can('layoutDownload')) {
      const link = node('button', 'article-file', article.layout);
      link.type = 'button';
      link.title = `Скачать ${article.layout}`;
      link.addEventListener('click', () => downloadLayoutFile(link, article.path, article.layout));
      body.append(link);
    } else {
      body.append(node('span', 'article-file-name', article.layout));
    }
  } else {
    body.append(node('p', 'article-problem', problemText(article)));
  }

  const actions = node('div', 'article-actions');
  // Без права менять — то же окно, только посмотреть.
  const editable = can('articleEdit');
  const editButton = node('button', 'text-button', editable ? 'Изменить' : 'Открыть');
  editButton.type = 'button';
  editButton.setAttribute('aria-label', `${editable ? 'Изменить' : 'Открыть'} артикул ${article.sku}`);
  editButton.addEventListener('click', () => openArticleForm(article));
  const remove = node('button', 'article-delete');
  remove.type = 'button';
  remove.title = 'Удалить артикул';
  remove.setAttribute('aria-label', `Удалить артикул ${article.sku}`);
  remove.innerHTML = TRASH_ICON;
  remove.addEventListener('click', () => deleteArticleWithConfirm(article, remove));
  // Макет загружают в окне «Изменить»: отдельной кнопки на карточке нет.
  const links = node('div', 'article-action-links');
  links.append(editButton);
  actions.append(links);
  if (can('articleDelete')) actions.append(remove);
  body.append(actions);
  card.append(body);
  return card;
}

// ───── Превью ─────
// path → 'data:image/…' (готово) | '' (превью нет). Пока нет ключа — превью не загружено.
const previews = new Map();
const queued = new Set();
let running = 0;
let observer = null;

function paintPreview(box) {
  const path = box.dataset.path;
  if (!previews.has(path)) {
    box.dataset.preview = 'loading';
    if (!box.querySelector('.article-preview-spinner')) {
      box.replaceChildren(node('span', 'article-preview-spinner'));
    }
    return;
  }
  const src = previews.get(path);
  if (!src) {
    box.dataset.preview = 'none';
    box.replaceChildren(node('span', 'article-preview-note', 'Превью нет'));
    return;
  }
  box.dataset.preview = 'ready';
  const img = node('img');
  img.src = src;
  img.alt = '';
  img.decoding = 'async';
  box.replaceChildren(img);
}

function repaint(paths) {
  document.querySelectorAll('#article-cards .article-preview[data-path]').forEach(box => {
    if (paths.has(box.dataset.path)) paintPreview(box);
  });
}

function observePreviews(root) {
  observer?.disconnect();
  if (!('IntersectionObserver' in window)) {
    root.querySelectorAll('.article-preview[data-path]').forEach(box => want(box.dataset.path));
    return;
  }
  observer = new IntersectionObserver(entries => {
    entries.forEach(entry => {
      if (!entry.isIntersecting) return;
      observer.unobserve(entry.target);
      want(entry.target.dataset.path);
    });
  }, { rootMargin: '400px 0px' });
  root.querySelectorAll('.article-preview[data-path]').forEach(box => {
    if (!previews.has(box.dataset.path)) observer.observe(box);
  });
}

function want(path) {
  if (!path || previews.has(path)) return;
  queued.add(path);
  pump();
}

// Не больше PREVIEW_PARALLEL запросов сразу, в каждом до PREVIEW_BATCH превью.
function pump() {
  while (running < PREVIEW_PARALLEL && queued.size) {
    const batch = [...queued].slice(0, PREVIEW_BATCH);
    batch.forEach(path => queued.delete(path));
    running += 1;
    layoutPreviewsRequest(batch)
      .then(payload => {
        batch.forEach(path => previews.set(path, String(payload.previews?.[path] ?? '')));
      })
      .catch(error => {
        // Сеть или Диск: превью не будет до обновления вкладки, карточка и ссылка остаются.
        console.warn('Превью макетов не загружены:', error);
        batch.forEach(path => previews.set(path, ''));
      })
      .finally(() => {
        running -= 1;
        repaint(new Set(batch));
        pump();
      });
  }
}

// ───── Добавление, изменение и удаление артикула ─────
// Форма пишет строку прямо в лист компании. После записи список и каталог загружаются заново:
// так номера строк и макеты на экране всегда совпадают с таблицей.
let editing = null; // артикул, который правят; null — новый
let readOnly = false; // окно открыто только посмотреть: нет права «Добавлять и менять артикулы»

// Макет в окне артикула: имя актуального файла и кнопка в раздел «Макеты». Новый артикул — только подсказка:
// макет добавляют после сохранения. Без права видеть макеты кнопки нет; без права загружать — «Открыть».
function fillLayoutField(article) {
  const name = $('#article-layout-name');
  const edit = $('#article-layout-edit');
  const hint = $('#article-layout-hint');
  if (!article) {
    name.textContent = 'Макет добавляют в разделе «Макеты» после сохранения артикула.';
    edit.hidden = true;
    hint.hidden = true;
    return;
  }
  const upload = can('layoutUpload');
  name.textContent = article.layout || 'Макета нет';
  edit.textContent = article.layout ? (upload ? 'Изменить' : 'Открыть') : 'Добавить';
  // Настоящая ссылка с target="_blank": новая вкладка открывается и там, где блокируют window.open.
  edit.href = layoutsLink(article.companyId, article.sku, { add: !article.layout });
  edit.hidden = !can('layouts') || (!article.layout && !upload);
  hint.hidden = edit.hidden;
}

// Размер и цветность артикула — из выбранной категории; поля только для чтения. Категории нет в каталоге —
// остаётся то, что записано у артикула.
function fillFromCategory(fallback = {}) {
  const form = $('#article-form');
  const category = (view.categories ?? []).find(item => item.id === form.elements.category.value);
  form.elements.size.value = category ? sheetSize(category.size) : fallback.size ?? '';
  form.elements.color.value = category ? category.color : fallback.color ?? '';
}

// Категории, которые можно выбрать у артикула компании companyId: у каждого заказчика свои категории.
// У компании или категории заказчик не указан (старый скрипт) — без отбора.
export function categoriesForCompany(categories, companies, companyId) {
  const customer = (companies ?? []).find(company => company.id === companyId)?.customer;
  return (categories ?? []).filter(category => !customer || !category.customer || category.customer === customer);
}

// Компания формы: у нового артикула — выбранная радиокнопка, у сохранённого — его компания.
const formCompany = () => editing?.companyId ?? $('#article-form').querySelector('[name=company]:checked')?.value ?? '';

function fillCategorySelect(selected) {
  const select = $('#article-category');
  const options = [new Option('Выберите категорию', '')];
  categoriesForCompany(view.categories, view.companies, formCompany()).forEach(category => {
    options.push(new Option(`${category.id} · ${category.size} · ${category.color}`, category.id));
  });
  // Категория из таблицы, которой нет в каталоге, остаётся видна, чтобы её не потерять молча.
  if (selected && !options.some(option => option.value === selected)) {
    const known = (view.categories ?? []).some(category => category.id === selected);
    options.push(new Option(`${selected} · ${known ? 'категория другого заказчика' : 'нет на листе «Категории»'}`, selected));
  }
  select.replaceChildren(...options);
  select.value = selected ?? '';
}

// Список машин; машина из таблицы, которой нет на листе «Машины», остаётся видна с пометкой.
function fillMachineSelect(selected) {
  const machines = view.machines ?? [];
  const options = [new Option('Выберите машину', '')];
  machines.forEach(machine => options.push(new Option(machine.name, machine.name)));
  if (selected && !machines.some(machine => machine.name === selected)) options.push(new Option(`${selected} — нет на листе «Машины»`, selected));
  $('#article-machine').replaceChildren(...options);
  $('#article-machine').value = selected ?? '';
}

function fillPrintSelect(selected) {
  const select = $('#article-print');
  const options = printOptions(view.machines, $('#article-machine').value, selected, view.prints);
  select.replaceChildren(...options.map(item => new Option(item.label, item.value)));
  select.value = options.some(item => item.value === selected) ? selected : '';
}

// Поля машины и печати есть, только если скрипт отдал список машин.
function machineFieldsShown() {
  const shown = Boolean(view.machines?.length);
  $('#article-machine-field').hidden = !shown;
  $('#article-print-field').hidden = !shown;
  $('#article-machine').required = shown;
  $('#article-print').required = shown;
  $('#article-machine').disabled = !shown;
  $('#article-print').disabled = !shown;
  return shown;
}

export function openArticleForm(article = null) {
  editing = article;
  readOnly = Boolean(article) && !can('articleEdit');
  const form = $('#article-form');
  setFormReadOnly(form, false, {});
  form.reset();
  $('#article-form-title').textContent = article ? `Артикул ${article.sku}` : 'Новый артикул';
  $('#article-form-error').hidden = true;
  // Компанию выбирают только у нового артикула. У сохранённого она показана текстом: сменить её нельзя.
  $('#article-company-required').hidden = Boolean(article);
  const companies = $('#article-company');
  if (article) {
    companies.replaceChildren(node('span', 'article-company-name', companyName(article.companyId)));
  } else {
    // По умолчанию — первая компания выбранного в фильтре заказчика («Все заказчики» — первая из всех).
    const defaultCompany = (view.companies.find(company => view.filter.customer === ALL || company.customer === view.filter.customer) ?? view.companies[0])?.id;
    companies.replaceChildren(...view.companies.map(company => {
      const label = node('label', 'article-company-option');
      const input = node('input');
      input.type = 'radio';
      input.name = 'company';
      input.value = company.id;
      input.required = true;
      input.checked = company.id === defaultCompany;
      label.append(input, node('span', '', company.name));
      return label;
    }));
    if (!companies.querySelector('input:checked')) companies.querySelector('input').checked = true;
  }
  fillCategorySelect(article?.category ?? '');
  if (machineFieldsShown()) {
    fillMachineSelect(article?.machine ?? '');
    fillPrintSelect(article?.print ?? '');
  }
  form.elements.sku.value = article?.sku ?? '';
  form.elements.name.value = article?.name ?? '';
  fillFromCategory({ size: article?.size ?? '', color: article?.color ?? '' });
  fillLayoutField(article);
  // Слева — крупный макет артикула; макета нет (или новый артикул) — окно в одну колонку.
  showLayoutVisual($('#article-visual'), hasLayout(article ?? {}) ? { path: article.path, file: article.layout, small: previews.get(article.path) } : {});
  setFormBusy(false);
  setFormReadOnly(form, readOnly, {
    submit: $('#article-submit'),
    cancel: $('#article-cancel'),
    hide: []
  });
  $('#article-dialog').showModal();
  if (readOnly) $('#article-cancel').focus();
  else form.elements[article ? 'name' : 'sku'].focus();
}

function setFormBusy(busy) {
  const submit = $('#article-submit');
  submit.disabled = busy;
  submit.ariaBusy = String(busy);
  $('#article-submit-label').textContent = busy ? 'Сохраняем…' : 'Сохранить';
}

function formValues() {
  const form = $('#article-form');
  const values = Object.fromEntries(new FormData(form).entries());
  values.company = form.querySelector('[name=company]:checked')?.value ?? '';
  return values;
}

// Чего не хватает в форме до отправки. Пусто — можно сохранять; остальное проверит скрипт.
export function articleFormProblem(values, { machinesShown = false } = {}) {
  if (!String(values.sku ?? '').trim()) return 'Укажите артикул';
  if (!String(values.name ?? '').trim()) return 'Укажите наименование';
  if (!String(values.category ?? '').trim()) return 'Укажите категорию: от неё зависят цена, размер и цветность';
  if (machinesShown && !String(values.machine ?? '').trim()) return 'Укажите машину: без неё техтаблица по артикулу не соберётся';
  if (machinesShown && !String(values.print ?? '').trim()) return 'Укажите печать';
  return '';
}

async function submitArticleForm(event) {
  event.preventDefault();
  if (readOnly) return;
  const values = formValues();
  const error = $('#article-form-error');
  const problem = articleFormProblem(values, { machinesShown: Boolean(view.machines?.length) });
  if (problem) {
    error.textContent = problem;
    error.hidden = false;
    return;
  }
  const payload = articleSavePayload(values, editing);
  error.hidden = true;
  setFormBusy(true);
  try {
    const reply = await saveArticleRequest(payload);
    const saved = editing ? `Артикул ${reply.sku} сохранён` : `Артикул ${reply.sku} добавлен в таблицу, строка ${reply.row}`;
    $('#article-dialog').close();
    // Макет уже лежал на Диске — скрипт сам прикрепил его к новому артикулу.
    if (reply.layout?.file) toast(`${saved}. Макет ${reply.layout.file} найден на Яндекс Диске и прикреплён.`);
    else if (reply.layoutWarning) toast(`${saved}. ${reply.layoutWarning}`, { persist: true });
    else toast(saved);
    await refreshAfterChange();
  } catch (failure) {
    error.textContent = adminErrorText(failure, 'Артикул не сохранён');
    error.hidden = false;
  } finally {
    setFormBusy(false);
  }
}

async function deleteArticleWithConfirm(article, button) {
  const confirmed = await confirmAction({
    title: `Удалить артикул ${article.sku}?`,
    message: `Строка ${article.row} исчезнет с листа «Артикулы», строки ниже сдвинутся вверх. Отменить нельзя. Макет на Яндекс Диске останется.`,
    confirmLabel: 'Удалить'
  });
  if (!confirmed) return;
  button.disabled = true;
  try {
    await deleteArticleRequest({ company: article.companyId, row: article.row, sku: article.sku });
    toast(`Артикул ${article.sku} удалён`);
    await refreshAfterChange();
  } catch (failure) {
    button.disabled = false;
    toast(adminErrorText(failure, 'Артикул не удалён'), { persist: true });
  }
}

// После изменения: заново список артикулов и каталог калькулятора.
async function refreshAfterChange() {
  await loadArticles({ force: true });
  refreshCatalog?.();
}

let refreshCatalog = null;

function initArticleForm(onCatalogChange) {
  refreshCatalog = onCatalogChange;
  $('#add-article').addEventListener('click', () => openArticleForm());
  $('#article-form').addEventListener('submit', submitArticleForm);
  $('#article-cancel').addEventListener('click', () => $('#article-dialog').close());
  $('#close-article-dialog').addEventListener('click', () => $('#article-dialog').close());
  // Сменили категорию — размер и цветность сразу из неё.
  $('#article-category').addEventListener('change', () => fillFromCategory());
  // Сменили компанию нового артикула — в списке категории её заказчика; подходящая категория остаётся выбранной.
  $('#article-company').addEventListener('change', event => {
    if (event.target.name !== 'company') return;
    const current = $('#article-category').value;
    fillCategorySelect(categoriesForCompany(view.categories, view.companies, formCompany()).some(item => item.id === current) ? current : '');
    fillFromCategory();
  });
  // Сменили машину — список печати заново: только её краски; выбранная печать остаётся, если машина её печатает.
  $('#article-machine').addEventListener('change', () => fillPrintSelect($('#article-print').value));
  // Пока идёт сохранение, Esc окно не закрывает.
  $('#article-dialog').addEventListener('cancel', event => {
    if ($('#article-submit').disabled) event.preventDefault();
  });
}

// ───── События ─────

export function initArticles({ onCatalogChange } = {}) {
  initArticleForm(onCatalogChange);
  $('#articles-customer').addEventListener('change', event => {
    view.filter.customer = event.target.value;
    renderArticles();
  });
  $('#articles-missing').addEventListener('click', () => {
    view.filter.missing = !view.filter.missing;
    renderArticles();
  });
  $('#articles-search').addEventListener('input', event => {
    view.filter.query = event.target.value;
    renderArticles();
  });
}

// Роль сменилась на клиента — список забывается: увидеть его снова можно только с админским паролем.
export function forgetArticles() {
  view.list = [];
  view.loaded = false;
  view.error = '';
  previews.clear();
  forgetLayoutVisuals();
  queued.clear();
  if ($('#article-dialog')?.open) $('#article-dialog').close();
}
