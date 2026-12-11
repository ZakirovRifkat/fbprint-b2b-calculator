// Раздел «Макеты» у администратора: лист «Макеты» — версии макетов с картинкой и спуском на Яндекс Диске.
// Макет — компания и артикул (или название, если артикула нет). На карточке — последняя версия: её можно скачать,
// удалить (в корзину Диска) и заменить новой в окне «Изменить». Сам Диск сайт не показывает: скачивание — по
// временной ссылке Яндекса, загрузка — по адресу, который выдаёт скрипт.
import { $ } from './format.js';
import { TRASH_ICON, adminErrorText, can, postAction } from './admin.js';
import { layoutPreviewsRequest } from './articles.js';
import { composeSize, parseSize } from './categories.js';
import { confirmAction } from './confirm.js';
import { downloadLayoutFile, showLayoutVisual } from './layout-visual.js';
export { layoutDownloadRequest } from './layout-visual.js';
import { toast } from './toast.js';
import { parseLayoutsLink } from './layouts-link.js';

export const layoutsRequest = () => postAction('layouts', {}, 60000);
export const layoutUploadStartRequest = fields => postAction('layoutUploadStart', fields, 60000);
export const layoutUploadFinishRequest = fields => postAction('layoutUploadFinish', fields, 60000);
export const deleteLayoutVersionRequest = fields => postAction('deleteLayoutVersion', fields, 60000);

// Какие файлы принимает окно. Размер не ограничен: файлы идут прямо на Диск, мимо скрипта.
// Файлы версии: картинка JPEG (её берут в заявки), PDF и спуск (решение от 10.12.2026).
export const LAYOUT_PICTURE_EXTS = ['jpg', 'jpeg'];
export const LAYOUT_SOURCE_EXTS = ['ai', 'eps', 'psd', 'cdr', 'svg', 'tif', 'tiff', 'indd', 'pdf', 'zip', 'rar', '7z'];
const PART_IDS = { layout: 'file', pdf: 'pdf', source: 'source' };
const fileExt = name => (String(name || '').match(/\.([A-Za-z0-9]+)$/) || ['', ''])[1].toLowerCase();

// Ошибка выбранного файла или ''. kind: 'layout' — картинка для печати, 'source' — спуск.
export function layoutChoiceProblem(kind, file) {
  if (!file) return '';
  if (!file.size) return 'Файл пустой';
  if (kind === 'layout' && !LAYOUT_PICTURE_EXTS.includes(fileExt(file.name))) return 'Макет должен быть картинкой JPEG';
  if (kind === 'pdf' && fileExt(file.name) !== 'pdf') return 'PDF должен быть файлом .pdf';
  if (kind === 'source' && !LAYOUT_SOURCE_EXTS.includes(fileExt(file.name))) return `Спуск — файл ${LAYOUT_SOURCE_EXTS.join(', ')}`;
  return '';
}

// Ключ макета для запросов: компания и артикул, у макета без артикула — название.
export const layoutRef = layout => ({ company: layout.company, sku: layout.sku });

const view = { list: [], companies: [], articles: [], loaded: false, loading: null, error: '', filter: { company: '', query: '' }, pendingAdd: null };

// Ссылка из окна артикула (#layouts?company=ГФ&sku=19685): фильтр по артикулу, адрес — обычный #layouts.
// add=1 — у артикула нет макета: после загрузки списка открывается «Добавить макет» с ним.
export function takeLayoutsLink() {
  const link = parseLayoutsLink(location.hash);
  if (!link) return false;
  view.filter = { company: link.company, query: link.sku };
  view.pendingAdd = link.add ? { company: link.company, sku: link.sku } : null;
  history.replaceState(null, '', '#layouts');
  // Ссылку открыли в той же вкладке (браузер не дал новую): окно артикула не должно висеть поверх «Макетов».
  const articleDialog = document.querySelector('#article-dialog');
  if (articleDialog?.open) articleDialog.close();
  return true;
}
const previews = new Map(); // path → 'data:image/…' | ''
const PREVIEW_BATCH = 6;

const searchKey = value => String(value ?? '').toLocaleLowerCase('ru-RU').replace(/ё/g, 'е').trim();

// Подпись макета: «ГФ 10165» или «ГФ · Бирка халат».
export const layoutTitle = layout => `${layout.company} ${layout.sku}`;

