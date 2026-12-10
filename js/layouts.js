// Раздел «Макеты» у администратора: лист «Макеты» — версии макетов с картинкой и исходником на Яндекс Диске.
// Макет — компания и артикул (или название, если артикула нет). На карточке — последняя версия: её можно скачать,
// удалить (в корзину Диска) и заменить новой в окне «Изменить». Сам Диск сайт не показывает: скачивание — по
// временной ссылке Яндекса, загрузка — по адресу, который выдаёт скрипт.
import { $ } from './format.js';
import { TRASH_ICON, adminErrorText, can, postAction } from './admin.js';
import { layoutPreviewsRequest } from './articles.js';
import { composeSize, parseSize } from './categories.js';
import { confirmAction } from './confirm.js';
import { showLayoutVisual } from './layout-visual.js';
import { toast } from './toast.js';

export const layoutsRequest = () => postAction('layouts', {}, 60000);
export const layoutDownloadRequest = path => postAction('layoutDownload', { path }, 30000);
export const layoutUploadStartRequest = fields => postAction('layoutUploadStart', fields, 60000);
export const layoutUploadFinishRequest = fields => postAction('layoutUploadFinish', fields, 60000);
export const deleteLayoutVersionRequest = fields => postAction('deleteLayoutVersion', fields, 60000);
export const saveLayoutInfoRequest = fields => postAction('saveLayoutInfo', fields, 30000);

// Какие файлы принимает окно. Размер не ограничен: файлы идут прямо на Диск, мимо скрипта.
// Файлы версии: картинка JPEG (её берут в заявки), PDF и исходник (решение от 10.12.2026).
export const LAYOUT_PICTURE_EXTS = ['jpg', 'jpeg'];
export const LAYOUT_SOURCE_EXTS = ['ai', 'eps', 'psd', 'cdr', 'svg', 'tif', 'tiff', 'indd', 'zip', 'rar', '7z'];
const PART_IDS = { layout: 'file', pdf: 'pdf', source: 'source' };
const fileExt = name => (String(name || '').match(/\.([A-Za-z0-9]+)$/) || ['', ''])[1].toLowerCase();

// Ошибка выбранного файла или ''. kind: 'layout' — картинка для печати, 'source' — исходник.
export function layoutChoiceProblem(kind, file) {
  if (!file) return '';
  if (!file.size) return 'Файл пустой';
  if (kind === 'layout' && !LAYOUT_PICTURE_EXTS.includes(fileExt(file.name))) return 'Макет должен быть картинкой JPEG';
  if (kind === 'pdf' && fileExt(file.name) !== 'pdf') return 'PDF должен быть файлом .pdf';
  if (kind === 'source' && !LAYOUT_SOURCE_EXTS.includes(fileExt(file.name))) return `Исходник — файл ${LAYOUT_SOURCE_EXTS.join(', ')}`;
  return '';
}

// Ключ макета для запросов: компания и артикул, у макета без артикула — название.
export const layoutRef = layout => (layout.sku ? { company: layout.company, sku: layout.sku } : { company: layout.company, name: layout.name });

const view = { list: [], companies: [], loaded: false, loading: null, error: '', filter: { company: '', query: '' } };
const previews = new Map(); // path → 'data:image/…' | ''
const PREVIEW_BATCH = 6;

const searchKey = value => String(value ?? '').toLocaleLowerCase('ru-RU').replace(/ё/g, 'е').trim();

// Подпись макета: «ГФ 10165» или «ГФ · Бирка халат».
export const layoutTitle = layout => (layout.sku ? `${layout.company} ${layout.sku}` : `${layout.company} · ${layout.name}`);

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
  const shown = filterLayouts(view.list, view.filter);
  $('#layouts-shown').textContent = `Макетов: ${shown.length} из ${view.list.length}`;
  list.replaceChildren(...(shown.length ? shown.map(layoutCard) : [node('li', 'company-empty', 'Ничего не найдено.')]));
  loadPreviews(shown);
}

