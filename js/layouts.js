// Раздел «Макеты» у администратора: лист «Макеты» — версии макетов с картинкой и исходником на Яндекс Диске.
// Макет — компания и артикул (или название, если артикула нет). Версии не удаляются; текущая версия артикула —
// та, что записана в его «Макете». Скачивание — по временной ссылке Яндекса, сам Диск сайт не показывает.
import { $ } from './format.js';
import { adminErrorText, isAdmin, postAction } from './admin.js';
import { layoutPreviewsRequest } from './articles.js';
import { toast } from './toast.js';

export const layoutsRequest = () => postAction('layouts', {}, 60000);
export const layoutDownloadRequest = path => postAction('layoutDownload', { path }, 30000);

const view = { list: [], companies: [], loaded: false, loading: null, error: '', filter: { company: '', query: '' } };
const previews = new Map(); // path → 'data:image/…' | ''
const PREVIEW_BATCH = 6;

const searchKey = value => String(value ?? '').toLocaleLowerCase('ru-RU').replace(/ё/g, 'е').trim();

// Подпись макета: «ГФ 10165» или «ГФ · Бирка халат».
export const layoutTitle = layout => (layout.sku ? `${layout.company} ${layout.sku}` : `${layout.company} · ${layout.name}`);

// Версия, которая сейчас стоит у артикула: по имени файла в «Макете». Нет — самая новая.
export function currentVersion(layout) {
  const key = searchKey(layout.current);
  return layout.versions.find(version => key && searchKey(version.file) === key) ?? layout.versions[0] ?? null;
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
  if (!isAdmin() || location.hash !== '#layouts') return;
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

function layoutCard(layout) {
  const card = node('li', 'article-card layout-card');
  const current = currentVersion(layout);
  const preview = node('div', 'article-preview');
  if (current?.path) {
    preview.dataset.path = current.path;
    paintPreview(preview);
  } else {
    preview.append(node('span', 'article-preview-note', current?.missing ? 'Файла нет на Диске' : 'Нет картинки'));
  }
  card.append(preview);
  if (current) card.append(node('span', 'article-version', `Версия ${current.version}`));

  const body = node('div', 'article-body');
  const head = node('p', 'article-head');
  head.append(node('strong', '', layoutTitle(layout)), node('span', '', layout.size));
  body.append(head);
  if (layout.name && layout.sku) body.append(node('p', 'article-name', layout.name));
  if (layout.sku && !layout.inArticles) body.append(node('p', 'layout-note', 'Артикула нет на листе «Артикулы»'));

  const versions = node('ul', 'layout-versions');
  versions.setAttribute('aria-label', `Версии макета ${layoutTitle(layout)}`);
  versions.append(...layout.versions.map(version => versionRow(layout, version)));
  body.append(versions);
  card.append(body);
  return card;
}

function versionRow(layout, version) {
  const row = node('li', 'layout-version');
  const isCurrent = layout.current && searchKey(layout.current) === searchKey(version.file);
  const label = node('span', 'layout-version-label', `Версия ${version.version}`);
  if (isCurrent) label.append(node('span', 'layout-current', 'у артикула'));
  // Только дата загрузки: кто загрузил, на сайте не показывается (решение от 09.12.2026).
  const meta = node('span', 'layout-version-meta', version.date);
  const actions = node('span', 'layout-version-actions');
  actions.append(downloadButton('Картинка', version.path, version.file, version.missing ? 'Файла нет на Диске' : ''));
  if (version.source) actions.append(downloadButton('Исходник', version.sourcePath, version.source, version.sourcePath ? '' : 'Файла нет на Диске'));
  row.append(label, meta, actions);
  return row;
}

function downloadButton(text, path, file, problem) {
  const button = node('button', 'text-button', text);
  button.type = 'button';
  button.title = problem || `Скачать ${file}`;
  button.setAttribute('aria-label', `${text}: скачать ${file}`);
  button.disabled = !path;
  button.addEventListener('click', () => download(button, path, file));
  return button;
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
  const wanted = [...new Set(shown.map(currentVersion).map(version => version?.path).filter(path => path && !previews.has(path)))];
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

export function initLayouts() {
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
