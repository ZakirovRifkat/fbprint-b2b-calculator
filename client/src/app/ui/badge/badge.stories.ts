import { expect } from 'storybook/test';
import preview from '../../../../.storybook/preview';
import { Badge } from './badge';

const TONES = ['neutral', 'dark', 'accent', 'good', 'warn', 'danger'] as const;

const meta = preview.meta({
  title: 'UI/Метка',
  component: Badge,
  args: {
    tone: 'neutral',
    kind: 'label',
    size: 'lg',
    appearance: 'soft',
    strong: undefined,
    dot: false,
    wrap: false,
  },
  argTypes: {
    tone: { control: 'select', options: TONES },
    kind: { control: 'inline-radio', options: ['label', 'count'] },
    size: { control: 'inline-radio', options: ['sm', 'md', 'lg'] },
    appearance: { control: 'inline-radio', options: ['soft', 'outline'] },
    strong: {
      control: 'select',
      options: ['auto', 'yes', 'no'],
      mapping: { auto: undefined, yes: true, no: false },
      labels: { auto: 'по тону', yes: 'жирный', no: 'средний' },
    },
  },
  render: (args) => ({
    props: args,
    template: `
      <fb-badge [tone]="tone" [kind]="kind" [size]="size" [appearance]="appearance"
        [strong]="strong" [dot]="dot" [wrap]="wrap">{{ kind === 'count' ? 12 : 'Метка' }}</fb-badge>
    `,
  }),
});

/** Метка с настройками на панели Controls. Метка — простой текст: без роли и вне порядка Tab. */
export const Default = meta.story({
  play: async ({ canvas, canvasElement }) => {
    await expect(canvas.getByText('Метка')).toBeVisible();
    const badge = canvasElement.querySelector('fb-badge') as HTMLElement;
    await expect(badge).not.toHaveAttribute('tabindex');
    await expect(badge).not.toHaveAttribute('role');
    await expect(badge).toHaveTextContent('Метка');
    await expect(getComputedStyle(badge).verticalAlign).toBe('baseline');
  },
});

/** Все тоны в трёх размерах: `sm` 2 × 8, `md` 4 × 8, `lg` 4 × 12 px. Подписи — примеры с сайта. */
export const Tones = meta.story({
  render: () => ({
    props: {
      rows: [
        { tone: 'neutral', text: 'Уже в списке' },
        { tone: 'dark', text: 'Администратор' },
        { tone: 'accent', text: 'Экстренный' },
        { tone: 'good', text: 'Отгружено' },
        { tone: 'warn', text: 'В работе' },
        { tone: 'danger', text: 'Нельзя добавить' },
      ],
    },
    template: `
      <div style="display:grid;grid-template-columns:repeat(4,auto);gap:var(--space-3) var(--space-6);align-items:baseline;justify-content:start">
        @for (row of rows; track row.tone) {
          <code style="font-size:var(--text-xs);color:var(--muted)">{{ row.tone }}</code>
          <fb-badge [tone]="row.tone" size="sm">{{ row.text }}</fb-badge>
          <fb-badge [tone]="row.tone" size="md">{{ row.text }}</fb-badge>
          <fb-badge [tone]="row.tone">{{ row.text }}</fb-badge>
        }
      </div>
    `,
  }),
  play: async ({ canvasElement }) => {
    const badges = Array.from(canvasElement.querySelectorAll<HTMLElement>('fb-badge'));
    await expect(badges).toHaveLength(18);
    const [sm, md, lg] = badges.map((b) => getComputedStyle(b));
    await expect(sm.padding).toBe('2px 8px');
    await expect(md.padding).toBe('4px 8px');
    await expect(lg.padding).toBe('4px 12px');
  },
});

/** Жирный шрифт — у любого тона. У `dark` включён по умолчанию. */
export const Strong = meta.story({
  render: () => ({
    template: `
      <div style="display:flex;flex-wrap:wrap;gap:var(--space-3);align-items:baseline">
        <fb-badge tone="dark">Версия 2</fb-badge>
        <fb-badge tone="good" strong>Пароль задан</fb-badge>
        <fb-badge tone="warn" strong>Новый</fb-badge>
        <fb-badge tone="dark" [strong]="false">Средний</fb-badge>
      </div>
    `,
  }),
  play: async ({ canvasElement }) => {
    const [dark, good, , plain] = Array.from(
      canvasElement.querySelectorAll<HTMLElement>('fb-badge'),
    );
    await expect(getComputedStyle(dark).fontWeight).toBe('600');
    await expect(getComputedStyle(good).fontWeight).toBe('600');
    await expect(getComputedStyle(plain).fontWeight).toBe('500');
  },
});