// На карточке — только последняя версия: с самым большим номером (решение от 09.12.2026).
export function latestVersion(layout) {
  return [...(layout.versions ?? [])].sort((a, b) => b.version - a.version)[0] ?? null;
}

// Фильтр: компания и текст (артикул, название, имя файла).
export function filterLayouts(list, filter) {
  const query = searchKey(filter.query);
  return list.filter(layout => {
    if (filter.company && layout.company !== filter.company) return false;
    if (!query) return true;
    return searchKey(`${layout.company} ${layout.sku} ${layout.name} ${layout.versions.map(v => v.file).join(' ')}`).includes(query);
  });
}

function node(tag, className, text) {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (text !== undefined && text !== null && text !== '') element.textContent = text;
  return element;
}

export async function loadLayouts({ force = false } = {}) {
  if (!can('layouts') || location.hash !== '#layouts') return;
  if (view.loading) return view.loading;
  if (view.loaded && !force) {
    renderLayouts();
    return;
  }
  view.error = '';
  view.loading = (async () => {
    await Promise.resolve();
    try {
      const payload = await layoutsRequest();
      view.list = Array.isArray(payload.layouts) ? payload.layouts : [];
      view.companies = Array.isArray(payload.companies) ? payload.companies : [];
      // Артикулы с размером — из ответа «Макетов», а не из каталога: роль без расчёта каталога не получает.
      view.articles = Array.isArray(payload.articles) ? payload.articles : [];
      view.loaded = true;
    } catch (error) {
      console.warn('Макеты не загружены:', error);
      view.error = error?.code === 'UNKNOWN_ACTION'
        ? 'Сервер пока не знает макетов: нужно обновить развёртывание Apps Script'
        : adminErrorText(error, 'Макеты не загрузились');
    } finally {
      view.loading = null;
      renderLayouts();
    }
  })();
  renderLayouts();
  return view.loading;
}

export function renderLayouts() {
  const list = $('#layout-list');
  if (!list) return;
  $('#add-layout').hidden = !can('layoutUpload');
  $('#layouts-view').ariaBusy = String(Boolean(view.loading));
  $('#layouts-error').hidden = !view.error;
  $('#layouts-error').textContent = view.error;
  $('#layouts-toolbar').hidden = !view.loaded;
  if (!view.loaded) {
    list.replaceChildren();
    $('#layouts-shown').textContent = view.loading ? 'Загружаем макеты…' : '';
    return;
  }
  renderCompanyFilter();
  $('#layouts-search').value = view.filter.query;
  const shown = filterLayouts(view.list, view.filter);
  $('#layouts-shown').textContent = `Макетов: ${shown.length} из ${view.list.length}`;
  list.replaceChildren(...(shown.length ? shown.map(layoutCard) : [node('li', 'company-empty', 'Ничего не найдено.')]));
  loadPreviews(shown);
  const add = view.pendingAdd;
  view.pendingAdd = null;
  if (add && can('layoutUpload') && !$('#layout-dialog').open) openNewLayoutForm(add);
}

function renderCompanyFilter() {
  const select = $('#layouts-company');
  const used = new Set(view.list.map(layout => layout.company));
  const options = [new Option('Все компании', ''), ...view.companies.filter(company => used.has(company.id)).map(company => new Option(`${company.id} · ${company.name}`, company.id))];
  select.replaceChildren(...options);
  // Компании из ссылки нет среди макетов — фильтр по ней сбрасывается, иначе список пуст при «Все компании».
  if (view.filter.company && !used.has(view.filter.company)) view.filter.company = '';
  select.value = view.filter.company;
}

const companyName = id => view.companies.find(company => company.id === id)?.name ?? id;

