// Общее для макетов на страницах «Артикулы» и «Макеты»: крупный макет в окне и скачивание файла.
// Крупный макет слева в окне артикула и в окне макета. Сразу — превью карточки, потом крупное (XL).
// Крупное превью каждого файла запрашивается один раз за сессию страницы, вместе с неудачей.
import { adminErrorText, postAction } from './admin.js';
import { toast } from './toast.js';

export const layoutDownloadRequest = path => postAction('layoutDownload', { path }, 30000);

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
  box.hidden = !path;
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
