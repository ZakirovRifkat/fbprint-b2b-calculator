import { expect } from 'storybook/test';
import preview from '../../../../.storybook/preview';
import { Spinner } from './spinner';

const SIZES = ['sm', 'md', 'lg'] as const;
const TONES = ['on-light', 'on-ink', 'accent'] as const;

/** Фон под тоном в историях: светлый для `on-light`, тёмный для остальных. */
const BG = { 'on-light': 'var(--white)', 'on-ink': 'var(--ink)', accent: 'var(--ink)' };

/** Ищет в стилях страницы правило внутри `prefers-reduced-motion: reduce`, которое снимает анимацию. */
function reducedMotionStopsAnimation(selectorPart: string): boolean {
  for (const sheet of Array.from(document.styleSheets)) {
    let rules: CSSRuleList;
    try {
      rules = sheet.cssRules;
    } catch {
      continue;
    }
    for (const rule of Array.from(rules)) {
      if (!(rule instanceof CSSMediaRule)) continue;
      if (!rule.conditionText.includes('prefers-reduced-motion: reduce')) continue;
      for (const inner of Array.from(rule.cssRules)) {
        if (
          inner instanceof CSSStyleRule &&
          inner.selectorText.includes(selectorPart) &&
          inner.style.animationName === 'none'
        ) {
          return true;
        }
      }
    }
  }
  return false;
}

const meta = preview.meta({
  title: 'UI/Кружок загрузки',
  component: Spinner,
  args: { size: 'md', tone: 'on-light', label: '' },
  argTypes: {
    size: { control: 'inline-radio', options: SIZES },
    tone: { control: 'inline-radio', options: TONES },
    label: { control: 'text' },
  },
  render: (args) => ({
    props: { ...args, bg: BG },
    template: `
      <div [style.background]="bg[tone]"
           style="display:inline-flex;padding:var(--space-4);border:var(--border);border-radius:var(--radius)">
        <fb-spinner [size]="size" [tone]="tone" [label]="label" />
      </div>
    `,
  }),
});

/** Кружок с настройками на панели Controls. Без подписи скрыт от диктора. */
export const Default = meta.story({
  play: async ({ canvasElement }) => {
    const el = canvasElement.querySelector('fb-spinner') as HTMLElement;
    await expect(el).toHaveAttribute('aria-hidden', 'true');
    const ring = el.querySelector('.fb-spinner__ring') as HTMLElement;
    await expect(getComputedStyle(ring).animationDuration).toBe('0.8s');
    // SPIN-14: при «уменьшить движение» есть правило, которое снимает вращение.
    await expect(reducedMotionStopsAnimation('fb-spinner__ring')).toBe(true);
  },
});

/** С подписью для диктора: `role="status"`, текст на экране не виден. */
export const WithLabel = meta.story({
  args: { label: 'Загрузка' },
  play: async ({ canvas }) => {
    const status = canvas.getByRole('status');
    await expect(status).toHaveTextContent('Загрузка');
    await expect(status.getBoundingClientRect().width).toBe(22);
  },
});

/**
 * Все размеры во всех тонах. На сайте есть три сочетания: `sm` + `on-ink` (кнопка),
 * `md` + `on-light` (превью), `lg` + `accent` (экран загрузки); остальные — новые.
 */
export const SizesAndTones = meta.story({
  render: () => ({
    props: { sizes: SIZES, tones: TONES, bg: BG },
    template: `
      <div style="display:grid;gap:var(--space-4);max-width:360px">
        @for (t of tones; track t) {
          <div [style.background]="bg[t]"
               style="display:flex;gap:var(--space-6);align-items:center;padding:var(--space-4);border:var(--border);border-radius:var(--radius)">
            @for (s of sizes; track s) {
              <fb-spinner [size]="s" [tone]="t" [attr.data-case]="s + '-' + t" />
            }
          </div>
        }
        <div style="display:flex;gap:var(--space-6);align-items:center;padding:var(--space-4);background:var(--pink);border-radius:var(--radius)">
          <fb-spinner size="sm" tone="on-ink" />
        </div>
      </div>
    `,
  }),
  play: async ({ canvasElement }) => {
    const ring = (key: string) =>
      getComputedStyle(
        canvasElement.querySelector(`[data-case="${key}"] .fb-spinner__ring`) as HTMLElement,
      );
    const box = (key: string) =>
      (canvasElement.querySelector(`[data-case="${key}"]`) as HTMLElement).getBoundingClientRect();

    // Размеры и толщина рамки (SPIN-01).
    await expect(box('sm-on-ink').width).toBe(18);
    await expect(box('md-on-light').width).toBe(22);
    await expect(box('lg-accent').width).toBe(44);
    // Chrome округляет рамку до целых пикселей экрана (2,5 → 2 при плотности 1),
    // поэтому для sm проверяем заданную толщину, а не вычисленную.
    await expect(ring('sm-on-ink').getPropertyValue('--fb-spinner-width').trim()).toBe('2.5px');
    await expect(parseFloat(ring('sm-on-ink').borderRightWidth)).toBeGreaterThanOrEqual(2);
    await expect(ring('md-on-light').borderRightWidth).toBe('3px');
    await expect(ring('lg-accent').borderRightWidth).toBe('4px');

    // Цвета трёх сочетаний сайта: кольцо и яркая четверть.
    await expect(ring('sm-on-ink').borderRightColor).toBe('rgba(255, 255, 255, 0.35)');
    await expect(ring('sm-on-ink').borderTopColor).toBe('rgb(255, 255, 255)');
    await expect(ring('md-on-light').borderRightColor).toBe('rgb(241, 239, 247)');
    await expect(ring('md-on-light').borderTopColor).toBe('rgb(100, 96, 128)');
    await expect(ring('lg-accent').borderRightColor).toBe('rgba(255, 255, 255, 0.2)');
    await expect(ring('lg-accent').borderTopColor).toBe('rgb(228, 0, 124)');
  },
});

/**
 * Экран загрузки — образец по SPIN-16: обёртка `role="status"` с `aria-live="polite"`
 * и видимой надписью, сам кружок скрыт от диктора.
 */
export const LoadingScreen = meta.story({
  render: () => ({
    template: `
      <div role="status" aria-live="polite"
           style="display:grid;gap:var(--space-4);place-content:center;justify-items:center;min-height:240px;background:var(--ink);color:var(--white);border-radius:var(--radius);font-weight:var(--weight-bold)">
        <fb-spinner size="lg" tone="accent" />
        <span>Загружаем каталог…</span>
      </div>
    `,
  }),
  play: async ({ canvas, canvasElement }) => {
    const status = canvas.getByRole('status');
    await expect(status).toHaveAttribute('aria-live', 'polite');
    await expect(status).toHaveTextContent('Загружаем каталог…');
    await expect(canvasElement.querySelector('fb-spinner')).toHaveAttribute('aria-hidden', 'true');
  },
});

/** Длинная подпись для диктора на экране не видна и не ломает вёрстку. */
export const LongLabel = meta.story({
  args: { label: 'Загружаем крупную картинку макета, это может занять до минуты' },
  play: async ({ canvas }) => {
    const status = canvas.getByRole('status');
    await expect(status.getBoundingClientRect().width).toBe(22);
  },
});

/** Телефон: вид тот же (SPIN-17). */
export const Phone = meta.story({
  args: { size: 'lg', tone: 'accent' },
  globals: { viewport: { value: 'phone' } },
});