// Карточка — как у артикула: превью с тегом версии, артикул, компания и размер, наименование, файл макета ссылкой,
// внизу «Изменить» и корзина. Клик по превью открывает окно «Изменить» с крупным макетом.
function layoutCard(layout) {
  const card = node('li', 'article-card layout-card');
  const latest = latestVersion(layout);
  const ok = Boolean(latest?.path);
  card.dataset.state = ok ? 'ok' : 'problem';
  const preview = node('button', 'article-preview');
  preview.type = 'button';
  preview.setAttribute('aria-label', `Открыть макет ${layoutTitle(layout)}`);
  preview.addEventListener('click', () => openLayoutForm(layout));
  if (ok) {
    preview.dataset.path = latest.path;
    paintPreview(preview);
  } else {
    preview.append(node('span', 'article-preview-note', latest?.missing ? 'Файла нет на Диске' : 'Нет макета'));
  }
  card.append(preview);
  if (latest) card.append(node('span', 'article-version', `Версия ${latest.version}`));

  const body = node('div', 'article-body');
  const head = node('p', 'article-head');
  head.append(node('strong', '', layout.sku), node('span', '', [companyName(layout.company), layout.size].filter(Boolean).join(' · ')));
  body.append(head, node('h2', 'article-name', layout.name || 'Без названия'));
  if (layout.sku && !layout.inArticles) body.append(node('p', 'layout-note', 'Артикула нет на листе «Артикулы»'));
  if (latest) body.append(fileLink(latest.file, latest.path, latest.missing));
  else body.append(node('p', 'article-problem', 'Нет версий'));
  if (latest?.date) body.append(node('small', 'article-row', `Загружен ${latest.date}`));

  const actions = node('div', 'article-actions');
  // Без права что-то менять окно только показывает макет и файлы.
  const editable = can('layoutUpload');
  const edit = node('button', 'text-button', editable ? 'Изменить' : 'Открыть');
  edit.type = 'button';
  edit.setAttribute('aria-label', `${editable ? 'Изменить' : 'Открыть'} макет ${layoutTitle(layout)}`);
  edit.addEventListener('click', () => openLayoutForm(layout));
  const links = node('div', 'article-action-links');
  links.append(edit);
  actions.append(links);
  if (latest && can('layoutDelete')) {
    const remove = node('button', 'article-delete');
    remove.type = 'button';
    remove.title = `Удалить версию ${latest.version}`;
    remove.setAttribute('aria-label', `Удалить версию ${latest.version} макета ${layoutTitle(layout)}`);
    remove.innerHTML = TRASH_ICON;
    remove.addEventListener('click', () => deleteLatest(layout, latest, remove));
    actions.append(remove);
  }
  body.append(actions);
  card.append(body);
  return card;
}

// Имя файла ссылкой: по клику скрипт даёт временную ссылку Яндекса, браузер скачивает файл. Файла нет — просто текст.
function fileLink(file, path, missing) {
  if (!path || missing) {
    const text = node('p', 'article-problem', `${file} — файла нет на Диске`);
    return text;
  }
  if (!can('layoutDownload')) return node('span', 'article-file-name', file);
  const link = node('button', 'article-file', file);
  link.type = 'button';
  link.title = `Скачать ${file}`;
  link.addEventListener('click', () => downloadLayoutFile(link, path, file));
  return link;
}

// Что уйдёт в корзину, с согласованием: «Файл макета уйдёт…» / «Файл макета, PDF и спуск уйдут…».
export function trashText({ pdf, source } = {}) {
  const parts = ['Файл макета', pdf && 'PDF', source && 'спуск'].filter(Boolean);
  const list = parts.length > 1 ? `${parts.slice(0, -1).join(', ')} и ${parts[parts.length - 1]}` : parts[0];
  return parts.length > 1
    ? `${list} уйдут в корзину Яндекс Диска, оттуда их можно восстановить.`
    : `${list} уйдёт в корзину Яндекс Диска, оттуда его можно восстановить.`;
}

// Удаление последней версии: макет и спуск — в корзину Диска, строка — с листа. Версию у артикула скрипт не даст.
async function deleteLatest(layout, latest, button) {
  // На листе только актуальная версия, прежние лежат в «Архиве» на Диске: сайт их не видит. Что вернулось —
  // знает скрипт (ответ current), поэтому до удаления — «вернётся, если есть», после — что вернулось на самом деле.
  const after = latest.version > 1
    ? `Предыдущая версия вернётся из «Архива» и встанет у артикула ${layoutTitle(layout)}. Если её там нет, у артикула не останется макета.`
    : `Это первая версия: у артикула не останется макета.`;
  const ok = await confirmAction({
    title: `Удалить версию ${latest.version} макета ${layoutTitle(layout)}?`,
    message: `${trashText(latest)} ${after}`,
    confirmLabel: 'Удалить'
  });
  if (!ok) return;
  button.disabled = true;
  try {
    const reply = await deleteLayoutVersionRequest({ ...layoutRef(layout), version: latest.version });
    toast(`Версия ${latest.version} макета ${layoutTitle(layout)} удалена. ${reply?.current ? `У артикула снова ${reply.current}.` : 'У артикула больше нет макета.'}`);
    await loadLayouts({ force: true });
  } catch (error) {
    toast(adminErrorText(error, 'Версия не удалена'), { persist: true });
    button.disabled = false;
  }
}

