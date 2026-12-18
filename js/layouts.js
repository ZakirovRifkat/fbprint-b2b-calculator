// Раздел «Макеты» у администратора: лист «Макеты» — версии макетов с картинкой и спуском на Яндекс Диске.
// Макет артикула — компания и артикул. На карточке — последняя версия: её можно скачать, удалить (в корзину Диска),
// отвязать (станет макетом без артикула) и заменить новой в окне «Изменить». Макет без артикула (с 18.12.2026) —
// компания и имя на Диске, без версий: его назначают на артикул, переносят к другой компании или удаляют.
// Сам Диск сайт не показывает: скачивание — по временной ссылке Яндекса, загрузка — по адресу, который выдаёт скрипт.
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
export const assignLayoutRequest = fields => postAction('assignLayout', fields, 120000);
export const unassignLayoutRequest = fields => postAction('unassignLayout', fields, 120000);
export const moveLayoutDraftRequest = fields => postAction('moveLayoutDraft', fields, 120000);
export const deleteLayoutDraftRequest = fields => postAction('deleteLayoutDraft', fields, 60000);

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

// Ключ макета артикула для запросов: компания и артикул.
export const layoutRef = layout => ({ company: layout.company, sku: layout.sku });

// Имя на Диске: пробелы по краям убраны, подряд идущие — один. Как layoutName в скрипте.
export const cleanLayoutName = value => String(value ?? '').replace(/\s+/g, ' ').trim();

// Имя на Диске по умолчанию — имя файла JPEG без расширения: «final (1).jpg» → «final (1)».
export const defaultLayoutName = fileName => cleanLayoutName(String(fileName ?? '').replace(/\.[^.]*$/, '')).slice(0, 100);

// Ошибка имени на Диске или '' — те же правила, что у скрипта (layoutNameProblem): имя — это и папка, и файлы.
export function layoutNameProblem(value) {
  const name = cleanLayoutName(value);
  if (!name) return 'Укажите имя макета на Диске';
  if (name.length > 100) return 'Имя на Диске — не длиннее 100 знаков';
  if (/[\\/:*?"<>|]/.test(name)) return 'В имени на Диске нельзя использовать знаки / \\ : * ? " < > |';
  if (/^\.|\.$/.test(name)) return 'Имя на Диске не может начинаться или заканчиваться точкой';
  if (/_спуск$/i.test(name)) return 'Имя на Диске не может заканчиваться на «_спуск»';
  return '';
}

// Почему версию нельзя удалить или отвязать, или '': она печаталась или её файл уже в папке заявки (решение от 18.12.2026).
export function versionLock(version) {
  if (!version) return '';
  if (version.printed) return `Версия ${version.version} уже печаталась`;
  const orders = version.orders ?? [];
  if (orders.length) return `Версия ${version.version} уже в ${orders.length > 1 ? 'заявках' : 'заявке'} ${orders.join(', ')}`;
  return '';
}

// view.filter.kind: 'article' — макеты артикулов, 'draft' — макеты без артикула.
const view = { list: [], drafts: [], companies: [], articles: [], loaded: false, loading: null, error: '', filter: { kind: 'article', company: '', query: '' }, pendingAdd: null };

// Ссылка из окна артикула (#layouts?company=ГФ&sku=19685): фильтр по артикулу, адрес — обычный #layouts.
// add=1 — у артикула нет макета: после загрузки списка открывается «Добавить макет» с ним.
export function takeLayoutsLink() {
  const link = parseLayoutsLink(location.hash);
  if (!link) return false;
  view.filter = { kind: 'article', company: link.company, query: link.sku };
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
    return searchKey(`${layout.company} ${layout.sku} ${layout.name} ${layout.versions.map(v => `${v.file} ${v.name ?? ''}`).join(' ')}`).includes(query);
  });
}

// Фильтр макетов без артикула: компания и текст (имя, файлы).
export function filterDrafts(list, filter) {
  const query = searchKey(filter.query);
  return list.filter(draft => {
    if (filter.company && draft.company !== filter.company) return false;
    if (!query) return true;
    return searchKey(`${draft.company} ${draft.name} ${draft.file} ${draft.pdf ?? ''} ${draft.source ?? ''}`).includes(query);
  });
}

function node(tag, className, text) {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (text !== undefined && text !== null && text !== '') element.textContent = text;
  return element;
}