/**
 * Точка цвета текста и оформление `outline` — так собираются метки повтора в техтаблице.
 * Цвета взяты из токенов: на сайте там свои оттенки (#FFF1C7, #DFF2D0), здесь они чуть другие.
 */
export const DotAndOutline = meta.story({
  render: () => ({
    template: `
      <div style="display:flex;flex-wrap:wrap;gap:var(--space-3);align-items:baseline">
        <fb-badge tone="warn" dot strong>Новый</fb-badge>
        <fb-badge tone="good" dot strong>Повтор</fb-badge>
        <fb-badge tone="neutral" appearance="outline" dot strong>Не знаем</fb-badge>
        <fb-badge tone="danger" appearance="outline">Рамка</fb-badge>
      </div>
    `,
  }),
  play: async ({ canvasElement }) => {
    const badges = Array.from(canvasElement.querySelectorAll<HTMLElement>('fb-badge'));
    const dot = badges[0].querySelector('.fb-badge__dot') as HTMLElement;
    await expect(dot).toHaveAttribute('aria-hidden', 'true');
    await expect(dot.getBoundingClientRect().width).toBe(6);
    await expect(getComputedStyle(dot).backgroundColor).toBe(getComputedStyle(badges[0]).color);
    const outline = getComputedStyle(badges[2]);
    await expect(outline.backgroundColor).toBe('rgba(0, 0, 0, 0)');
    await expect(outline.boxShadow).toContain('inset');
  },
});

/** Счётчик: розовый круг 22 px на широком экране, растёт с числом, цифры одной ширины (TABS-08, 12). */
export const Count = meta.story({
  globals: { viewport: { value: 'desktop' } },
  render: () => ({
    template: `
      <div style="display:grid;gap:var(--space-4);justify-items:start">
        <div style="display:flex;gap:var(--space-3);align-items:baseline">
          <fb-badge kind="count">1</fb-badge>
          <fb-badge kind="count">12</fb-badge>
          <fb-badge kind="count">111</fb-badge>
          <fb-badge kind="count">1 280</fb-badge>
        </div>
        <span style="display:inline-flex;align-items:center;gap:var(--space-2);padding:var(--space-3) var(--space-6);border:var(--border);border-radius:var(--radius-pill);background:var(--white);font-weight:var(--weight-bold)">
          Вкладка
          <fb-badge kind="count">12<span class="visually-hidden"> всего</span></fb-badge>
        </span>
      </div>
    `,
  }),
  play: async ({ canvasElement }) => {
    const first = canvasElement.querySelector('fb-badge') as HTMLElement;
    await expect(getComputedStyle(first).fontVariantNumeric).toContain('tabular-nums');
    const { width, height } = first.getBoundingClientRect();
    await expect(height).toBe(22);
    await expect(width).toBeGreaterThanOrEqual(22);
  },
});

/** Длинный текст: по умолчанию в одну строку с многоточием, с `wrap` — переносится. */
export const LongText = meta.story({
  render: () => ({
    template: `
      <div style="display:grid;justify-items:start;gap:var(--space-3);width:200px;padding:var(--space-3);border:1px dashed var(--line-strong)">
        <fb-badge tone="warn">Очень длинный текст метки, который не влезает в строку</fb-badge>
        <fb-badge tone="warn" wrap>Очень длинный текст метки, который не влезает в строку</fb-badge>
      </div>
    `,
  }),
  play: async ({ canvasElement }) => {
    const [cut, wrapped] = Array.from(canvasElement.querySelectorAll('fb-badge')) as HTMLElement[];
    await expect(cut.getBoundingClientRect().width).toBeLessThanOrEqual(200);
    await expect(wrapped.getBoundingClientRect().height).toBeGreaterThan(
      cut.getBoundingClientRect().height,
    );
  },
});

/** Телефон: счётчик 18 px вместо 22 px (TABS-19). */
export const Phone = meta.story({
  globals: { viewport: { value: 'phone' } },
  render: () => ({
    template: `
      <div style="display:flex;flex-wrap:wrap;gap:var(--space-3);align-items:baseline">
        <fb-badge kind="count">12</fb-badge>
        <fb-badge tone="dark">Администратор</fb-badge>
        <fb-badge tone="good">Отгружено</fb-badge>
      </div>
    `,
  }),
  play: async ({ canvasElement }) => {
    const count = canvasElement.querySelector('fb-badge') as HTMLElement;
    await expect(count.getBoundingClientRect().height).toBe(18);
  },
});
