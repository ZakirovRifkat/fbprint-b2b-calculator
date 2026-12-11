import { computed, signal } from '@angular/core';
import { FormControl, FormsModule, ReactiveFormsModule, Validators } from '@angular/forms';
import { expect, fn, userEvent, waitFor } from 'storybook/test';
import preview from '../../../../.storybook/preview';
import { Checkbox } from './checkbox';

/** Раскладка подписи в историях: флажок слева, текст справа, перенос под текстом. */
const LABEL =
  'display:flex;align-items:flex-start;gap:var(--space-3);cursor:pointer;max-width:360px';
/** Флажок по первой строке текста (высота строки 16 × 1,45 ≈ 23 px). */
const BOX = 'margin-top:var(--space-0-5)';

/**
 * Значение свойства из правила «ошибка при наведении», которое применимо к элементу.
 * Настоящий `:hover` в тесте не включить: `userEvent.hover` шлёт события, а не двигает указатель.
 * Поэтому проверяем само правило: оно есть, подходит элементу с ошибкой и красит в `--danger`.
 * Его вес выше правила наведения (`:hover:not(:disabled)` + атрибут ошибки).
 */
function hoverErrorValue(el: Element, prop: string): string {
  for (const sheet of Array.from(document.styleSheets)) {
    for (const rule of Array.from(sheet.cssRules)) {
      if (
        rule instanceof CSSStyleRule &&
        rule.selectorText.includes('aria-invalid') &&
        rule.selectorText.includes(':hover') &&
        el.matches(rule.selectorText.replace(/:hover/g, ''))
      ) {
        return rule.style.getPropertyValue(prop);
      }
    }
  }
  return '';
}

const meta = preview.meta({
  title: 'UI/Флажок',
  component: Checkbox,
  args: {
    checked: true,
    size: 'md',
    indeterminate: false,
    disabled: false,
    invalid: false,
    label: 'Круглая',
    changed: fn(),
  } as never,
  argTypes: {
    checked: { control: 'boolean', description: 'Родное свойство `checked`.' },
    disabled: { control: 'boolean', description: 'Родное свойство `disabled`.' },
    size: { control: 'inline-radio', options: ['md', 'lg'] },
    label: { control: 'text', description: 'Текст подписи `<label>` (не вход компонента).' },
    changed: { description: 'Родное событие `(change)`: новое значение `checked`.' },
  } as never,
  render: (args) => ({
    props: { ...args },
    moduleMetadata: { imports: [Checkbox] },
    template: `
      <label style="${LABEL}">
        <input type="checkbox" fbCheckbox style="${BOX}" [size]="size" [checked]="checked"
          [indeterminate]="indeterminate" [disabled]="disabled" [invalid]="invalid"
          (change)="changed($any($event.target).checked)" />
        <span>{{ label }}</span>
      </label>
    `,
  }),
});

/** Флажок с подписью. Настройки — на панели Controls. */
export const Default = meta.story({
  play: async ({ canvas, args }) => {
    const changed = (args as unknown as { changed: ReturnType<typeof fn> }).changed;
    const box = canvas.getByRole('checkbox', { name: 'Круглая' });
    await expect(box).toBeChecked();
    await expect(box).not.toHaveAttribute('aria-invalid');
    await userEvent.click(box);
    await expect(box).not.toBeChecked();
    await expect(changed).toHaveBeenLastCalledWith(false);
    await userEvent.click(box);
    await expect(changed).toHaveBeenLastCalledWith(true);
  },
});

/** Размеры: `md` 18 px — обычный, `lg` 20 px — крупный («Сохранить пароль на этом устройстве»). */
export const Sizes = meta.story({
  render: () => ({
    moduleMetadata: { imports: [Checkbox] },
    template: `
      <div style="display:grid;gap:var(--space-3)">
        <label style="${LABEL}"><input type="checkbox" fbCheckbox style="${BOX}" checked /> md — 18 px</label>
        <label style="${LABEL};align-items:center;gap:var(--space-3)">
          <input type="checkbox" fbCheckbox size="lg" checked /> Сохранить пароль на этом устройстве
        </label>
      </div>
    `,
  }),
  play: async ({ canvas }) => {
    const md = canvas.getByRole('checkbox', { name: 'md — 18 px' });
    const lg = canvas.getByRole('checkbox', { name: 'Сохранить пароль на этом устройстве' });
    await expect(md.getBoundingClientRect().width).toBe(18);
    await expect(lg.getBoundingClientRect().width).toBe(20);
  },
});