// Превью текущих версий: пачками, без повторов.
function paintPreview(box) {
  const data = previews.get(box.dataset.path);
  if (data === undefined) return;
  if (!data) {
    box.replaceChildren(node('span', 'article-preview-note', 'Превью нет'));
    return;
  }
  const img = document.createElement('img');
  img.src = data;
  img.alt = '';
  img.loading = 'lazy';
  box.replaceChildren(img);
}

async function loadPreviews(shown) {
  const wanted = [...new Set(shown.map(latestVersion).map(version => version?.path).filter(path => path && !previews.has(path)))];
  for (let index = 0; index < wanted.length; index += PREVIEW_BATCH) {
    const batch = wanted.slice(index, index + PREVIEW_BATCH);
    batch.forEach(path => previews.set(path, undefined));
    try {
      const payload = await layoutPreviewsRequest(batch);
      batch.forEach(path => previews.set(path, String(payload.previews?.[path] ?? '')));
    } catch (error) {
      console.warn('Превью макетов не загружены:', error);
      batch.forEach(path => previews.set(path, ''));
    }
    document.querySelectorAll('#layout-list .article-preview[data-path]').forEach(box => {
      if (batch.includes(box.dataset.path)) paintPreview(box);
    });
  }
}

// ───── Окно «Изменить макет» ─────
const form = { layout: null, files: { layout: null, pdf: null, source: null } };

function chooseFile(kind, file) {
  const problem = layoutChoiceProblem(kind, file);
  const error = $('#layout-form-error');
  if (problem) {
    error.textContent = problem;
    error.hidden = false;
    return;
  }
  if (file) error.hidden = true;
  form.files[kind] = file;
  $(`#layout-${PART_IDS[kind]}`).value = '';
  syncFileFields();
}

function syncFileFields() {
  const latest = latestVersion(form.layout);
  const next = (latest?.version ?? 0) + 1;
  const upload = can('layoutUpload');
  Object.entries(PART_IDS).forEach(([kind, id]) => {
    const file = form.files[kind];
    $(`#layout-${id}-drop`).hidden = Boolean(file) || !upload;
    $(`#layout-${id}-hint`).hidden = !upload;
    $(`#layout-${id}-chosen`).hidden = !file;
    $(`#layout-${id}-chosen-name`).textContent = file?.name ?? '';
  });
  $('#layout-file-drop .layout-drop-text').firstChild.textContent = latest ? 'Заменить: перетащите файл сюда или ' : 'Перетащите файл сюда или ';
  $('#layout-source-drop .layout-drop-text').firstChild.textContent = 'Добавить: перетащите файл сюда или ';
  $('#layout-pdf-drop .layout-drop-text').firstChild.textContent = 'Добавить: перетащите файл сюда или ';
  // Звёздочки: у нового макета обязательны картинка и PDF; у новой версии (выбран JPEG) — PDF.
  $('#layout-file-required').hidden = !form.layout.isNew;
  $('#layout-pdf-required').hidden = !(form.layout.isNew || form.files.layout);
  $('#layout-pdf-hint').textContent = form.files.layout || !latest
    ? 'Файл .pdf той же версии, обязателен.'
    : `PDF версии ${latest.version}.${latest.pdf ? ' У неё уже есть PDF — новый можно добавить только к новой версии.' : ''}`;
  $('#layout-file-hint').textContent = form.files.layout
    ? `Станет версией ${next}.${latest ? ' Прежние версии уйдут в папку «Архив» макета на Диске.' : ''}`
    : 'Картинка JPEG, имя файла любое. Её берут в заявки. Новый файл станет следующей версией.';
  $('#layout-source-hint').textContent = form.files.layout || !latest
    ? 'Illustrator, PDF или другой: ai, eps, psd, cdr, svg, tif, indd, pdf, zip.'
    : `Спуск версии ${latest.version}.${latest.source ? ' Файл того же типа у неё уже есть — его можно добавить только к новой версии.' : ''}`;
  // Только смотреть: вместо «Отмена» и «Сохранить» — одна кнопка «Закрыть».
  const editable = upload;
  $('#layout-submit').hidden = !editable;
  $('#layout-cancel').textContent = editable ? 'Отмена' : 'Закрыть';
}