// force — список нужен свежий (после правки). Если в этот момент идёт загрузка, начатая раньше, её ответ может
// быть прежним: дожидаемся её и загружаем ещё раз (18.12.2026: после отвязки страница однажды показала старый список).
export async function loadLayouts({ force = false } = {}) {
  if (!can('layouts') || location.hash !== '#layouts') return;
  if (view.loading) {
    if (!force) return view.loading;
    await view.loading;
    return loadLayouts({ force: true });
  }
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
      view.drafts = Array.isArray(payload.drafts) ? payload.drafts : [];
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
  const drafts = view.filter.kind === 'draft';
  document.querySelectorAll('#layouts-kind button').forEach(button => {
    button.setAttribute('aria-pressed', String(button.dataset.kind === view.filter.kind));
  });
  const all = drafts ? view.drafts : view.list;
  const shown = drafts ? filterDrafts(view.drafts, view.filter) : filterLayouts(view.list, view.filter);
  $('#layouts-shown').textContent = `Макетов${drafts ? ' без артикула' : ''}: ${shown.length} из ${all.length}`;
  const empty = drafts && !all.length ? 'Макетов без артикула нет. Их создают кнопкой «Добавить макет».' : 'Ничего не найдено.';
  list.replaceChildren(...(shown.length ? shown.map(drafts ? draftCard : layoutCard) : [node('li', 'company-empty', empty)]));
  loadPreviews(shown.map(item => (drafts ? item : latestVersion(item))));
  const add = view.pendingAdd;
  view.pendingAdd = null;
  if (add && can('layoutUpload') && !$('#layout-dialog').open) openNewLayoutForm(add);
}

function renderCompanyFilter() {
  const select = $('#layouts-company');
  // Компании и макетов артикулов, и макетов без артикула: переключение вида не сбрасывает выбранную компанию.
  const used = new Set([...view.list, ...view.drafts].map(layout => layout.company));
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
  // Печаталась или уже в папке заявки — снять с артикула нельзя: видно сразу, почему корзина не удаляет.
  const lock = versionLock(latest);
  if (lock) body.append(node('small', 'article-row layout-locked', lock));

  const actions = node('div', 'article-actions');
  // Без права что-то менять окно только показывает макет и файлы.
  const editable = can('layoutUpload');
  const edit = node('button', 'text-button', editable ? 'Изменить' : 'Открыть');
  edit.type = 'button';
  edit.setAttribute('aria-label', `${editable ? 'Изменить' : 'Открыть'} макет ${layoutTitle(layout)}`);
  edit.addEventListener('click', () => openLayoutForm(layout));
  const links = node('div', 'article-action-links');
  links.append(edit);
  if (latest && can('layoutDelete')) {
    const unassign = node('button', 'text-button', 'Отвязать');
    unassign.type = 'button';
    unassign.setAttribute('aria-label', `Отвязать версию ${latest.version} от артикула ${layoutTitle(layout)}`);
    markLocked(unassign, lock, 'отвязать');
    unassign.addEventListener('click', () => (lock ? lockedToast(lock, 'отвязать') : unassignLatest(layout, latest, unassign)));
    links.append(unassign);
  }
  actions.append(links);
  if (latest && can('layoutDelete')) {
    const remove = node('button', 'article-delete');
    remove.type = 'button';
    remove.title = `Удалить версию ${latest.version}`;
    remove.setAttribute('aria-label', `Удалить версию ${latest.version} макета ${layoutTitle(layout)}`);
    remove.innerHTML = TRASH_ICON;
    markLocked(remove, lock, 'удалить');
    remove.addEventListener('click', () => (lock ? lockedToast(lock, 'удалить') : deleteLatest(layout, latest, remove)));
    actions.append(remove);
  }
  body.append(actions);
  card.append(body);
  return card;
}

// Кнопка, которая не сработает: выглядит неактивной, но нажимается — и объясняет почему. disabled не годится:
// у неактивной кнопки не видно подсказки.
function markLocked(button, lock, verb) {
  if (!lock) return;
  button.setAttribute('aria-disabled', 'true');
  button.title = `${lock}: её нельзя ${verb}`;
}

function lockedToast(lock, verb) {
  toast(`${lock}: её нельзя ${verb}. Загрузите поверх новую версию.`);
}