/** Все состояния рядом: снят, выбран, неопределённое, выключен, ошибка. */
export const States = meta.story({
  render: () => ({
    moduleMetadata: { imports: [Checkbox] },
    template: `
      <div style="display:grid;gap:var(--space-3)">
        <label style="${LABEL}"><input type="checkbox" fbCheckbox style="${BOX}" /> Не выбран</label>
        <label style="${LABEL}"><input type="checkbox" fbCheckbox style="${BOX}" checked /> Выбран</label>
        <label style="${LABEL}"><input type="checkbox" fbCheckbox style="${BOX}" indeterminate /> Выбрано не всё</label>
        <label style="${LABEL}"><input type="checkbox" fbCheckbox style="${BOX}" disabled /> Выключен</label>
        <label style="${LABEL}"><input type="checkbox" fbCheckbox style="${BOX}" checked disabled /> Выключен, выбран</label>
        <label style="${LABEL}"><input type="checkbox" fbCheckbox style="${BOX}" invalid /> Ошибка</label>
        <label style="${LABEL}"><input type="checkbox" fbCheckbox style="${BOX}" checked invalid /> Ошибка, выбран</label>
      </div>
    `,
  }),
  play: async ({ canvas }) => {
    const mixed = canvas.getByRole('checkbox', { name: 'Выбрано не всё' });
    await expect(mixed).toBePartiallyChecked();
    await expect(canvas.getByRole('checkbox', { name: 'Выключен' })).toBeDisabled();
    await expect(canvas.getByRole('checkbox', { name: 'Ошибка' })).toHaveAttribute(
      'aria-invalid',
      'true',
    );
    await expect(canvas.getByRole('checkbox', { name: 'Не выбран' })).not.toHaveAttribute(
      'aria-invalid',
    );
    // Выбранный — фон --ink.
    const on = canvas.getByRole('checkbox', { name: 'Выбран' });
    await expect(getComputedStyle(on).backgroundColor).toBe('rgb(24, 17, 67)');
    // Галочка и минус — иконки Taiga маской; файлы отдаются.
    const check = getComputedStyle(on, '::before').maskImage;
    const minus = getComputedStyle(mixed, '::before').maskImage;
    await expect(check).toContain('check.svg');
    await expect(minus).toContain('minus.svg');
    for (const mask of [check, minus]) {
      const url = /url\("?([^")]+)"?\)/.exec(mask)?.[1] ?? '';
      await expect((await fetch(url)).ok).toBe(true);
    }
  },
});

/** Выключен: бледный, не нажимается. */
export const Disabled = meta.story({
  args: { disabled: true } as never,
  play: async ({ canvas }) => {
    const box = canvas.getByRole('checkbox');
    await expect(box).toBeDisabled();
    await expect(getComputedStyle(box).opacity).toBe('0.45');
  },
});

/** Ошибка: красная рамка, `aria-invalid="true"`. */
export const Invalid = meta.story({
  args: { checked: false, invalid: true } as never,
  play: async ({ canvas }) => {
    const box = canvas.getByRole('checkbox');
    await expect(box).toHaveAttribute('aria-invalid', 'true');
    await expect(getComputedStyle(box).borderColor).toBe('rgb(180, 35, 24)');
    // Наведение не перекрашивает рамку ошибки.
    await userEvent.hover(box);
    await expect(hoverErrorValue(box, 'border-color')).toContain('--danger');
    await expect(getComputedStyle(box).borderColor).toBe('rgb(180, 35, 24)');
  },
});

/** Щелчок по подписи и пробел переключают флажок; фокус с клавиатуры — синяя рамка. */
export const Interaction = meta.story({
  args: { checked: false } as never,
  play: async ({ canvas }) => {
    const box = canvas.getByRole('checkbox');

    await userEvent.click(canvas.getByText('Круглая'));
    await expect(box).toBeChecked();

    await userEvent.tab({ shift: true });
    await userEvent.tab();
    await expect(box).toHaveFocus();
    await expect(getComputedStyle(box).outlineStyle).toBe('solid');
    await expect(getComputedStyle(box).outlineColor).toBe('rgb(0, 114, 163)');

    await userEvent.keyboard(' ');
    await expect(box).not.toBeChecked();
  },
});