function syncLayoutSize() {
  const round = $('#layout-size-round').checked;
  $('#layout-size-b').hidden = round;
  $('#layout-size-x').hidden = round;
  $('#layout-size-a').setAttribute('aria-label', round ? 'Диаметр, мм' : 'Первая сторона, мм');
}

// Артикулы компании из каталога (у админа — все компании): для подсказок в «Добавить макет».
export function companyArticles(articles, companyId) {
  return (articles ?? []).filter(item => item.companyId === companyId).sort((a, b) => String(a.sku).localeCompare(String(b.sku), 'ru', { numeric: true }));
}

// Ошибка нового макета в «Добавить макет» или ''. Номер версии сайт не спрашивает: его ставит скрипт.
export function newLayoutProblem({ company, sku, size, picture, pdf }) {
  if (!company) return 'Выберите компанию';
  if (!String(sku ?? '').trim()) return 'Выберите артикул';
  if (!size) return 'Укажите размер: обе стороны в миллиметрах или диаметр';
  if (!picture) return 'Выберите картинку макета JPEG';
  if (!pdf) return PDF_REQUIRED;
  return '';
}

// У каждой новой версии есть PDF, спуск — по желанию (решение от 11.12.2026).
export const PDF_REQUIRED = 'Добавьте PDF: у новой версии он обязателен';

// Артикулы компании, у которых ещё нет макета: «Добавить макет» — только для них (решение от 11.12.2026).
// Макет уже есть — новую версию загружают кнопкой «Изменить» на его карточке.
export function articlesWithoutLayout(articles, layouts, companyId) {
  const withLayout = new Set((layouts ?? []).filter(item => item.company === companyId && item.versions?.length).map(item => String(item.sku)));
  return companyArticles(articles, companyId).filter(item => !withLayout.has(String(item.sku)));
}

// Артикул — только из артикулов выбранной компании: своего номера вписать нельзя (решение от 10.12.2026).
function fillNewSkus(preset = '') {
  const company = $('#layout-new-company').value;
  const articles = articlesWithoutLayout(view.articles, view.list, company);
  const select = $('#layout-new-sku');
  select.replaceChildren(
    new Option(articles.length ? 'Выберите артикул' : 'У компании нет артикулов без макета', ''),
    ...articles.map(item => new Option(`${item.sku} — ${item.name}`.slice(0, 120), item.sku))
  );
  select.disabled = !articles.length;
  if (preset && articles.some(item => item.sku === preset)) select.value = preset;
  syncNewArticle();
}

// Выбран артикул из каталога — размер из его категории и флажок «Поставить у артикула».
function syncNewArticle() {
  const company = $('#layout-new-company').value;
  const sku = $('#layout-new-sku').value;
  const article = companyArticles(view.articles, company).find(item => item.sku === sku);
  if (article?.size) {
    const size = parseSize(article.size);
    $('#layout-size-round').checked = size.round;
    $('#layout-size-a').value = size.a;
    $('#layout-size-b').value = size.b;
    syncLayoutSize();
  }
  form.layout.sku = sku;
  form.layout.company = company;
  form.layout.known = Boolean(article);
  syncFileFields();
}

function openNewLayoutForm(preset = null) {
  // Компании, у которых есть артикулы: пустых в списке нет.
  const withArticles = new Set(view.articles.map(item => item.companyId));
  const companies = view.companies.filter(company => withArticles.has(company.id));
  form.layout = { company: preset?.company || companies[0]?.id || '', sku: '', name: '', size: '', versions: [], isNew: true, known: false };
  form.files = { layout: null, pdf: null, source: null };
  $('#layout-form').reset();
  $('#layout-form-title').textContent = 'Новый макет';
  $('#layout-form-current').textContent = 'Для артикулов без макета. Номер версии сайт поставит сам.';
  ['file', 'pdf', 'source'].forEach(id => $(`#layout-${id}-current`).replaceChildren());
  showLayoutVisual($('#layout-visual'), {});
  $('#layout-size-field').hidden = false;
  document.querySelectorAll('[data-layout-new]').forEach(field => { field.hidden = false; });
  $('#layout-new-company').replaceChildren(...companies.map(company => new Option(`${company.id} · ${company.name}`, company.id)));
  if (companies.some(company => company.id === form.layout.company)) $('#layout-new-company').value = form.layout.company;
  syncLayoutSize();
  fillNewSkus(preset?.sku ?? '');
  $('#layout-form-error').hidden = true;
  $('#layout-progress').hidden = true;
  $('#layout-dialog').showModal();
  $('#layout-new-company').focus();
}

