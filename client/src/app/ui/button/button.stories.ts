import { expect, fn, userEvent } from 'storybook/test';
import preview from '../../../../.storybook/preview';
import { Icon } from '../icon/icon';
import { Button } from './button';

const VARIANTS = [
  'accent',
  'danger',
  'dark',
  'light',
  'secondary',
  'outline',
  'text',
  'text-danger',
] as const;

const meta = preview.meta({
  title: 'UI/Кнопка',
  component: Button,
  args: {
    variant: 'accent',
    size: undefined,
    shape: 'default',
    block: false,
    disabled: false,
    loading: false,
    type: 'button',
  },
  argTypes: {
    variant: { control: 'select', options: VARIANTS },
    size: { control: 'inline-radio', options: [undefined, 'lg', 'md', 'sm'] },
    shape: { control: 'inline-radio', options: ['default', 'pill'] },
    type: { control: 'inline-radio', options: ['button', 'submit', 'reset'] },
  },
  render: (args) => ({
    props: { ...args, clicked: fn() },
    template: `
      <button fbButton [variant]="variant" [size]="size" [shape]="shape" [block]="block"
        [disabled]="disabled" [loading]="loading" [type]="type" (click)="clicked()">Отправить</button>
    `,
  }),
});

/** Кнопка с настройками на панели Controls. */
export const Default = meta.story({
  play: async ({ canvas, args }) => {
    const button = canvas.getByRole('button', { name: 'Отправить' });
    await expect(button).toHaveAttribute('type', 'button');
    await expect(button).toBeEnabled();
    void args;
  },
});

/** Все виды. `light` показана на тёмном фоне — так она стоит на билете цены. */
export const Variants = meta.story({
  render: () => ({
    props: { variants: VARIANTS },
    template: `
      <div style="display:grid;gap:var(--space-4);max-width:360px">
        @for (v of variants; track v) {
          <div [style.background]="v === 'light' ? 'var(--ink)' : null"
               [style.padding]="v === 'light' ? 'var(--space-4)' : null"
               style="border-radius:var(--radius)">
            <button fbButton [variant]="v">Вид {{ v }}</button>
          </div>
        }
      </div>
    `,
  }),
});

/** Высота: `lg` 48 px, `md` 44 px, `sm` по строке. */
export const Sizes = meta.story({
  render: () => ({
    template: `
      <div style="display:flex;gap:var(--space-4);align-items:center;flex-wrap:wrap">
        <button fbButton variant="secondary" size="lg">lg — 48 px</button>
        <button fbButton variant="secondary" size="md">md — 44 px</button>
        <button fbButton variant="secondary" size="sm">sm — по строке</button>
      </div>
    `,
  }),
});

/** С иконкой: «Добавить артикул» (пилюля), «Скачать Excel», «Выбрать файл». */
export const WithIcon = meta.story({
  render: () => ({
    moduleMetadata: { imports: [Icon] },
    template: `
      <div style="display:flex;gap:var(--space-4);align-items:center;flex-wrap:wrap">
        <button fbButton variant="accent" shape="pill" size="md"><fb-icon name="plus" />Добавить артикул</button>
        <button fbButton variant="secondary"><fb-icon name="download" />Скачать Excel</button>
        <button fbButton variant="outline"><fb-icon name="upload" />Выбрать файл</button>
      </div>
    `,
  }),
});

/** Выключена: бледная, не нажимается. */
export const Disabled = meta.story({
  args: { disabled: true },
  play: async ({ canvas }) => {
    const button = canvas.getByRole('button', { name: 'Отправить' });
    await expect(button).toBeDisabled();
  },
});

/** Ждём ответ: кружок, `aria-busy`, кнопка не бледнеет и не нажимается. */
export const Loading = meta.story({
  render: () => ({
    props: { clicked: fn() },
    template: `
      <div style="display:grid;gap:var(--space-4);max-width:360px">
        <button fbButton variant="accent" loading (click)="clicked()">Сохраняем…</button>
        <button fbButton variant="secondary" loading>Загружаем…</button>
      </div>
    `,
  }),
  play: async ({ canvas }) => {
    const button = canvas.getByRole('button', { name: 'Сохраняем…' });
    await expect(button).toHaveAttribute('aria-busy', 'true');
    await expect(button).toBeDisabled();
    await expect(getComputedStyle(button).opacity).toBe('1');
  },
});

/** Ссылка с видом кнопки («Перейти к расчёту»). Выключенная ссылка уходит из порядка Tab. */
export const AsLink = meta.story({
  render: () => ({
    template: `
      <div style="display:flex;gap:var(--space-4);align-items:center">
        <a fbButton variant="dark" href="#calc">Перейти к расчёту</a>
        <a fbButton variant="dark" href="#calc" disabled>Выключенная ссылка</a>
      </div>
    `,
  }),
  play: async ({ canvas }) => {
    const off = canvas.getByRole('link', { name: 'Выключенная ссылка' });
    await expect(off).toHaveAttribute('aria-disabled', 'true');
    await expect(off).toHaveAttribute('tabindex', '-1');
  },
});

/** Клик доходит до обработчика, фокус с клавиатуры виден. */
export const Interaction = meta.story({
  render: (args) => ({
    props: { ...args },
    template: `<button fbButton variant="accent" (click)="onClick()">Войти</button>`,
  }),
  args: { onClick: fn() } as never,
  play: async ({ canvas, args }) => {
    await userEvent.tab();
    const button = canvas.getByRole('button', { name: 'Войти' });
    await expect(button).toHaveFocus();
    await userEvent.keyboard('{Enter}');
    await expect(
      (args as unknown as { onClick: ReturnType<typeof fn> }).onClick,
    ).toHaveBeenCalledOnce();
  },
});

/** На всю ширину — так основные кнопки стоят в окнах и на телефоне. */
export const Block = meta.story({
  args: { block: true },
  globals: { viewport: { value: 'phone' } },
});