/**
 * Reactive Forms: значение в обе стороны, `reset()` — снят. С проверкой `Validators.requiredTrue`
 * тронутый невыбранный флажок получает ошибку; событие формы её не сбрасывает.
 */
export const ReactiveForm = meta.story({
  render: () => {
    const control = new FormControl<boolean | null>(false, Validators.requiredTrue);
    const value = signal(control.value);
    control.valueChanges.subscribe((v) => value.set(v));
    return {
      props: {
        control,
        value,
        reset: () => control.reset(),
        revalidate: () => control.updateValueAndValidity(),
      },
      moduleMetadata: { imports: [Checkbox, ReactiveFormsModule] },
      template: `
        <div style="display:grid;gap:var(--space-3);justify-items:start">
          <label style="${LABEL}">
            <input type="checkbox" fbCheckbox style="${BOX}" [formControl]="control" />
            <span>Согласен с условиями</span>
          </label>
          <output data-testid="value">{{ value() }}</output>
          <button type="button" (click)="revalidate()">Проверить ещё раз</button>
          <button type="button" (click)="reset()">Сбросить</button>
        </div>
      `,
    };
  },
  play: async ({ canvas }) => {
    const box = canvas.getByRole('checkbox', { name: 'Согласен с условиями' });
    const value = canvas.getByTestId('value');

    await userEvent.click(box);
    await expect(box).toBeChecked();
    await waitFor(() => expect(value).toHaveTextContent('true'));

    await userEvent.keyboard(' ');
    await expect(box).not.toBeChecked();
    await waitFor(() => expect(value).toHaveTextContent('false'));

    // Тронут и не выбран — ошибка после ухода фокуса.
    await userEvent.tab();
    await waitFor(() => expect(box).toHaveAttribute('aria-invalid', 'true'));
    // Событие формы — ошибка остаётся.
    await userEvent.click(canvas.getByRole('button', { name: 'Проверить ещё раз' }));
    await expect(box).toHaveAttribute('aria-invalid', 'true');

    await userEvent.click(box);
    await waitFor(() => expect(box).not.toHaveAttribute('aria-invalid'));

    // reset() — значение null: флажок снят, а не неопределённый; ошибки нет, поле не тронуто.
    await userEvent.click(canvas.getByRole('button', { name: 'Сбросить' }));
    await waitFor(() => expect(box).not.toBeChecked());
    await expect(box).not.toBePartiallyChecked();
    await expect(box).not.toHaveAttribute('aria-invalid');
  },
});

/** Значение `null` у элемента формы — снят; выключение — из формы. */
export const ReactiveFormNullAndDisabled = meta.story({
  render: () => {
    const control = new FormControl<boolean | null>(null);
    const locked = new FormControl({ value: true, disabled: true });
    return {
      props: { control, locked },
      moduleMetadata: { imports: [Checkbox, ReactiveFormsModule] },
      template: `
        <div style="display:grid;gap:var(--space-3)">
          <label style="${LABEL}"><input type="checkbox" fbCheckbox style="${BOX}" [formControl]="control" /> Не задано</label>
          <label style="${LABEL}"><input type="checkbox" fbCheckbox style="${BOX}" [formControl]="locked" /> Выключен формой</label>
        </div>
      `,
    };
  },
  play: async ({ canvas }) => {
    const empty = canvas.getByRole('checkbox', { name: 'Не задано' });
    await expect(empty).not.toBeChecked();
    await expect(empty).not.toBePartiallyChecked();
    await userEvent.click(empty);
    await expect(empty).toBeChecked();

    const locked = canvas.getByRole('checkbox', { name: 'Выключен формой' });
    await expect(locked).toBeDisabled();
    await expect(locked).toBeChecked();
  },
});

