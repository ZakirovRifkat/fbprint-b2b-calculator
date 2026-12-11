import { expect } from 'storybook/test';
import preview from '../../../../.storybook/preview';
import { Skeleton } from './skeleton';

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
  title: 'UI/Заготовка',
  component: Skeleton,
  args: {
    shape: 'line',
    lineSize: 'sm',
    width: '100%',
    height: null,
    radius: undefined,
    tone: 'tint',
    pulse: true,
  },
  argTypes: {
    shape: { control: 'inline-radio', options: ['line', 'block', 'circle'] },
    lineSize: { control: 'inline-radio', options: ['sm', 'lg'] },
    width: { control: 'text' },
    height: { control: 'text' },
    radius: { control: 'inline-radio', options: [undefined, 'none', 'md', 'pill', 'round'] },
    tone: { control: 'inline-radio', options: ['tint', 'paper-soft'] },
  },
  render: (args) => ({
    props: args,
    template: `
      <div style="max-width:360px">
        <fb-skeleton [shape]="shape" [lineSize]="lineSize" [width]="width" [height]="height"
          [radius]="radius" [tone]="tone" [pulse]="pulse" />
      </div>
    `,
  }),
});

/** Заготовка с настройками на панели Controls. Скрыта от диктора, мерцает. */
export const Default = meta.story({
  play: async ({ canvasElement }) => {
    const el = canvasElement.querySelector('fb-skeleton') as HTMLElement;
    await expect(el).toHaveAttribute('aria-hidden', 'true');
    const style = getComputedStyle(el);
    await expect(style.height).toBe('12px');
    await expect(style.animationDuration).toBe('1.1s');
    await expect(style.animationDirection).toBe('alternate');
    // SPIN-14: при «уменьшить движение» есть правило, которое снимает мерцание.
    await expect(reducedMotionStopsAnimation('fb-skeleton--pulse')).toBe(true);
  },
});

/** Все формы: строка 12 и 16 px, блок, круг. И скругление `md` у блока. */
export const Shapes = meta.story({
  render: () => ({
    template: `
      <div style="display:grid;gap:var(--space-4);max-width:360px">
        <fb-skeleton shape="line" />
        <fb-skeleton shape="line" lineSize="lg" width="40%" />
        <fb-skeleton shape="block" height="120" />
        <fb-skeleton shape="block" radius="md" />
        <fb-skeleton shape="circle" />
      </div>
    `,
  }),
  play: async ({ canvasElement }) => {
    const [line, lg, block, blockMd, circle] = Array.from(
      canvasElement.querySelectorAll<HTMLElement>('fb-skeleton'),
    );
    await expect(getComputedStyle(line).borderRadius).toBe('999px');
    await expect(getComputedStyle(lg).height).toBe('16px');
    await expect(getComputedStyle(block).height).toBe('120px');
    await expect(getComputedStyle(block).borderRadius).toBe('0px');
    await expect(getComputedStyle(blockMd).height).toBe('96px');
    await expect(getComputedStyle(blockMd).borderRadius).toBe('12px');
    const rect = circle.getBoundingClientRect();
    await expect(rect.width).toBe(44);
    await expect(rect.height).toBe(44);
  },
});

/** Без мерцания (`pulse=false`). */
export const NoPulse = meta.story({
  args: { pulse: false },
  play: async ({ canvasElement }) => {
    const el = canvasElement.querySelector('fb-skeleton') as HTMLElement;
    await expect(getComputedStyle(el).animationName).toBe('none');
  },
});

/**
 * Пример: три полосы 40 %, 100 %, 65 % с промежутком 12 px на месте списка.
 * О загрузке сообщает `aria-busy` на блоке, полосы скрыты от диктора.
 */
const renderLoading = () => ({
  template: `
      <section aria-label="Список" aria-busy="true"
               style="display:grid;gap:var(--space-3);max-width:520px;padding:var(--space-5) var(--space-6);background:var(--white);border:var(--border);border-radius:var(--radius-lg)">
        <fb-skeleton lineSize="lg" width="40%" />
        <fb-skeleton />
        <fb-skeleton width="65%" />
      </section>
    `,
});

export const Loading = meta.story({
  render: renderLoading,
  play: async ({ canvas }) => {
    const region = canvas.getByRole('region', { name: 'Список' });
    await expect(region).toHaveAttribute('aria-busy', 'true');
    const bars = region.querySelectorAll('fb-skeleton');
    await expect(bars).toHaveLength(3);
    for (const bar of Array.from(bars)) {
      await expect(bar).toHaveAttribute('aria-hidden', 'true');
    }
  },
});

/**
 * Пример карточки. Место превью — как `.article-preview` на сайте: светлое `paper-soft`,
 * без скругления и без мерцания. Ниже три мерцающие полосы.
 */
export const Card = meta.story({
  render: () => ({
    template: `
      <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(200px,1fr));gap:var(--space-4);max-width:720px">
        @for (i of [1, 2, 3]; track i) {
          <div style="display:grid;background:var(--white);border:var(--border);border-radius:var(--radius-lg);overflow:hidden">
            <fb-skeleton shape="block" height="160" tone="paper-soft" [pulse]="false" />
            <div style="display:grid;gap:var(--space-2);padding:var(--space-4)">
              <fb-skeleton lineSize="lg" width="40%" />
              <fb-skeleton />
              <fb-skeleton width="65%" />
            </div>
          </div>
        }
      </div>
    `,
  }),
  play: async ({ canvasElement }) => {
    const preview = canvasElement.querySelector('fb-skeleton') as HTMLElement;
    const style = getComputedStyle(preview);
    await expect(style.backgroundColor).toBe('rgb(251, 250, 247)');
    await expect(style.borderRadius).toBe('0px');
    await expect(style.animationName).toBe('none');
  },
});

/** Узкий контейнер: ширина в пикселях не вылезает за край (max-width 100 %). */
export const Overflow = meta.story({
  render: () => ({
    template: `
      <div style="width:120px;padding:var(--space-2);border:var(--border)">
        <fb-skeleton [width]="400" />
      </div>
    `,
  }),
  play: async ({ canvasElement }) => {
    const el = canvasElement.querySelector('fb-skeleton') as HTMLElement;
    await expect(el.getBoundingClientRect().width).toBeLessThanOrEqual(120);
  },
});

/** Телефон: вид тот же (SPIN-17). */
export const Phone = meta.story({
  render: renderLoading,
  globals: { viewport: { value: 'phone' } },
});