function openLayoutForm(layout) {
  document.querySelectorAll('[data-layout-new]').forEach(field => { field.hidden = true; });
  form.layout = layout;
  form.files = { layout: null, pdf: null, source: null };
  const latest = latestVersion(layout);
  $('#layout-form').reset();
  $('#layout-form-title').textContent = `Макет ${layoutTitle(layout)}`;
  $('#layout-form-current').textContent = [companyName(layout.company), layout.size, latest && `версия ${latest.version}`, latest?.date && `загружен ${latest.date}`].filter(Boolean).join(' · ');
  $('#layout-file-current').replaceChildren(latest ? fileLink(latest.file, latest.path, latest.missing) : node('span', 'layout-form-empty', 'Макета ещё нет'));
  $('#layout-pdf-current').replaceChildren(latest?.pdf ? fileLink(latest.pdf, latest.pdfPath, !latest.pdfPath) : node('span', 'layout-form-empty', 'PDF нет'));
  $('#layout-source-current').replaceChildren(latest?.source ? fileLink(latest.source, latest.sourcePath, !latest.sourcePath) : node('span', 'layout-form-empty', 'Спуска нет'));
  showLayoutVisual($('#layout-visual'), latest && !latest.missing ? { path: latest.path, file: latest.file, small: previews.get(latest.path) } : {});
  // Размер у макета — из категории артикула: в окне его меняют только у нового макета.
  $('#layout-size-field').hidden = true;
  $('#layout-form-error').hidden = true;
  $('#layout-progress').hidden = true;
  syncFileFields();
  $('#layout-dialog').showModal();
}

function setLayoutBusy(busy) {
  const submit = $('#layout-submit');
  submit.disabled = busy;
  submit.ariaBusy = String(busy);
  submit.querySelector('[data-label]').textContent = busy ? 'Сохраняем…' : 'Сохранить';
  $('#layout-cancel').disabled = busy;
}

function progress(text) {
  $('#layout-progress').hidden = !text;
  $('#layout-progress').textContent = text;
}

// PUT файла по адресу Яндекса с процентами. Через XHR: у fetch нет хода загрузки.
function putFile(href, file, onProgress) {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('PUT', href);
    xhr.upload.addEventListener('progress', event => {
      if (event.lengthComputable) onProgress(Math.floor((event.loaded / event.total) * 100));
    });
    xhr.addEventListener('load', () => (xhr.status >= 200 && xhr.status < 300 ? resolve() : reject(new Error(`Яндекс Диск ответил ${xhr.status}`))));
    xhr.addEventListener('error', () => reject(new Error('нет связи с Яндекс Диском')));
    xhr.send(file);
  });
}

async function submitNewLayout() {
  const layout = form.layout;
  const error = $('#layout-form-error');
  const company = $('#layout-new-company').value;
  const sku = $('#layout-new-sku').value;
  const size = composeSize({ round: $('#layout-size-round').checked, a: $('#layout-size-a').value, b: $('#layout-size-b').value });
  const { layout: picture, pdf, source } = form.files;
  const problem = newLayoutProblem({ company, sku, size, picture, pdf });
  if (problem) {
    error.textContent = problem;
    error.hidden = false;
    return;
  }
  setLayoutBusy(true);
  try {
    progress('Готовим загрузку…');
    const ref = { company, sku };
    const start = await layoutUploadStartRequest({ ...ref, size, layoutFile: picture.name, pdfFile: pdf?.name ?? '', sourceFile: source?.name ?? '' });
    for (const upload of start.uploads) {
      const label = { layout: 'Макет', pdf: 'PDF', source: 'Спуск' }[upload.kind];
      await putFile(upload.href, form.files[upload.kind], percent => progress(`${label}: ${percent}%`)).catch(reason => {
        const text = `${label} не загрузился на Яндекс Диск: ${reason.message}. Попробуйте ещё раз`;
        throw Object.assign(new Error(text), { code: 'LAYOUT_UPLOAD_FAILED', reason: text });
      });
    }
    progress('Записываем версию…');
    await layoutUploadFinishRequest({
      ...ref, size: start.size, version: start.version, file: start.file, pdf: start.pdf, source: start.source
    });
    $('#layout-dialog').close();
    toast(`Макет ${company} ${sku}: версия ${start.version} сохранена.`);
    await loadLayouts({ force: true });
  } catch (reason) {
    error.textContent = adminErrorText(reason, 'Макет не сохранён');
    error.hidden = false;
  } finally {
    progress('');
    setLayoutBusy(false);
  }
}