/** `[(ngModel)]`. */
export const NgModel = meta.story({
  render: () => ({
    props: { state: { round: false } },
    moduleMetadata: { imports: [Checkbox, FormsModule] },
    template: `
      <div style="display:grid;gap:var(--space-3)">
        <label style="${LABEL}">
          <input type="checkbox" fbCheckbox style="${BOX}" [(ngModel)]="state.round" />
          <span>Круглая</span>
        </label>
        <output data-testid="value">{{ state.round ? 'Диаметр, мм' : 'Две стороны, мм' }}</output>
      </div>
    `,
  }),
  play: async ({ canvas }) => {
    const box = canvas.getByRole('checkbox', { name: 'Круглая' });
    await userEvent.click(box);
    await expect(box).toBeChecked();
    await waitFor(() => expect(canvas.getByTestId('value')).toHaveTextContent('Диаметр, мм'));
  },
});

/**
 * «Выбрать все» над списком: неопределённое состояние, когда выбрана часть пунктов.
 * Пробел на неопределённом флажке выбирает его и снимает «минус».
 */
export const SelectAll = meta.story({
  render: () => {
    const items = signal([true, false, false]);
    const all = computed(() => items().every(Boolean));
    const some = computed(() => items().some(Boolean) && !all());
    return {
      props: {
        items,
        all,
        some,
        toggleAll: () => items.update((list) => list.map(() => !all())),
        toggle: (i: number) => items.update((list) => list.map((v, j) => (j === i ? !v : v))),
      },
      moduleMetadata: { imports: [Checkbox] },
      template: `
        <div style="display:grid;gap:var(--space-2)">
          <label style="${LABEL}">
            <input type="checkbox" fbCheckbox style="${BOX}" [checked]="all()" [indeterminate]="some()" (change)="toggleAll()" />
            <strong>Выбрать все</strong>
          </label>
          @for (item of items(); track $index) {
            <label style="${LABEL};padding-left:var(--space-8)">
              <input type="checkbox" fbCheckbox style="${BOX}" [checked]="item" (change)="toggle($index)" />
              <span>Пункт {{ $index + 1 }}</span>
            </label>
          }
        </div>
      `,
    };
  },
  play: async ({ canvas }) => {
    const all = canvas.getByRole('checkbox', { name: 'Выбрать все' });
    await expect(all).toBePartiallyChecked();

    all.focus();
    await userEvent.keyboard(' ');
    await waitFor(() => expect(all).toBeChecked());
    await expect(all).not.toBePartiallyChecked();
    await expect(canvas.getByRole('checkbox', { name: 'Пункт 3' })).toBeChecked();

    await userEvent.click(canvas.getByRole('checkbox', { name: 'Пункт 2' }));
    await waitFor(() => expect(all).toBePartiallyChecked());
  },
});

/**
 * `[(indeterminate)]`: после щелчка флажок сам пишет `false`, и повторная установка `true`
 * снова показывает «минус».
 */
export const IndeterminateTwoWay = meta.story({
  render: () => {
    const mixed = signal(true);
    return {
      props: { mixed, again: () => mixed.set(true) },
      moduleMetadata: { imports: [Checkbox] },
      template: `
        <div style="display:grid;gap:var(--space-3);justify-items:start">
          <label style="${LABEL}">
            <input type="checkbox" fbCheckbox style="${BOX}" [(indeterminate)]="mixed" />
            <span>Пункт 1</span>
          </label>
          <output data-testid="value">{{ mixed() }}</output>
          <button type="button" (click)="again()">Снова «не всё»</button>
        </div>
      `,
    };
  },
  play: async ({ canvas }) => {
    const box = canvas.getByRole('checkbox', { name: 'Пункт 1' });
    await expect(box).toBePartiallyChecked();

    box.focus();
    await userEvent.keyboard(' ');
    await expect(box).toBeChecked();
    await waitFor(() => expect(canvas.getByTestId('value')).toHaveTextContent('false'));
    await expect(box).not.toBePartiallyChecked();

    await userEvent.click(canvas.getByRole('button', { name: 'Снова «не всё»' }));
    await waitFor(() => expect(box).toBePartiallyChecked());
  },
});

