import { expect } from 'storybook/test';
import preview from '../../../../.storybook/preview';
import { StatusDot } from './status-dot';

const TONES = ['neutral', 'good', 'info', 'attention', 'warn', 'danger'] as const;

const TONE_TOKEN: Record<(typeof TONES)[number], string> = {
  neutral: '--muted',
  good: '--good',
  info: '--cyan',
  attention: '--yellow',
  warn: '--warn',
  danger: '--danger',
};

/** Цвет токена так, как его считает браузер: для сравнения с цветом точки. */
function tokenColor(root: HTMLElement, token: string): string {
  const probe = document.createElement('span');
  probe.style.background = `var(${token})`;
  root.append(probe);
  const color = getComputedStyle(probe).backgroundColor;
  probe.remove();
  return color;
}

function dots(root: HTMLElement): HTMLElement[] {
  return Array.from(root.querySelectorAll<HTMLElement>('.fb-status-dot__dot'));
}

const meta = preview.meta({
  title: 'UI/Точка статуса',
  component: StatusDot,
  args: {
    tone: 'good',
    pulse: false,
    label: '',
  },
  argTypes: {
    tone: { control: 'inline-radio', options: TONES },
  },
  render: (args) => ({
    props: args,
    template: `<fb-status-dot [tone]="tone" [pulse]="pulse" [label]="label">Обновлено в 18:05</fb-status-dot>`,
  }),
});

/** Точка с настройками на панели Controls. */
export const Default = meta.story({
  play: async ({ canvas, canvasElement }) => {
    const [dot] = dots(canvasElement);
    await expect(dot).toHaveAttribute('aria-hidden', 'true');
    await expect(dot.getBoundingClientRect().width).toBe(8);
    await expect(canvas.getByText('Обновлено в 18:05')).toBeVisible();
  },
});

/** Все тоны. Цвет точки берётся из своего токена. */
export const Tones = meta.story({
  render: () => ({
    props: { tones: TONES },
    template: `
      <div style="display:grid;gap:var(--space-3);color:var(--muted);font-size:var(--text-sm)">
        @for (t of tones; track t) {
          <fb-status-dot [tone]="t">{{ t }}</fb-status-dot>
        }
      </div>
    `,
  }),
  play: async ({ canvasElement }) => {
    const all = dots(canvasElement);
    for (const [i, tone] of TONES.entries()) {
      await expect(getComputedStyle(all[i]).backgroundColor).toBe(
        tokenColor(canvasElement, TONE_TOKEN[tone]),
      );
    }
  },
});

/** Как собирается статус в шапке сайта: подпись серая, мелкая — её задаёт обёртка. */
export const SiteHeader = meta.story({
  render: () => ({
    template: `
      <div style="display:grid;gap:var(--space-3);color:var(--muted);font-size:var(--text-sm)">
        <fb-status-dot tone="good">Обновлено в 18:05</fb-status-dot>
        <fb-status-dot tone="attention" pulse>Обновляем данные…</fb-status-dot>
        <fb-status-dot tone="info">Демо-режим</fb-status-dot>
        <fb-status-dot tone="attention">Нужен пароль</fb-status-dot>
        <fb-status-dot tone="danger">Не обновлено · данные от 18:05</fb-status-dot>
      </div>
    `,
  }),
  play: async ({ canvasElement }) => {
    const hosts = canvasElement.querySelectorAll('fb-status-dot');
    await expect(hosts[1]).toHaveClass('fb-status-dot--pulse');
    await expect(hosts[3]).not.toHaveClass('fb-status-dot--pulse');
  },
});

