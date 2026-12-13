import { expect, fn, userEvent } from 'storybook/test';
import preview from '../../../../.storybook/preview';
import { SegmentedFilter, SegmentedFilterOption } from './segmented-filter';

/** Подписи — пример текста с сайта (фильтр заявок). */
const STATUS: SegmentedFilterOption[] = [
  { value: 'all', label: 'Все', count: 12 },
  { value: 'work', label: 'В работе', count: 3 },
  { value: 'done', label: 'Отгружены', count: 9 },
];

const GROUPS: SegmentedFilterOption[] = [
  { value: 'g1', label: 'Компания 1', count: 14 },
  { value: 'g2', label: 'Компания 2', count: 6 },
];

/** Телефон ли сейчас — та же граница, что `bp.phone` (720 px). */
function isPhone(): boolean {
  return window.matchMedia('(max-width: 720px)').matches;
}

function buttonsOf(root: Element): HTMLButtonElement[] {
  return Array.from(root.querySelectorAll('button'));
}

/** Шпионы для play. */
const singleChanged = fn();
const toggleChanged = fn();

const meta = preview.meta({
  title: 'UI/Фильтр-пилюли',
  component: SegmentedFilter,
  args: {
    label: 'Показать заявки',
    mode: 'single',
    size: 'md',
    value: 'all',
    selected: [],
    options: STATUS,
    phoneColumns: undefined,
  },
  argTypes: {
    mode: { control: 'inline-radio', options: ['single', 'toggle'] },
    size: { control: 'inline-radio', options: ['md', 'sm'] },
    value: { control: 'inline-radio', options: [null, 'all', 'work', 'done'] },
    phoneColumns: { control: { type: 'number', min: 1, max: 4 } },
  },
  render: (args) => ({
    props: { ...args, changed: fn() },
    template: `
      <fb-segmented-filter [label]="label" [mode]="mode" [size]="size" [options]="options"
        [phoneColumns]="phoneColumns" [(value)]="value" [(selected)]="selected"
        (changed)="changed($event)" />
    `,
  }),
});