/** Матрица флажков без подписи рядом: имя для диктора — `aria-label`. Один флажок выключен. */
export const Matrix = meta.story({
  render: () => ({
    props: {
      rows: ['Пункт 1', 'Пункт 2', 'Пункт 3'],
      cols: ['Колонка A', 'Колонка B', 'Колонка C'],
    },
    moduleMetadata: { imports: [Checkbox] },
    template: `
      <table style="border-collapse:collapse;background:var(--white);font-size:var(--text-sm)">
        <thead>
          <tr>
            <th style="padding:var(--space-2) var(--space-4);text-align:left">Название</th>
            @for (col of cols; track col) {
              <th style="padding:var(--space-2) var(--space-4)">{{ col }}</th>
            }
          </tr>
        </thead>
        <tbody>
          @for (row of rows; track row; let r = $index) {
            <tr style="border-top:var(--border-soft)">
              <td style="padding:var(--space-2) var(--space-4)">{{ row }}</td>
              @for (col of cols; track col; let c = $index) {
                <td style="padding:var(--space-2) var(--space-4);text-align:center">
                  <input type="checkbox" fbCheckbox [attr.aria-label]="row + ' — ' + col"
                    [checked]="c === 0 || r === 0" [disabled]="c === 0 && r === 2" />
                </td>
              }
            </tr>
          }
        </tbody>
      </table>
    `,
  }),
  play: async ({ canvas }) => {
    const locked = canvas.getByRole('checkbox', { name: 'Пункт 3 — Колонка A' });
    await expect(locked).toBeDisabled();
    await expect(locked).toBeChecked();

    const cell = canvas.getByRole('checkbox', { name: 'Пункт 2 — Колонка C' });
    await userEvent.click(cell);
    await expect(cell).toBeChecked();
  },
});

/** Письмо справа налево: флажок справа от подписи, знак не зеркалится. */
export const RightToLeft = meta.story({
  render: () => ({
    moduleMetadata: { imports: [Checkbox] },
    template: `
      <div dir="rtl" lang="ar" style="display:grid;gap:var(--space-3)">
        <label style="${LABEL}">
          <input type="checkbox" fbCheckbox style="${BOX}" checked aria-label="Справа налево" />
          <span data-testid="text">موافق</span>
        </label>
        <label style="${LABEL}">
          <input type="checkbox" fbCheckbox style="${BOX}" indeterminate aria-label="Не всё, справа налево" />
          <span>جزئي</span>
        </label>
      </div>
    `,
  }),
  play: async ({ canvas }) => {
    const box = canvas.getByRole('checkbox', { name: 'Справа налево' });
    const text = canvas.getByTestId('text');
    await expect(box.getBoundingClientRect().left).toBeGreaterThan(
      text.getBoundingClientRect().left,
    );
    await userEvent.click(box);
    await expect(box).not.toBeChecked();
    await expect(
      canvas.getByRole('checkbox', { name: 'Не всё, справа налево' }),
    ).toBePartiallyChecked();
  },
});

/** Длинная подпись переносится, флажок стоит по первой строке. */
export const LongText = meta.story({
  args: {
    label:
      'Очень длинная подпись флажка, которая не помещается в одну строку и переносится под текстом, а не под флажком',
  } as never,
});

/**
 * Телефон: область нажатия не меньше 44 px (`--tap`) даже у флажка без подписи.
 * Щелчок рядом с квадратом, но внутри области, попадает во флажок.
 */
export const Phone = meta.story({
  globals: { viewport: { value: 'phone' } },
  render: () => ({
    moduleMetadata: { imports: [Checkbox] },
    template: `
      <div style="display:grid;gap:var(--space-4);padding:var(--space-8)">
        <label style="${LABEL};align-items:center">
          <input type="checkbox" fbCheckbox size="lg" checked />
          <span>Сохранить пароль на этом устройстве</span>
        </label>
        <div><input type="checkbox" fbCheckbox aria-label="Пункт без подписи" /></div>
      </div>
    `,
  }),
  play: async ({ canvas }) => {
    const box = canvas.getByRole('checkbox', { name: 'Пункт без подписи' });
    const area = getComputedStyle(box, '::after');
    await expect(parseFloat(area.width)).toBeGreaterThanOrEqual(44);
    await expect(parseFloat(area.height)).toBeGreaterThanOrEqual(44);

    // Точка в 10 px левее квадрата и в 10 px ниже него — вне квадрата, внутри области нажатия.
    const rect = box.getBoundingClientRect();
    const hit = document.elementFromPoint(rect.left - 10, rect.bottom + 10);
    await expect(hit).toBe(box);
    (hit as HTMLElement).click();
    await expect(box).toBeChecked();
  },
});
