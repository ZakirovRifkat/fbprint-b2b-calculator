import { moduleMetadata } from '@storybook/angular-vite';
import { expect, fn, userEvent } from 'storybook/test';
import preview from '../../../../.storybook/preview';
import { Icon } from '../icon/icon';
import { IconButton } from './icon-button';

const VARIANTS = ['outline', 'outline-danger', 'ghost-danger', 'ghost', 'on-ink'] as const;

/** Иконка по смыслу вида: корзина у опасных, крестик у закрытия. */
const ICON_OF: Record<(typeof VARIANTS)[number], string> = {
  outline: 'x',
  'outline-danger': 'trash',
  'ghost-danger': 'trash',
  ghost: 'x',
  'on-ink': 'x',
};

/** Пункт «по виду» на панели Controls — вход не задан, берётся значение вида. */
const BY_VARIANT = 'по виду';

/** Шпионы для play: отдаются в шаблон через props, поэтому приведения типов не нужны. */
const clicked = fn();
const keyboardClicked = fn();

/** Телефон ли сейчас — та же граница, что `bp.phone` (720 px). */
function isPhone(): boolean {
  return window.matchMedia('(max-width: 720px)').matches;
}

function widthOf(canvasElement: HTMLElement, label: string): number {
  const button = canvasElement.querySelector(`[aria-label="${label}"]`) as HTMLElement;
  return button.getBoundingClientRect().width;
}

const meta = preview.meta({
  title: 'UI/Кнопка-иконка',
  component: IconButton,
  decorators: [moduleMetadata({ imports: [Icon] })],
  args: {
    ariaLabel: 'Удалить пункт 1',
    hint: 'Удалить пункт',
    variant: 'outline-danger',
    size: undefined,
    shape: undefined,
    iconSize: undefined,
    growOnPhone: false,
    disabled: false,
    loading: false,
    type: 'button',
  },
  argTypes: {
    variant: { control: 'select', options: VARIANTS },
    size: {
      control: 'inline-radio',
      options: [BY_VARIANT, 'sm', 'md', 'lg'],
      mapping: { [BY_VARIANT]: undefined },
    },
    shape: {
      control: 'inline-radio',
      options: [BY_VARIANT, 'round', 'square'],
      mapping: { [BY_VARIANT]: undefined },
    },
    iconSize: {
      control: 'inline-radio',
      options: [BY_VARIANT, 'sm', 'md', 'lg'],
      mapping: { [BY_VARIANT]: undefined },
    },
    type: { control: 'inline-radio', options: ['button', 'submit', 'reset'] },
  },
  render: (args) => ({
    props: { ...args, clicked },
    template: `
      <div [style.background]="variant === 'on-ink' ? 'var(--ink)' : null"
           style="display:inline-block;padding:var(--space-4);border-radius:var(--radius)">
        <button fbIconButton [ariaLabel]="ariaLabel" [hint]="hint" [variant]="variant" [size]="size"
          [shape]="shape" [iconSize]="iconSize" [growOnPhone]="growOnPhone" [disabled]="disabled"
          [loading]="loading" [type]="type" (click)="clicked()"><fb-icon name="trash" /></button>
      </div>
    `,
  }),
});

/** Кнопка с настройками на панели Controls. */
export const Default = meta.story({
  play: async ({ canvas }) => {
    const button = canvas.getByRole('button', { name: 'Удалить пункт 1' });
    await expect(button).toHaveAttribute('type', 'button');
    await expect(button).toHaveAttribute('title', 'Удалить пункт');
    await expect(button).toBeEnabled();
  },
});