/** Фильтр с настройками на панели Controls. */
export const Default = meta.story({
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('group', { name: 'Показать заявки' })).toBeVisible();
    await expect(canvas.getByRole('button', { name: 'Все 12' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await expect(canvas.getByRole('button', { name: 'В работе 3' })).toHaveAttribute(
      'aria-pressed',
      'false',
    );
  },
});

/**
 * «Одна из» (`single`): нажатая тёмная, число светлое (SEG-02). Нажатие выбирает и снимает выбор
 * с остальных; повторное — ничего не меняет и выход не вызывает (SEG-03). Фокус остаётся
 * на нажатой (SEG-10).
 */
export const Single = meta.story({
  globals: { viewport: { value: 'desktop' } },
  render: () => ({
    props: { options: STATUS, changed: singleChanged },
    template: `<fb-segmented-filter label="Показать заявки" [options]="options" value="all"
      (changed)="changed($event)" />`,
  }),
  play: async ({ canvas }) => {
    singleChanged.mockClear();
    const all = canvas.getByRole('button', { name: 'Все 12' });
    const work = canvas.getByRole('button', { name: 'В работе 3' });

    const pressed = getComputedStyle(all);
    await expect(pressed.backgroundColor).toBe('rgb(24, 17, 67)');
    await expect(pressed.borderRadius).toBe('999px');
    await expect(getComputedStyle(work).padding).toBe('12px 16px');
    const count = work.querySelector('.fb-segmented-filter__count') as HTMLElement;
    await expect(getComputedStyle(count).fontVariantNumeric).toContain('tabular-nums');

    await userEvent.click(work);
    await expect(work).toHaveAttribute('aria-pressed', 'true');
    await expect(all).toHaveAttribute('aria-pressed', 'false');
    await expect(work).toHaveFocus();
    await expect(singleChanged).toHaveBeenCalledOnce();
    await expect(singleChanged).toHaveBeenCalledWith({ value: 'work', pressed: true });

    await userEvent.click(work);
    await expect(work).toHaveAttribute('aria-pressed', 'true');
    await expect(singleChanged).toHaveBeenCalledOnce();
  },
});

/**
 * Клавиатура (SEG-15, OTBAR-12): каждая кнопка — своя остановка Tab, Enter и пробел нажимают,
 * стрелки ничего не делают.
 */
export const Keyboard = meta.story({
  render: () => ({
    props: { options: STATUS, changed: singleChanged },
    template: `<fb-segmented-filter label="Показать заявки" [options]="options" value="all"
      (changed)="changed($event)" />`,
  }),
  play: async ({ canvas }) => {
    singleChanged.mockClear();
    const [all, work, done] = canvas.getAllByRole('button');

    await userEvent.tab();
    await expect(all).toHaveFocus();
    await userEvent.tab();
    await expect(work).toHaveFocus();

    await userEvent.keyboard('{ArrowRight}');
    await expect(work).toHaveFocus();
    await expect(singleChanged).not.toHaveBeenCalled();

    await userEvent.keyboard('{Enter}');
    await expect(work).toHaveAttribute('aria-pressed', 'true');

    await userEvent.tab();
    await expect(done).toHaveFocus();
    await userEvent.keyboard(' ');
    await expect(done).toHaveAttribute('aria-pressed', 'true');
    await expect(work).toHaveAttribute('aria-pressed', 'false');
    await expect(singleChanged).toHaveBeenLastCalledWith({ value: 'done', pressed: true });
  },
});

/**
 * Переключатели (`toggle`, SEG-04): рядом с группой «одна из» — отдельный переключатель
 * без подписи группы (SEG-13), как «Без макета» у артикулов.
 */
export const Toggle = meta.story({
  render: () => ({
    props: {
      groups: [{ value: 'all', label: 'Все', count: 20 }, ...GROUPS],
      flags: [{ value: 'empty', label: 'Без макета', count: 4 }] satisfies SegmentedFilterOption[],
      changed: toggleChanged,
    },
    template: `
      <div style="display:flex;flex-wrap:wrap;gap:var(--space-2)">
        <fb-segmented-filter label="Компания" [options]="groups" value="all" />
        <fb-segmented-filter mode="toggle" [options]="flags" (changed)="changed($event)" />
      </div>
    `,
  }),
  play: async ({ canvas, canvasElement }) => {
    toggleChanged.mockClear();
    const flag = canvas.getByRole('button', { name: 'Без макета 4' });
    const toggleRow = canvasElement.querySelectorAll('fb-segmented-filter')[1];
    await expect(toggleRow).not.toHaveAttribute('role');
    await expect(flag).toHaveAttribute('aria-pressed', 'false');

    await userEvent.click(flag);
    await expect(flag).toHaveAttribute('aria-pressed', 'true');
    await expect(toggleChanged).toHaveBeenLastCalledWith({ value: 'empty', pressed: true });

    flag.focus();
    await userEvent.keyboard('{Enter}');
    await expect(flag).toHaveAttribute('aria-pressed', 'false');
    await expect(toggleChanged).toHaveBeenLastCalledWith({ value: 'empty', pressed: false });

    // Переключатель не трогает выбор в соседней группе.
    await expect(canvas.getByRole('button', { name: 'Все 20' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
  },
});

/** Несколько переключателей в одном ряду: каждый включается сам по себе. */
export const ToggleMany = meta.story({
  args: {
    mode: 'toggle',
    label: 'Показать',
    selected: ['b'],
    options: [
      { value: 'a', label: 'Пункт 1', count: 2 },
      { value: 'b', label: 'Пункт 2', count: 0 },
      { value: 'c', label: 'Пункт 3' },
    ],
  },
  play: async ({ canvas }) => {
    const one = canvas.getByRole('button', { name: 'Пункт 1 2' });
    const two = canvas.getByRole('button', { name: 'Пункт 2 0' });
    await expect(two).toHaveAttribute('aria-pressed', 'true');
    await userEvent.click(one);
    await expect(one).toHaveAttribute('aria-pressed', 'true');
    await expect(two).toHaveAttribute('aria-pressed', 'true');
  },
});

/** Размеры (SEG-12): `md` — 12 × 16 px, обычный кегль; `sm` — 8 × 16 px, мелкий кегль. */
export const Sizes = meta.story({
  globals: { viewport: { value: 'desktop' } },
  render: () => ({
    props: { status: STATUS, groups: GROUPS },
    template: `
      <div style="display:grid;gap:var(--space-4);justify-items:start">
        <fb-segmented-filter label="Размер md" [options]="status" value="all" />
        <fb-segmented-filter label="Размер sm" size="sm" [options]="groups" value="g1" />
      </div>
    `,
  }),
  play: async ({ canvasElement }) => {
    const [md, sm] = Array.from(canvasElement.querySelectorAll('fb-segmented-filter')).map((f) =>
      getComputedStyle(buttonsOf(f)[0]),
    );
    await expect(md.padding).toBe('12px 16px');
    await expect(md.fontSize).toBe('16px');
    await expect(sm.padding).toBe('8px 16px');
    await expect(sm.fontSize).toBe('14px');
  },
});

/** Выключенная кнопка: бледная, не нажимается. */
export const Disabled = meta.story({
  args: {
    options: [STATUS[0], { ...STATUS[1], disabled: true }, STATUS[2]],
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('button', { name: 'В работе 3' })).toBeDisabled();
  },
});

/** Без чисел и с нулём: число не задано — его нет; ноль показывается как «0» (SEG-05). */
export const Counts = meta.story({
  args: {
    options: [
      { value: 'all', label: 'Все', count: 0 },
      { value: 'work', label: 'В работе', count: 0 },
      { value: 'done', label: 'Без числа' },
    ],
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('button', { name: 'В работе 0' })).toBeVisible();
    const plain = canvas.getByRole('button', { name: 'Без числа' });
    await expect(plain.querySelector('.fb-segmented-filter__count')).toBeNull();
  },
});

/** Длинные подписи переносятся внутри пилюли, ряд переносится на новые строки. */
export const LongText = meta.story({
  render: () => ({
    props: {
      options: [
        { value: 'a', label: 'Очень длинное название компании, которое не влезает', count: 128 },
        { value: 'b', label: 'Коротко', count: 1 },
      ] satisfies SegmentedFilterOption[],
    },
    template: `
      <div style="width:280px;padding:var(--space-3);border:1px dashed var(--line-strong)">
        <fb-segmented-filter label="Компания" [options]="options" value="a" />
      </div>
    `,
  }),
  play: async ({ canvasElement }) => {
    for (const button of buttonsOf(canvasElement)) {
      await expect(button.getBoundingClientRect().width).toBeLessThanOrEqual(256);
    }
  },
});

/**
 * Телефон, 375 px (SEG-17–19): `md` — три равные колонки во всю ширину, мелкий кегль, отступы
 * по бокам 8 px; `sm` — две колонки; одиночный переключатель — во всю ширину.
 * Высота кнопок не меньше 44 px.
 */
export const Phone = meta.story({
  globals: { viewport: { value: 'phone' } },
  render: () => ({
    props: {
      status: STATUS,
      groups: GROUPS,
      flags: [{ value: 'empty', label: 'Без макета', count: 4 }] satisfies SegmentedFilterOption[],
    },
    template: `
      <div style="display:grid;gap:var(--space-4)">
        <fb-segmented-filter label="Показать заявки" [options]="status" value="all" />
        <fb-segmented-filter label="Компания" size="sm" [options]="groups" value="g1" />
        <fb-segmented-filter mode="toggle" [options]="flags" />
      </div>
    `,
  }),
  play: async ({ canvasElement }) => {
    await expect(isPhone()).toBe(true);
    const [md, sm, single] = Array.from(
      canvasElement.querySelectorAll<HTMLElement>('fb-segmented-filter'),
    );
    const rowWidth = md.getBoundingClientRect().width;
    const mdButtons = buttonsOf(md);
    const widths = mdButtons.map((b) => Math.round(b.getBoundingClientRect().width));
    await expect(new Set(widths).size).toBe(1);
    await expect(mdButtons[0].getBoundingClientRect().top).toBe(
      mdButtons[2].getBoundingClientRect().top,
    );
    const style = getComputedStyle(mdButtons[0]);
    await expect(style.fontSize).toBe('14px');
    await expect(style.paddingLeft).toBe('8px');
    await expect(style.justifyContent).toBe('center');

    const smButtons = buttonsOf(sm);
    await expect(Math.round(smButtons[0].getBoundingClientRect().width)).toBe(
      Math.round(smButtons[1].getBoundingClientRect().width),
    );
    await expect(Math.round(buttonsOf(single)[0].getBoundingClientRect().width)).toBe(
      Math.round(rowWidth),
    );
    for (const button of buttonsOf(canvasElement)) {
      await expect(button.getBoundingClientRect().height).toBeGreaterThanOrEqual(44);
    }
  },
});