// Карточка макета без артикула: превью с тегом «Без артикула», компания, имя на Диске, файл; внизу «Изменить»
// (добавить PDF и спуск), «Назначить», «Сменить компанию» и корзина.
function draftCard(draft) {
  const card = node('li', 'article-card layout-card layout-draft');
  card.dataset.state = draft.path ? 'ok' : 'problem';
  const preview = node('button', 'article-preview');
  preview.type = 'button';
  preview.setAttribute('aria-label', `Открыть макет ${draft.name}`);
  preview.addEventListener('click', () => openDraftForm(draft));
  if (draft.path) {
    preview.dataset.path = draft.path;
    paintPreview(preview);
  } else {
    preview.append(node('span', 'article-preview-note', 'Файла нет на Диске'));
  }
  card.append(preview, node('span', 'article-version', 'Без артикула'));

  const body = node('div', 'article-body');
  const head = node('p', 'article-head');
  head.append(node('strong', '', draft.company), node('span', '', companyName(draft.company)));
  body.append(head, node('h2', 'article-name', draft.name));
  body.append(fileLink(draft.file, draft.path, draft.missing));
  const uploaded = [draft.by, draft.date].filter(Boolean).join(', ');
  if (uploaded) body.append(node('small', 'article-row', `Загрузил ${uploaded}`));

  const actions = node('div', 'article-actions');
  const links = node('div', 'article-action-links');
  const button = (label, aria, run) => {
    const element = node('button', 'text-button', label);
    element.type = 'button';
    element.setAttribute('aria-label', aria);
    element.addEventListener('click', run);
    links.append(element);
  };
  button(can('layoutUpload') ? 'Изменить' : 'Открыть', `Открыть макет ${draft.name}`, () => openDraftForm(draft));
  if (can('layoutUpload')) {
    button('Назначить', `Назначить макет ${draft.name} на артикул`, () => openMoveDialog('assign', draft));
    button('Сменить компанию', `Сменить компанию у макета ${draft.name}`, () => openMoveDialog('company', draft));
  }
  actions.append(links);
  if (can('layoutDelete')) {
    const remove = node('button', 'article-delete');
    remove.type = 'button';
    remove.title = `Удалить макет ${draft.name}`;
    remove.setAttribute('aria-label', `Удалить макет ${draft.name}`);
    remove.innerHTML = TRASH_ICON;
    remove.addEventListener('click', () => deleteDraft(draft, remove));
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

// Отвязка последней версии: файлы снова макет без артикула под именем на Диске, у артикула — предыдущая из «Архива».
// Имени у версии нет (загружена до 18.12.2026) — сразу окно с полем имени; имя заняли — то же окно с ошибкой скрипта.
async function unassignLatest(layout, latest, button) {
  if (!latest.name) {
    openMoveDialog('unassign', layout);
    return;
  }
  const ok = await confirmAction({
    title: `Отвязать версию ${latest.version} от ${layoutTitle(layout)}?`,
    message: `Файлы станут макетом без артикула «${latest.name}». ${latest.version > 1
      ? 'У артикула встанет предыдущая версия из «Архива», если она там есть.'
      : 'У артикула не останется макета.'}`,
    confirmLabel: 'Отвязать'
  });
  if (!ok) return;
  button.disabled = true;
  try {
    const reply = await unassignLayoutRequest({ ...layoutRef(layout), version: latest.version });
    unassignedToast(layout, latest, reply);
    await loadLayouts({ force: true });
  } catch (error) {
    button.disabled = false;
    if (error?.code === 'LAYOUT_NAME_REQUIRED') openMoveDialog('unassign', layout, adminErrorText(error, 'Макет не отвязан'));
    else toast(adminErrorText(error, 'Макет не отвязан'), { persist: true });
  }
}

function unassignedToast(layout, latest, reply) {
  toast(`Версия ${latest.version} отвязана от ${layoutTitle(layout)}: теперь это макет без артикула «${reply.name}». ${reply.current ? `У артикула снова ${reply.current}.` : 'У артикула больше нет макета.'}`);
}

// Удаление макета без артикула: файлы и папка — в корзину Диска.
async function deleteDraft(draft, button) {
  const ok = await confirmAction({
    title: `Удалить макет «${draft.name}»?`,
    message: trashText(draft),
    confirmLabel: 'Удалить'
  });
  if (!ok) return;
  button.disabled = true;
  try {
    await deleteLayoutDraftRequest({ company: draft.company, name: draft.name });
    toast(`Макет «${draft.name}» удалён.`);
    await loadLayouts({ force: true });
  } catch (error) {
    toast(adminErrorText(error, 'Макет не удалён'), { persist: true });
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

// shown — то, что на карточках: последние версии макетов артикулов или макеты без артикула (у них тоже есть path).
async function loadPreviews(shown) {
  const wanted = [...new Set(shown.map(item => item?.path).filter(path => path && !previews.has(path)))];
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
// mode: 'new' — «Добавить макет» (с артикулом или без); 'layout' — макет артикула; 'draft' — макет без артикула.
// autoName — имя на Диске, которое окно само подставило из имени JPEG: его можно заменить новым файлом.
const form = { mode: 'layout', layout: null, files: { layout: null, pdf: null, source: null }, autoName: '' };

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
  // Имя на Диске по умолчанию — имя JPEG; своё, введённое руками, не трогаем.
  const name = $('#layout-name');
  if (kind === 'layout' && file && (!cleanLayoutName(name.value) || cleanLayoutName(name.value) === form.autoName)) {
    form.autoName = defaultLayoutName(file.name);
    name.value = form.autoName;
  }
  syncFileFields();
}

function syncFileFields() {
  const draft = form.mode === 'draft';
  const latest = draft ? null : latestVersion(form.layout);
  const next = (latest?.version ?? 0) + 1;
  const upload = can('layoutUpload');
  Object.entries(PART_IDS).forEach(([kind, id]) => {
    const file = form.files[kind];
    // У макета без артикула картинку не меняют (версий нет), а PDF и спуск добавляют один раз.
    const fixed = draft && (kind === 'layout' || Boolean(form.layout[kind]));
    $(`#layout-${id}-drop`).hidden = Boolean(file) || !upload || fixed;
    $(`#layout-${id}-hint`).hidden = !upload;
    $(`#layout-${id}-chosen`).hidden = !file;
    $(`#layout-${id}-chosen-name`).textContent = file?.name ?? '';
  });
  $('#layout-file-drop .layout-drop-text').firstChild.textContent = latest ? 'Заменить: перетащите файл сюда или ' : 'Перетащите файл сюда или ';
  $('#layout-source-drop .layout-drop-text').firstChild.textContent = 'Добавить: перетащите файл сюда или ';
  $('#layout-pdf-drop .layout-drop-text').firstChild.textContent = 'Добавить: перетащите файл сюда или ';
  // Звёздочка — только у картинки нового макета: PDF и спуск по желанию (PDF — с 18.12.2026).
  $('#layout-file-required').hidden = form.mode !== 'new';
  if (draft) {
    $('#layout-file-hint').textContent = 'Картинку макета без артикула не меняют: версий у него нет. Нужна другая — удалите макет и создайте заново.';
    $('#layout-pdf-hint').textContent = form.layout.pdf ? 'PDF уже есть.' : 'Файл .pdf, по желанию.';
    $('#layout-source-hint').textContent = form.layout.source ? 'Спуск уже есть.' : 'Illustrator, PDF или другой: ai, eps, psd, cdr, svg, tif, indd, pdf, zip. По желанию.';
  } else if (form.mode === 'new' && !form.layout.sku) {
    // Новый макет без артикула: версий нет, номер появится при назначении.
    $('#layout-file-hint').textContent = 'Картинка JPEG, имя файла любое. Её возьмут в заявки, когда макет назначат на артикул.';
    $('#layout-pdf-hint').textContent = 'Файл .pdf, по желанию.';
    $('#layout-source-hint').textContent = 'Illustrator, PDF или другой: ai, eps, psd, cdr, svg, tif, indd, pdf, zip. По желанию.';
  } else {
    $('#layout-pdf-hint').textContent = form.files.layout || !latest
      ? 'Файл .pdf той же версии, по желанию.'
      : `PDF версии ${latest.version}.${latest.pdf ? ' У неё уже есть PDF — новый можно добавить только к новой версии.' : ''}`;
    $('#layout-file-hint').textContent = form.files.layout
      ? `Станет версией ${next}.${latest ? ' Прежние версии уйдут в папку «Архив» макета на Диске.' : ''}`
      : 'Картинка JPEG, имя файла любое. Её берут в заявки. Новый файл станет следующей версией.';
    $('#layout-source-hint').textContent = form.files.layout || !latest
      ? 'Illustrator, PDF или другой: ai, eps, psd, cdr, svg, tif, indd, pdf, zip.'
      : `Спуск версии ${latest.version}.${latest.source ? ' Файл того же типа у неё уже есть — его можно добавить только к новой версии.' : ''}`;
  }
  // Имя на Диске: у нового макета — всегда; у макета артикула — когда выбрана новая картинка (новая версия).
  const naming = form.mode === 'new' || (form.mode === 'layout' && Boolean(form.files.layout));
  $('#layout-name-field').hidden = !naming || !upload;
  $('#layout-name-hint').textContent = form.mode === 'new' && !form.layout.sku
    ? 'Так на Диске будут названы папка и файлы: «Имя.jpg», «Имя.pdf». У компании имя не повторяется.'
    : 'Под этим именем версия станет макетом без артикула, если её отвяжут.';
  // Только смотреть: вместо «Отмена» и «Сохранить» — одна кнопка «Закрыть».
  $('#layout-submit').hidden = !upload;
  $('#layout-cancel').textContent = upload ? 'Отмена' : 'Закрыть';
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

// Ошибка нового макета в «Добавить макет» или ''. Без артикула — макет без артикула: размер не нужен (его возьмут
// у артикула при назначении). Имя на Диске нужно всегда. PDF по желанию (решение от 18.12.2026).
// Номер версии сайт не спрашивает: его ставит скрипт.
export function newLayoutProblem({ company, sku, size, picture, name }) {
  if (!company) return 'Выберите компанию';
  if (String(sku ?? '').trim() && !size) return 'Укажите размер: обе стороны в миллиметрах или диаметр';
  if (!picture) return 'Выберите картинку макета JPEG';
  return layoutNameProblem(name);
}

// Артикулы компании, у которых ещё нет макета: «Добавить макет» с артикулом — только для них (решение от 11.12.2026).
// Макет уже есть — новую версию загружают кнопкой «Изменить» на его карточке или назначают макет без артикула.
export function articlesWithoutLayout(articles, layouts, companyId) {
  const withLayout = new Set((layouts ?? []).filter(item => item.company === companyId && item.versions?.length).map(item => String(item.sku)));
  return companyArticles(articles, companyId).filter(item => !withLayout.has(String(item.sku)));
}

// Артикул — только из артикулов выбранной компании: своего номера вписать нельзя (решение от 10.12.2026).
// Первый вариант — «Без артикула»: макет создаётся без артикула, его назначат потом (решение от 18.12.2026).
function fillNewSkus(preset = '') {
  const company = $('#layout-new-company').value;
  const articles = articlesWithoutLayout(view.articles, view.list, company);
  const select = $('#layout-new-sku');
  select.replaceChildren(
    new Option('Без артикула — назначить потом', ''),
    ...articles.map(item => new Option(`${item.sku} — ${item.name}`.slice(0, 120), item.sku))
  );
  if (preset && articles.some(item => item.sku === preset)) select.value = preset;
  syncNewArticle();
}

// Выбран артикул из каталога — размер из его категории. Без артикула размер не нужен.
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
  $('#layout-size-field').hidden = !sku;
  form.layout.sku = sku;
  form.layout.company = company;
  form.layout.known = Boolean(article);
  syncFileFields();
}

function resetLayoutForm() {
  form.files = { layout: null, pdf: null, source: null };
  form.autoName = '';
  $('#layout-form').reset();
  $('#layout-form-error').hidden = true;
  $('#layout-progress').hidden = true;
}

function openNewLayoutForm(preset = null) {
  // Макет без артикула можно завести любой компании, даже без артикулов.
  const companies = view.companies;
  form.mode = 'new';
  form.layout = { company: preset?.company || view.filter.company || companies[0]?.id || '', sku: '', name: '', size: '', versions: [], isNew: true, known: false };
  resetLayoutForm();
  $('#layout-form-title').textContent = 'Новый макет';
  $('#layout-form-current').textContent = 'С артикулом — первая версия его макета. Без артикула — макет ждёт, пока его назначат на артикул.';
  ['file', 'pdf', 'source'].forEach(id => $(`#layout-${id}-current`).replaceChildren());
  showLayoutVisual($('#layout-visual'), {});
  document.querySelectorAll('[data-layout-new]').forEach(field => { field.hidden = false; });
  $('#layout-new-company').replaceChildren(...companies.map(company => new Option(`${company.id} · ${company.name}`, company.id)));
  if (companies.some(company => company.id === form.layout.company)) $('#layout-new-company').value = form.layout.company;
  syncLayoutSize();
  fillNewSkus(preset?.sku ?? '');
  $('#layout-dialog').showModal();
  $('#layout-new-company').focus();
}

function openLayoutForm(layout) {
  document.querySelectorAll('[data-layout-new]').forEach(field => { field.hidden = true; });
  form.mode = 'layout';
  form.layout = layout;
  resetLayoutForm();
  const latest = latestVersion(layout);
  $('#layout-form-title').textContent = `Макет ${layoutTitle(layout)}`;
  $('#layout-form-current').textContent = [companyName(layout.company), layout.size, latest && `версия ${latest.version}`, latest?.name && `имя на Диске «${latest.name}»`, latest?.date && `загружен ${latest.date}`].filter(Boolean).join(' · ');
  $('#layout-file-current').replaceChildren(latest ? fileLink(latest.file, latest.path, latest.missing) : node('span', 'layout-form-empty', 'Макета ещё нет'));
  $('#layout-pdf-current').replaceChildren(latest?.pdf ? fileLink(latest.pdf, latest.pdfPath, !latest.pdfPath) : node('span', 'layout-form-empty', 'PDF нет'));
  $('#layout-source-current').replaceChildren(latest?.source ? fileLink(latest.source, latest.sourcePath, !latest.sourcePath) : node('span', 'layout-form-empty', 'Спуска нет'));
  showLayoutVisual($('#layout-visual'), latest && !latest.missing ? { path: latest.path, file: latest.file, small: previews.get(latest.path) } : {});
  // Размер у макета — из категории артикула: в окне его меняют только у нового макета.
  $('#layout-size-field').hidden = true;
  syncFileFields();
  $('#layout-dialog').showModal();
}

// Макет без артикула: показать файлы, добавить PDF и спуск, если их нет.
function openDraftForm(draft) {
  document.querySelectorAll('[data-layout-new]').forEach(field => { field.hidden = true; });
  form.mode = 'draft';
  form.layout = draft;
  resetLayoutForm();
  $('#layout-form-title').textContent = `Макет «${draft.name}»`;
  $('#layout-form-current').textContent = [companyName(draft.company), 'без артикула', draft.by && `загрузил ${draft.by}`, draft.date].filter(Boolean).join(' · ');
  $('#layout-file-current').replaceChildren(fileLink(draft.file, draft.path, draft.missing));
  $('#layout-pdf-current').replaceChildren(draft.pdf ? fileLink(draft.pdf, draft.pdfPath, !draft.pdfPath) : node('span', 'layout-form-empty', 'PDF нет'));
  $('#layout-source-current').replaceChildren(draft.source ? fileLink(draft.source, draft.sourcePath, !draft.sourcePath) : node('span', 'layout-form-empty', 'Спуска нет'));
  showLayoutVisual($('#layout-visual'), draft.path ? { path: draft.path, file: draft.file, small: previews.get(draft.path) } : {});
  $('#layout-size-field').hidden = true;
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

// Файлы окна — по адресам, которые выдал скрипт (layoutUploadStart), с процентами.
async function putUploads(start) {
  for (const upload of start.uploads) {
    const label = { layout: 'Макет', pdf: 'PDF', source: 'Спуск' }[upload.kind];
    await putFile(upload.href, form.files[upload.kind], percent => progress(`${label}: ${percent}%`)).catch(reason => {
      const text = `${label} не загрузился на Яндекс Диск: ${reason.message}. Попробуйте ещё раз`;
      throw Object.assign(new Error(text), { code: 'LAYOUT_UPLOAD_FAILED', reason: text });
    });
  }
}

// Загрузка из окна: start → файлы на Диск → finish. Ошибка — в окне, окно не закрывается.
async function runUpload(startFields, finishFields, done) {
  const error = $('#layout-form-error');
  setLayoutBusy(true);
  try {
    progress('Готовим загрузку…');
    const start = await layoutUploadStartRequest(startFields);
    await putUploads(start);
    progress('Записываем…');
    await layoutUploadFinishRequest(finishFields(start));
    $('#layout-dialog').close();
    done(start);
    await loadLayouts({ force: true });
  } catch (reason) {
    error.textContent = adminErrorText(reason, 'Макет не сохранён');
    error.hidden = false;
  } finally {
    progress('');
    setLayoutBusy(false);
  }
}

function showFormError(text) {
  const error = $('#layout-form-error');
  error.textContent = text;
  error.hidden = !text;
  return Boolean(text);
}

const fileNames = ({ layout, pdf, source }) => ({ layoutFile: layout?.name ?? '', pdfFile: pdf?.name ?? '', sourceFile: source?.name ?? '' });

async function submitNewLayout() {
  const company = $('#layout-new-company').value;
  const sku = $('#layout-new-sku').value;
  const name = cleanLayoutName($('#layout-name').value);
  const size = sku ? composeSize({ round: $('#layout-size-round').checked, a: $('#layout-size-a').value, b: $('#layout-size-b').value }) : '';
  if (showFormError(newLayoutProblem({ company, sku, size, picture: form.files.layout, name }))) return;
  if (sku) {
    await runUpload(
      { company, sku, size, ...fileNames(form.files) },
      start => ({ company, sku, name, size: start.size, version: start.version, file: start.file, pdf: start.pdf, source: start.source }),
      start => toast(`Макет ${company} ${sku}: версия ${start.version} сохранена.`)
    );
    return;
  }
  await runUpload(
    { company, name, ...fileNames(form.files) },
    start => ({ company, name: start.name, file: start.file, pdf: start.pdf, source: start.source }),
    start => {
      // Новый макет без артикула — показываем список, где он лежит.
      view.filter.kind = 'draft';
      toast(`Макет «${start.name}» без артикула сохранён. Его можно назначить на артикул кнопкой «Назначить».`);
    }
  );
}

// PDF и спуск к макету без артикула.
async function submitDraftFiles() {
  const draft = form.layout;
  const { pdf, source } = form.files;
  if (!pdf && !source) {
    $('#layout-dialog').close();
    return;
  }
  await runUpload(
    { company: draft.company, name: draft.name, pdfFile: pdf?.name ?? '', sourceFile: source?.name ?? '' },
    start => ({ company: draft.company, name: draft.name, pdf: start.pdf, source: start.source }),
    () => toast(`Макет «${draft.name}»: файлы добавлены.`)
  );
}

async function submitLayoutForm(event) {
  event.preventDefault();
  showFormError('');
  if (form.mode === 'new') {
    await submitNewLayout();
    return;
  }
  if (form.mode === 'draft') {
    await submitDraftFiles();
    return;
  }
  const layout = form.layout;
  const { layout: picture, pdf, source } = form.files;
  if (!picture && !pdf && !source) {
    $('#layout-dialog').close();
    return;
  }
  const name = picture ? cleanLayoutName($('#layout-name').value) : '';
  if (picture && showFormError(layoutNameProblem(name))) return;
  const ref = layoutRef(layout);
  await runUpload(
    { ...ref, size: layout.size, ...fileNames(form.files) },
    start => ({ ...ref, name, size: start.size, version: start.version, file: start.file, pdf: start.pdf, source: start.source }),
    start => toast(`Макет ${layoutTitle(layout)}: версия ${start.version} сохранена.`)
  );
}

// ───── Окно «Назначить», «Сменить компанию», «Отвязать» ─────
// mode: 'assign' и 'company' — у макета без артикула (item — он), 'unassign' — у макета артикула, когда нужно имя.
const move = { mode: '', item: null };

// Подсказка под выбранным артикулом: какой версией станет макет и что будет с прежней.
export function assignHint(layouts, company, sku) {
  if (!sku) return 'Только артикулы компании макета. Нужна другая компания — сначала смените её у макета.';
  const latest = latestVersion((layouts ?? []).find(layout => layout.company === company && String(layout.sku) === String(sku)) ?? {});
  return latest
    ? `У артикула сейчас версия ${latest.version}: макет станет следующей версией, а она уйдёт в «Архив». Файлы переименуются по артикулу.`
    : 'У артикула нет макета: этот станет версией 1. Файлы переименуются по артикулу.';
}

function openMoveDialog(mode, item, error = '') {
  move.mode = mode;
  move.item = item;
  const select = $('#layout-move-target');
  const latest = mode === 'unassign' ? latestVersion(item) : null;
  $('#layout-move-target-field').hidden = mode === 'unassign';
  $('#layout-move-name-field').hidden = mode !== 'unassign';
  if (mode === 'assign') {
    $('#layout-move-title').textContent = `Назначить макет «${item.name}»`;
    $('#layout-move-current').textContent = `${companyName(item.company)} · ${item.file}`;
    $('#layout-move-target-label').textContent = 'Артикул';
    const withLayout = new Map(view.list.filter(layout => layout.company === item.company).map(layout => [String(layout.sku), latestVersion(layout)]));
    // Артикул бывает на листе дважды (одна этикетка — две строки): в списке он один.
    const articles = companyArticles(view.articles, item.company).filter((article, index, list) => list.findIndex(other => String(other.sku) === String(article.sku)) === index);
    select.replaceChildren(new Option('Выберите артикул', ''), ...articles.map(article => {
      const current = withLayout.get(String(article.sku));
      return new Option(`${article.sku} — ${article.name}${current ? ` · сейчас версия ${current.version}` : ''}`.slice(0, 140), article.sku);
    }));
  } else if (mode === 'company') {
    $('#layout-move-title').textContent = `Сменить компанию у макета «${item.name}»`;
    $('#layout-move-current').textContent = `Сейчас: ${companyName(item.company)}`;
    $('#layout-move-target-label').textContent = 'Новая компания';
    select.replaceChildren(new Option('Выберите компанию', ''), ...view.companies.filter(company => company.id !== item.company)
      .map(company => new Option(`${company.id} · ${company.name}`, company.id)));
  } else {
    $('#layout-move-title').textContent = `Отвязать версию ${latest.version} от ${layoutTitle(item)}`;
    $('#layout-move-current').textContent = `${latest.file}. ${latest.version > 1 ? 'У артикула встанет предыдущая версия из «Архива», если она там есть.' : 'У артикула не останется макета.'}`;
    $('#layout-move-name').value = $('#layout-move-dialog').open ? $('#layout-move-name').value : (latest.name || item.name || '');
  }
  syncMoveHint();
  $('#layout-move-submit').querySelector('[data-label]').textContent = { assign: 'Назначить', company: 'Перенести', unassign: 'Отвязать' }[mode];
  $('#layout-move-error').textContent = error;
  $('#layout-move-error').hidden = !error;
  if (!$('#layout-move-dialog').open) $('#layout-move-dialog').showModal();
  (mode === 'unassign' ? $('#layout-move-name') : select).focus();
}

function syncMoveHint() {
  const value = $('#layout-move-target').value;
  $('#layout-move-hint').textContent = move.mode === 'assign'
    ? assignHint(view.list, move.item.company, value)
    : 'Назначить макет можно будет только на артикулы новой компании. Имя на Диске не меняется.';
}

function setMoveBusy(busy) {
  const submit = $('#layout-move-submit');
  submit.disabled = busy;
  submit.ariaBusy = String(busy);
  $('#layout-move-dialog').querySelectorAll('[data-close]').forEach(button => { button.disabled = busy; });
}

async function submitMove(event) {
  event.preventDefault();
  const error = $('#layout-move-error');
  const fail = text => {
    error.textContent = text;
    error.hidden = false;
  };
  const target = $('#layout-move-target').value;
  const item = move.item;
  if (move.mode === 'assign' && !target) return fail('Выберите артикул');
  if (move.mode === 'company' && !target) return fail('Выберите компанию');
  const name = cleanLayoutName($('#layout-move-name').value);
  if (move.mode === 'unassign' && layoutNameProblem(name)) return fail(layoutNameProblem(name));
  error.hidden = true;
  setMoveBusy(true);
  try {
    if (move.mode === 'assign') {
      const reply = await assignLayoutRequest({ company: item.company, name: item.name, sku: target });
      toast(`Макет «${item.name}» назначен на ${item.company} ${target}: версия ${reply.version}, ${reply.file}.`);
    } else if (move.mode === 'company') {
      await moveLayoutDraftRequest({ company: item.company, name: item.name, toCompany: target });
      toast(`Макет «${item.name}» теперь у компании ${companyName(target)}.`);
    } else {
      const latest = latestVersion(item);
      const reply = await unassignLayoutRequest({ ...layoutRef(item), version: latest.version, name });
      unassignedToast(item, latest, reply);
    }
    $('#layout-move-dialog').close();
    await loadLayouts({ force: true });
  } catch (reason) {
    fail(adminErrorText(reason, 'Не получилось'));
  } finally {
    setMoveBusy(false);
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
  document.querySelectorAll('#layouts-kind button').forEach(button => button.addEventListener('click', () => {
    view.filter.kind = button.dataset.kind;
    renderLayouts();
  }));
  $('#layout-move-form').addEventListener('submit', submitMove);
  $('#layout-move-target').addEventListener('change', syncMoveHint);
  $('#layout-move-dialog').addEventListener('cancel', event => {
    if ($('#layout-move-submit').disabled) event.preventDefault();
  });
}

export function forgetLayouts() {
  view.list = [];
  view.drafts = [];
  view.loaded = false;
  view.error = '';
  previews.clear();
  renderLayouts();
}