/** Все виды с размером и формой по умолчанию. `on-ink` — на тёмном фоне, как на уведомлении. */
export const Variants = meta.story({
  render: () => ({
    props: { variants: VARIANTS, iconOf: ICON_OF },
    template: `
      <div style="display:flex;gap:var(--space-4);align-items:center;flex-wrap:wrap">
        @for (v of variants; track v) {
          <div [style.background]="v === 'on-ink' ? 'var(--ink)' : null"
               style="display:grid;justify-items:center;gap:var(--space-2);padding:var(--space-3);border-radius:var(--radius)">
            <button fbIconButton [variant]="v" [ariaLabel]="'Вид ' + v"><fb-icon [name]="iconOf[v]" /></button>
            <span [style.color]="v === 'on-ink' ? 'var(--white)' : 'var(--muted)'"
                  style="font-size:var(--text-xs)">{{ v }}</span>
          </div>
        }
      </div>
    `,
  }),
});

/**
 * Размеры на широком экране: `sm` 30 px, `md` 40 px, `lg` 44 px.
 * Если окно уже 720 px, `sm` по правилу телефона — 44 px; play это учитывает.
 */
export const Sizes = meta.story({
  render: () => ({
    template: `
      <div style="display:flex;gap:var(--space-4);align-items:center">
        <button fbIconButton variant="ghost-danger" size="sm" shape="round" ariaLabel="Маленькая">
          <fb-icon name="x" />
        </button>
        <button fbIconButton variant="outline" size="md" ariaLabel="Средняя"><fb-icon name="x" /></button>
        <button fbIconButton variant="outline" size="lg" ariaLabel="Крупная"><fb-icon name="x" /></button>
      </div>
    `,
  }),
  play: async ({ canvasElement }) => {
    await expect(widthOf(canvasElement, 'Маленькая')).toBe(isPhone() ? 44 : 30);
    await expect(widthOf(canvasElement, 'Средняя')).toBe(40);
    await expect(widthOf(canvasElement, 'Крупная')).toBe(44);
  },
});

/** Форма: круг и квадрат с радиусом 12 px. */
export const Shapes = meta.story({
  render: () => ({
    template: `
      <div style="display:flex;gap:var(--space-4);align-items:center">
        <button fbIconButton variant="outline" shape="round" ariaLabel="Круг"><fb-icon name="plus" /></button>
        <button fbIconButton variant="outline" shape="square" ariaLabel="Квадрат"><fb-icon name="plus" /></button>
      </div>
    `,
  }),
});

/**
 * Удаление и закрытие, как они стоят на сайте: крестик строки, корзина карточки,
 * очистка списка, крестик окна, крестик уведомления.
 */
export const SiteExamples = meta.story({
  render: () => ({
    template: `
      <div style="display:flex;gap:var(--space-4);align-items:center;flex-wrap:wrap">
        <button fbIconButton variant="ghost-danger" size="sm" shape="round"
          ariaLabel="Удалить пункт 1" hint="Удалить пункт"><fb-icon name="x" /></button>
        <button fbIconButton variant="ghost-danger"
          ariaLabel="Удалить пункт 2" hint="Удалить пункт"><fb-icon name="trash" /></button>
        <button fbIconButton variant="outline-danger" growOnPhone ariaLabel="Очистить список" hint="Очистить список">
          <fb-icon name="trash" />
        </button>
        <button fbIconButton variant="ghost" ariaLabel="Закрыть окно"><fb-icon name="x" /></button>
        <span style="display:inline-flex;padding:var(--space-2);background:var(--ink);border-radius:var(--radius)">
          <button fbIconButton variant="on-ink" ariaLabel="Закрыть уведомление"><fb-icon name="x" /></button>
        </span>
      </div>
    `,
  }),
});

/** Выключена: бледная (`--disabled-opacity`), не нажимается, наведения нет. */
export const Disabled = meta.story({
  args: { disabled: true },
  play: async ({ canvas }) => {
    clicked.mockClear();
    const button = canvas.getByRole('button', { name: 'Удалить пункт 1' });
    await expect(button).toBeDisabled();
    button.click();
    await expect(clicked).not.toHaveBeenCalled();
    const token = getComputedStyle(document.documentElement).getPropertyValue('--disabled-opacity');
    await expect(Number(getComputedStyle(button).opacity)).toBe(Number(token));
  },
});