function renderCompanyFilter() {
  const select = $('#layouts-company');
  const used = new Set(view.list.map(layout => layout.company));
  const options = [new Option('Все компании', ''), ...view.companies.filter(company => used.has(company.id)).map(company => new Option(`${company.id} · ${company.name}`, company.id))];
  select.replaceChildren(...options);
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
  head.append(node('strong', '', layout.sku || layout.name), node('span', '', [companyName(layout.company), layout.size].filter(Boolean).join(' · ')));
  body.append(head, node('h2', 'article-name', layout.sku ? layout.name || 'Без названия' : 'Макет без артикула'));
  if (layout.sku && !layout.inArticles) body.append(node('p', 'layout-note', 'Артикула нет на листе «Артикулы»'));
  if (latest) body.append(fileLink(latest.file, latest.path, latest.missing));
  else body.append(node('p', 'article-problem', 'Нет версий'));
  if (latest?.date) body.append(node('small', 'article-row', `Загружен ${latest.date}`));

  const actions = node('div', 'article-actions');
  // Без права что-то менять окно только показывает макет и файлы.
  const editable = can('layoutUpload') || can('layoutInfo');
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
  link.addEventListener('click', () => download(link, path, file));
  return link;
}

// Удаление последней версии: макет и исходник — в корзину Диска, строка — с листа. Версию у артикула скрипт не даст.
async function deleteLatest(layout, latest, button) {
  const older = layout.versions.filter(version => version.version !== latest.version).length;
  const ok = await confirmAction({
    title: `Удалить версию ${latest.version} макета ${layoutTitle(layout)}?`,
    message: `Файл макета${latest.pdf ? ', PDF' : ''}${latest.source ? ' и исходник' : ''} уйдут в корзину Яндекс Диска, оттуда их можно восстановить. `
      + (older ? 'На странице станет видна предыдущая версия.' : 'Других версий нет: макет пропадёт со страницы.'),
    confirmLabel: 'Удалить'
  });
  if (!ok) return;
  button.disabled = true;
  try {
    await deleteLayoutVersionRequest({ ...layoutRef(layout), version: latest.version });
    toast(`Версия ${latest.version} макета ${layoutTitle(layout)} удалена.`);
    await loadLayouts({ force: true });
  } catch (error) {
    toast(adminErrorText(error, 'Версия не удалена'), { persist: true });
    button.disabled = false;
  }
}

