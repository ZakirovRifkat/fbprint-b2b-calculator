// Общее для макетов на страницах «Артикулы» и «Макеты»: крупный макет в окне и скачивание файла.
// Крупный макет слева в окне артикула и в окне макета. Сразу — превью карточки, потом крупное (XL).
// Крупное превью каждого файла запрашивается один раз за сессию страницы, вместе с неудачей.
import { adminErrorText, can, postAction } from './admin.js';
import { toast } from './toast.js';

export const layoutDownloadRequest = path => postAction('layoutDownload', { path }, 30000);
export const layoutImageRequest = path => postAction('layoutImage', { path }, 120000);

// base64 → Blob. Отдельно, чтобы проверить в тесте.
export function base64Blob(data, type) {
  const binary = atob(String(data ?? ''));
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
  return new Blob([bytes], { type });
}

// Сам JPEG как Blob. Быстро: браузер скачивает файл прямо по ссылке Яндекса (layoutDownload) — без Referer
// Яндекс отдаёт его и разрешает сайту прочитать (8 МБ ≈ 3 с, проверено 11.12.2026). Не вышло — через скрипт
// (layoutImage): файл идёт Яндекс → Google → браузер, 8 МБ ≈ 20 с.
export async function fetchLayoutImage(path) {
  try {
    const { href } = await layoutDownloadRequest(path);
    const response = await fetch(href, { referrerPolicy: 'no-referrer', credentials: 'omit' });
    if (!response.ok) throw new Error(`Яндекс Диск ответил ${response.status}`);
    const blob = await response.blob();
    if (!blob.size) throw new Error('пустой файл');
    return blob.type.startsWith('image/') ? blob : new Blob([blob], { type: 'image/jpeg' });
  } catch (error) {
    console.warn('Макет не скачался напрямую, берём через скрипт:', error);
    const reply = await layoutImageRequest(path);
    return base64Blob(reply.data, reply.type || 'image/jpeg');
  }
}

// Макет в полном качестве в новой вкладке. Вкладку открываем сразу по нажатию — иначе браузер её заблокирует;
// пока файл идёт, в ней «Загружаем макет…». Не дали вкладку — открываем ссылкой.
export async function openLayoutImage(path, file) {
  const tab = window.open('', '_blank');
  if (tab) {
    tab.document.title = file || 'Макет';
    tab.document.body.textContent = 'Загружаем макет…';
  }
  try {
    const url = URL.createObjectURL(await fetchLayoutImage(path));
    if (tab && !tab.closed) tab.location.href = url;
    else {
      const link = document.createElement('a');
      link.href = url;
      link.target = '_blank';
      document.body.append(link);
      link.click();
      link.remove();
    }
    // Вкладка уже загрузила картинку: адрес больше не нужен.
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  } catch (error) {
    if (tab && !tab.closed) tab.close();
    toast(adminErrorText(error, `Макет ${file || ''} не открылся`.replace('  ', ' ')), { persist: true });
  }
}

// Переход по ссылке без Referer: со страницей сайта в Referer Яндекс отвечает 403,
// и Chrome пишет ERR_INVALID_RESPONSE (проверено 10.12.2026).
export function openWithoutReferrer(href) {
  const link = document.createElement('a');
  link.href = href;
  link.rel = 'noreferrer noopener';
  link.referrerPolicy = 'no-referrer';
  document.body.append(link);
  link.click();
  link.remove();
}

// Скачивание файла макета: скрипт даёт временную ссылку Яндекса, браузер сразу скачивает файл.
// Сам Диск закрыт, его адрес на сайте не показывается.
export async function downloadLayoutFile(button, path, file) {
  button.disabled = true;
  try {
    const reply = await layoutDownloadRequest(path);
    openWithoutReferrer(reply.href);
  } catch (error) {
    toast(adminErrorText(error, `Файл ${file} не скачался`), { persist: true });
  } finally {
    button.disabled = false;
  }
}

const large = new Map(); // path → 'data:image/…' | ''

function paint(box, small) {
  const path = box.dataset.path;
  const src = large.get(path) || small || '';
  const waiting = Boolean(path) && !large.has(path);
  const image = box.querySelector('img');
  image.hidden = !src;
  if (src && image.getAttribute('src') !== src) image.src = src;
  if (!src) image.removeAttribute('src');
  box.querySelector('.article-preview-spinner').hidden = !waiting || Boolean(src);
  box.querySelector('.article-preview-note').hidden = Boolean(src) || waiting;
}

// box — .dialog-visual окна. path пустой — макета нет: картинка скрыта, окно в одну колонку.
// small — превью карточки, если уже загружено.
export function showLayoutVisual(box, { path = '', file = '', small = '' } = {}) {
  const dialog = box.closest('dialog');
  box.dataset.path = path;
  box.dataset.file = file;
  box.hidden = !path;
  // Нажатие на картинку — макет в полном качестве в новой вкладке (с правом «Скачивать макеты и спуски»).
  const zoom = Boolean(path) && can('layoutDownload');
  box.classList.toggle('is-zoomable', zoom);
  if (zoom) {
    box.tabIndex = 0;
    box.setAttribute('role', 'button');
    box.setAttribute('aria-label', `Открыть макет ${file} в полном качестве в новой вкладке`);
    box.title = 'Открыть в полном качестве в новой вкладке';
  } else {
    box.removeAttribute('tabindex');
    box.removeAttribute('role');
    box.removeAttribute('aria-label');
    box.removeAttribute('title');
  }
  if (!box.dataset.zoomBound) {
    box.dataset.zoomBound = '1';
    const open = () => { if (box.classList.contains('is-zoomable')) openLayoutImage(box.dataset.path, box.dataset.file); };
    box.addEventListener('click', open);
    box.addEventListener('keydown', event => {
      if (event.key !== 'Enter' && event.key !== ' ') return;
      event.preventDefault();
      open();
    });
  }
  if (path) dialog.dataset.split = '';
  else delete dialog.dataset.split;
  if (!path) return;
  box.querySelector('img').alt = file ? `Макет ${file}` : '';
  paint(box, small);
  if (large.has(path)) return;
  postAction('layoutPreviews', { paths: [path], size: 'XL' }, 60000)
    .then(payload => large.set(path, String(payload.previews?.[path] ?? '')))
    .catch(error => {
      console.warn('Крупное превью не загружено:', error);
      large.set(path, '');
    })
    .finally(() => {
      if (box.dataset.path === path) paint(box, small);
    });
}

export function forgetLayoutVisuals() {
  large.clear();
}