/** Ждём ответ: вместо иконки кружок, `aria-busy`, курсор «ожидание», кнопка не бледнеет. */
export const Loading = meta.story({
  args: { loading: true, ariaLabel: 'Удаляем пункт 1', hint: 'Удаляем…' },
  play: async ({ canvas }) => {
    const button = canvas.getByRole('button', { name: 'Удаляем пункт 1' });
    await expect(button).toHaveAttribute('aria-busy', 'true');
    await expect(button).toBeDisabled();
    await expect(button.querySelector('.fb-icon-button__spinner')).not.toBeNull();
    await expect(getComputedStyle(button).cursor).toBe('wait');
    await expect(getComputedStyle(button).opacity).toBe('1');
  },
});

/** Длинная подпись и подсказка не меняют размер кнопки: текст только в `aria-label` и `title`. */
export const LongLabel = meta.story({
  args: {
    ariaLabel: 'Удалить пункт 1 с очень длинным названием, которое не помещается в одну строку',
    hint: 'Удалить пункт с очень длинным названием, которое не помещается в одну строку',
  },
  play: async ({ canvasElement }) => {
    const button = canvasElement.querySelector('button') as HTMLButtonElement;
    await expect(button.getBoundingClientRect().width).toBe(40);
  },
});

/** Клавиатура: Tab ставит фокус, Enter и Space нажимают. */
export const Interaction = meta.story({
  render: () => ({
    props: { keyboardClicked },
    template: `
      <button fbIconButton variant="ghost" ariaLabel="Закрыть окно" (click)="keyboardClicked()">
        <fb-icon name="x" />
      </button>
    `,
  }),
  play: async ({ canvas }) => {
    keyboardClicked.mockClear();
    await userEvent.tab();
    const button = canvas.getByRole('button', { name: 'Закрыть окно' });
    await expect(button).toHaveFocus();
    await userEvent.keyboard('{Enter}');
    await userEvent.keyboard(' ');
    await expect(keyboardClicked).toHaveBeenCalledTimes(2);
  },
});

/** На тёмном фоне рамка фокуса с клавиатуры белая (BTN-02). */
export const OnInkFocus = meta.story({
  render: () => ({
    template: `
      <div style="display:inline-flex;padding:var(--space-4);background:var(--ink);border-radius:var(--radius)">
        <button fbIconButton variant="on-ink" ariaLabel="Закрыть уведомление"><fb-icon name="x" /></button>
      </div>
    `,
  }),
  play: async ({ canvas }) => {
    await userEvent.tab();
    const button = canvas.getByRole('button', { name: 'Закрыть уведомление' });
    await expect(button).toHaveFocus();
    await expect(getComputedStyle(button).outlineColor).toBe('rgb(255, 255, 255)');
  },
});

/**
 * Телефон: маленький крестик всегда растёт до 44 px (BTN-31). Средняя растёт до 44 px
 * только с `growOnPhone` («Очистить», BTN-32), без флага остаётся 40 px («Сменить»).
 */
export const Phone = meta.story({
  globals: { viewport: { value: 'phone' } },
  render: () => ({
    template: `
      <div style="display:flex;gap:var(--space-4);align-items:center">
        <button fbIconButton variant="ghost-danger" size="sm" shape="round" ariaLabel="Удалить пункт 1">
          <fb-icon name="x" />
        </button>
        <button fbIconButton variant="outline-danger" growOnPhone ariaLabel="Очистить список">
          <fb-icon name="trash" />
        </button>
        <button fbIconButton variant="outline" ariaLabel="Сменить"><fb-icon name="x" /></button>
      </div>
    `,
  }),
  play: async ({ canvasElement }) => {
    const phone = isPhone();
    await expect(widthOf(canvasElement, 'Удалить пункт 1')).toBe(phone ? 44 : 30);
    await expect(widthOf(canvasElement, 'Очистить список')).toBe(phone ? 44 : 40);
    await expect(widthOf(canvasElement, 'Сменить')).toBe(40);
  },
});