async function download(button, path, file) {
  button.disabled = true;
  try {
    const reply = await layoutDownloadRequest(path);
    // Ссылка Яндекса временная: открываем сразу, браузер скачает файл.
    window.location.assign(reply.href);
  } catch (error) {
    toast(adminErrorText(error, `Файл ${file} не скачался`), { persist: true });
  } finally {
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
  $('#layout-pdf-hint').textContent = form.files.layout || !latest
    ? 'Файл .pdf той же версии.'
    : `PDF версии ${latest.version}.${latest.pdf ? ' У неё уже есть PDF — новый можно добавить только к новой версии.' : ''}`;
  $('#layout-file-hint').textContent = form.files.layout
    ? `Станет версией ${next}.${latest ? ' Прежние версии останутся на Яндекс Диске.' : ''}`
    : 'Картинка JPEG, имя файла любое. Её берут в заявки. Новый файл станет следующей версией.';
  $('#layout-source-hint').textContent = form.files.layout || !latest
    ? 'Illustrator или другой: ai, eps, psd, cdr, svg, tif, indd, zip.'
    : `Исходник версии ${latest.version}.${latest.source ? ' Файл того же типа у неё уже есть — его можно добавить только к новой версии.' : ''}`;
  $('#layout-attach-row').hidden = !(form.layout.sku && form.files.layout && can('layoutAttach'));
  // Только смотреть: вместо «Отмена» и «Сохранить» — одна кнопка «Закрыть».
  const editable = upload || (can('layoutInfo') && !form.layout.sku);
  $('#layout-submit').hidden = !editable;
  $('#layout-cancel').textContent = editable ? 'Отмена' : 'Закрыть';
}

function syncLayoutSize() {
  const round = $('#layout-size-round').checked;
  $('#layout-size-b').hidden = round;
  $('#layout-size-x').hidden = round;
  $('#layout-size-a').setAttribute('aria-label', round ? 'Диаметр, мм' : 'Первая сторона, мм');
}

function openLayoutForm(layout) {
  form.layout = layout;
  form.files = { layout: null, pdf: null, source: null };
  const latest = latestVersion(layout);
  $('#layout-form').reset();
  $('#layout-form-title').textContent = `Макет ${layoutTitle(layout)}`;
  $('#layout-form-current').textContent = [companyName(layout.company), layout.size, latest && `версия ${latest.version}`, latest?.date && `загружен ${latest.date}`].filter(Boolean).join(' · ');
  $('#layout-file-current').replaceChildren(latest ? fileLink(latest.file, latest.path, latest.missing) : node('span', 'layout-form-empty', 'Макета ещё нет'));
  $('#layout-pdf-current').replaceChildren(latest?.pdf ? fileLink(latest.pdf, latest.pdfPath, !latest.pdfPath) : node('span', 'layout-form-empty', 'PDF нет'));
  $('#layout-source-current').replaceChildren(latest?.source ? fileLink(latest.source, latest.sourcePath, !latest.sourcePath) : node('span', 'layout-form-empty', 'Исходника нет'));
  showLayoutVisual($('#layout-visual'), latest && !latest.missing ? { path: latest.path, file: latest.file, small: previews.get(latest.path) } : {});
  const free = !layout.sku && can('layoutInfo');
  document.querySelectorAll('[data-layout-info]').forEach(field => { field.hidden = !free; });
  if (free) {
    $('#layout-form').elements.name.value = layout.name;
    const size = parseSize(layout.size);
    $('#layout-size-round').checked = size.round;
    $('#layout-size-a').value = size.a;
    $('#layout-size-b').value = size.b;
    syncLayoutSize();
  }
  $('#layout-attach').checked = true;
  $('#layout-attach-text').textContent = `Поставить новую версию у артикула ${layoutTitle(layout)}`;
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

async function submitLayoutForm(event) {
  event.preventDefault();
  const layout = form.layout;
  const error = $('#layout-form-error');
  error.hidden = true;
  const fields = $('#layout-form').elements;
  const free = !layout.sku && can('layoutInfo');
  let name = layout.name;
  let size = layout.size;
  if (free) {
    name = fields.name.value.trim();
    size = composeSize({ round: $('#layout-size-round').checked, a: $('#layout-size-a').value, b: $('#layout-size-b').value });
    const problem = !name ? 'Укажите название макета' : !size ? 'Укажите размер: обе стороны в миллиметрах или диаметр' : '';
    if (problem) {
      error.textContent = problem;
      error.hidden = false;
      return;
    }
  }
  const infoChanged = free && (name !== layout.name || size !== layout.size);
  const { layout: picture, pdf, source } = form.files;
  if (!infoChanged && !picture && !pdf && !source) {
    $('#layout-dialog').close();
    return;
  }
  setLayoutBusy(true);
  try {
    let ref = layoutRef(layout);
    if (infoChanged) {
      progress('Сохраняем название и размер…');
      await saveLayoutInfoRequest({ company: layout.company, name: layout.name, newName: name, size });
      ref = { company: layout.company, name };
    }
    let version = null;
    if (picture || pdf || source) {
      progress('Готовим загрузку…');
      const start = await layoutUploadStartRequest({ ...ref, size, layoutFile: picture?.name ?? '', pdfFile: pdf?.name ?? '', sourceFile: source?.name ?? '' });
      for (const upload of start.uploads) {
        const file = form.files[upload.kind];
        const label = { layout: 'Макет', pdf: 'PDF', source: 'Исходник' }[upload.kind];
        await putFile(upload.href, file, percent => progress(`${label}: ${percent}%`)).catch(reason => {
          const text = `${label} не загрузился на Яндекс Диск: ${reason.message}. Попробуйте ещё раз`;
          throw Object.assign(new Error(text), { code: 'LAYOUT_UPLOAD_FAILED', reason: text });
        });
      }
      progress('Записываем версию…');
      await layoutUploadFinishRequest({
        ...ref, size: start.size, version: start.version, file: start.file, pdf: start.pdf, source: start.source,
        attach: layout.sku ? $('#layout-attach').checked : false
      });
      version = start.version;
    }
    $('#layout-dialog').close();
    toast(version ? `Макет ${layoutTitle({ ...layout, name })}: версия ${version} сохранена.` : `Макет ${layoutTitle({ ...layout, name })} сохранён.`);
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