/** Как собирается строка в списке макетов: отступ меньше, подпись может быть ссылкой. */
export const SiteList = meta.story({
  render: () => ({
    template: `
      <div style="display:grid;gap:var(--space-2);font-size:var(--text-sm);--fb-status-dot-gap:var(--space-2)">
        <fb-status-dot>Ещё не собрано</fb-status-dot>
        <fb-status-dot tone="attention" pulse>Собираем…</fb-status-dot>
        <fb-status-dot tone="good"><a href="#folder">Открыть папку</a></fb-status-dot>
        <fb-status-dot tone="warn" style="color:var(--warn)">Собрано не всё</fb-status-dot>
        <fb-status-dot tone="danger" style="color:var(--danger)">Не удалось собрать</fb-status-dot>
      </div>
    `,
  }),
  play: async ({ canvas, canvasElement }) => {
    await expect(canvas.getByRole('link', { name: 'Открыть папку' })).toBeVisible();
    const host = canvasElement.querySelector('fb-status-dot') as HTMLElement;
    await expect(host).toHaveClass('fb-status-dot--neutral');
    await expect(getComputedStyle(host).columnGap).toBe('8px');
  },
});

/** Пульс — у любого тона. При «уменьшить движение» в системе точка стоит (DSTAT-12). */
export const Pulse = meta.story({
  args: { tone: 'attention', pulse: true },
  play: async ({ canvasElement }) => {
    const [dot] = dots(canvasElement);
    const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const animation = getComputedStyle(dot).animationName;
    await expect(reduced ? animation === 'none' : animation !== 'none').toBe(true);
  },
});

/** Без пульса анимации нет. */
export const NoPulse = meta.story({
  args: { tone: 'attention', pulse: false },
  play: async ({ canvasElement }) => {
    const [dot] = dots(canvasElement);
    await expect(getComputedStyle(dot).animationName).toBe('none');
  },
});

/** Ошибка: красная точка. */
export const ErrorState = meta.story({
  args: { tone: 'danger' },
  play: async ({ canvasElement }) => {
    const [dot] = dots(canvasElement);
    await expect(getComputedStyle(dot).backgroundColor).toBe(tokenColor(canvasElement, '--danger'));
  },
});

/** Подпись только для диктора: на экране одна точка, диктор читает текст. */
export const ScreenReaderOnly = meta.story({
  render: () => ({
    template: `<fb-status-dot tone="good" label="Обновлено в 18:05" />`,
  }),
  play: async ({ canvasElement }) => {
    const hidden = canvasElement.querySelector('.visually-hidden') as HTMLElement;
    await expect(hidden).toHaveTextContent('Обновлено в 18:05');
    await expect(hidden.getBoundingClientRect().width).toBeLessThanOrEqual(1);
  },
});

/** Длинная подпись переносится, точка стоит по центру высоты подписи, как на сайте. */
export const LongText = meta.story({
  render: () => ({
    template: `
      <div style="width:210px;color:var(--muted);font-size:var(--text-xs)">
        <fb-status-dot tone="danger">Не обновлено · данные от 18:05, повторим через минуту</fb-status-dot>
      </div>
    `,
  }),
  play: async ({ canvasElement }) => {
    const host = canvasElement.querySelector('fb-status-dot') as HTMLElement;
    const [dot] = dots(canvasElement);
    await expect(host.getBoundingClientRect().width).toBeLessThanOrEqual(210);
    await expect(host.getBoundingClientRect().height).toBeGreaterThan(20);
    await expect(dot.getBoundingClientRect().width).toBe(8);
  },
});

/** Телефон: шрифт подписи задаёт обёртка (`--text-xs`, DSTAT-14). */
export const Phone = meta.story({
  globals: { viewport: { value: 'phone' } },
  render: () => ({
    template: `
      <div style="display:flex;justify-content:flex-end;color:var(--muted);font-size:var(--text-xs)">
        <fb-status-dot tone="good">Обновлено в 18:05</fb-status-dot>
      </div>
    `,
  }),
  play: async ({ canvas, canvasElement }) => {
    await expect(canvas.getByText('Обновлено в 18:05')).toBeVisible();
    await expect(dots(canvasElement)[0].getBoundingClientRect().width).toBe(8);
  },
});