async function submitLayoutForm(event) {
  event.preventDefault();
  if (form.layout.isNew) {
    $('#layout-form-error').hidden = true;
    await submitNewLayout();
    return;
  }
  const layout = form.layout;
  const error = $('#layout-form-error');
  error.hidden = true;
  const size = layout.size;
  const { layout: picture, pdf, source } = form.files;
  if (!picture && !pdf && !source) {
    $('#layout-dialog').close();
    return;
  }
  if (picture && !pdf) {
    error.textContent = PDF_REQUIRED;
    error.hidden = false;
    return;
  }
  setLayoutBusy(true);
  try {
    const ref = layoutRef(layout);
    let version = null;
    {
      progress('Готовим загрузку…');
      const start = await layoutUploadStartRequest({ ...ref, size, layoutFile: picture?.name ?? '', pdfFile: pdf?.name ?? '', sourceFile: source?.name ?? '' });
      for (const upload of start.uploads) {
        const file = form.files[upload.kind];
        const label = { layout: 'Макет', pdf: 'PDF', source: 'Спуск' }[upload.kind];
        await putFile(upload.href, file, percent => progress(`${label}: ${percent}%`)).catch(reason => {
          const text = `${label} не загрузился на Яндекс Диск: ${reason.message}. Попробуйте ещё раз`;
          throw Object.assign(new Error(text), { code: 'LAYOUT_UPLOAD_FAILED', reason: text });
        });
      }
      progress('Записываем версию…');
      await layoutUploadFinishRequest({
        ...ref, size: start.size, version: start.version, file: start.file, pdf: start.pdf, source: start.source
      });
      version = start.version;
    }
    $('#layout-dialog').close();
    toast(`Макет ${layoutTitle(layout)}: версия ${version} сохранена.`);
    await loadLayouts({ force: true });
  } catch (reason) {
    error.textContent = adminErrorText(reason, 'Макет не сохранён');
    error.hidden = false;
  } finally {
    progress('');
    setLayoutBusy(false);
  }
}

function initFileDrop(kind, id) {
  const drop = $(`#layout-${id}-drop`);
  $(`#layout-${id}`).addEventListener('change', event => chooseFile(kind, event.target.files?.[0] ?? null));
  drop.addEventListener('dragover', event => {
    event.preventDefault();
    drop.dataset.over = '';
  });
  drop.addEventListener('dragleave', () => delete drop.dataset.over);
  drop.addEventListener('drop', event => {
    event.preventDefault();
    delete drop.dataset.over;
    const file = event.dataTransfer?.files?.[0];
    if (file) chooseFile(kind, file);
  });
  $(`#layout-${id}-clear`).addEventListener('click', () => {
    form.files[kind] = null;
    syncFileFields();
    $(`#layout-${id}`).focus();
  });
}

export function initLayouts() {
  initFileDrop('layout', 'file');
  initFileDrop('pdf', 'pdf');
  initFileDrop('source', 'source');
  $('#layout-size-round').addEventListener('change', syncLayoutSize);
  $('#add-layout').addEventListener('click', openNewLayoutForm);
  $('#layout-new-company').addEventListener('change', fillNewSkus);
  $('#layout-new-sku').addEventListener('change', syncNewArticle);
  $('#layout-form').addEventListener('submit', submitLayoutForm);
  $('#layout-cancel').addEventListener('click', () => $('#layout-dialog').close());
  $('#close-layout-dialog').addEventListener('click', () => $('#layout-dialog').close());
  $('#layout-dialog').addEventListener('cancel', event => {
    if ($('#layout-submit').disabled) event.preventDefault();
  });
  $('#layouts-company').addEventListener('change', event => {
    view.filter.company = event.target.value;
    renderLayouts();
  });
  $('#layouts-search').addEventListener('input', event => {
    view.filter.query = event.target.value;
    renderLayouts();
  });
}

export function forgetLayouts() {
  view.list = [];
  view.loaded = false;
  view.error = '';
  previews.clear();
  renderLayouts();
}
