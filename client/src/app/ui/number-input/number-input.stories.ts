import { FormControl, ReactiveFormsModule, Validators } from '@angular/forms';
import { expect, userEvent, waitFor } from 'storybook/test';
import preview from '../../../../.storybook/preview';
import { FormField } from '../form-field/form-field';
import { NumberInput } from './number-input';

/** Контрол последней отрисованной истории: play проверяет значение в нём. */
let control = new FormControl<number | null>(null);

function makeControl(
  value: number | null,
  options: { required?: boolean; disabled?: boolean } = {},
): FormControl<number | null> {
  control = new FormControl<number | null>(
    { value, disabled: !!options.disabled },
    options.required ? Validators.required : null,
  );
  return control;
}

const imports = [FormField, NumberInput, ReactiveFormsModule];

/** Разряды Taiga разделяет неразрывным пробелом. */
const spaced = (text: string) => new RegExp(`^${text.replaceAll(' ', '\\s')}$`);

const box = (root: HTMLElement, index = 0) =>
  root.querySelectorAll<HTMLElement>('.fb-form-field__box')[index];

const meta = preview.meta({
  title: 'UI/Число со степпером',
  component: NumberInput,
  args: {
    step: 1000,
    min: 0,
    max: null,
    decimals: 0,
    placeholder: 'от 1 000',
    readonlyInput: false,
    decreaseLabel: 'Уменьшить',
    increaseLabel: 'Увеличить',
  },
  argTypes: {
    min: { control: 'number' },
    max: { control: 'number' },
  },
  render: (args) => ({
    moduleMetadata: { imports },
    props: { ...args, control: makeControl(4000) },
    template: `
      <div style="max-width:360px">
        <fb-form-field label="Количество, шт.">
          <fb-number-input [formControl]="control" [step]="step" [min]="min" [max]="max"
            [decimals]="decimals" [placeholder]="placeholder" [readonly]="readonlyInput"
            [decreaseLabel]="decreaseLabel" [increaseLabel]="increaseLabel" />
        </fb-form-field>
      </div>
    `,
  }),
});

/**
 * Все входы — на панели Controls. Кнопки «−» и «+», стрелки ↑/↓, ввод и вставка «1 000»;
 * значение в контроле — число.
 */
export const Default = meta.story({
  play: async ({ canvas, canvasElement }) => {
    const input = canvas.getByRole('textbox', { name: 'Количество, шт.' });
    const minus = canvas.getByRole('button', { name: 'Уменьшить' });
    const plus = canvas.getByRole('button', { name: 'Увеличить' });
    await expect(input).toHaveValue('4 000');
    // Правило контракта для Taiga: aria-invalid "false", а не «нет атрибута».
    await expect(input).toHaveAttribute('aria-invalid', 'false');

    // Кнопки: шаг 1000, фокус остаётся на кнопке (QTY-10).
    await userEvent.click(plus);
    await waitFor(() => expect(control.value).toBe(5000));
    await expect(input).toHaveValue('5 000');
    await expect(plus).toHaveFocus();
    await userEvent.keyboard('{Enter}');
    await waitFor(() => expect(control.value).toBe(6000));
    await userEvent.click(minus);
    await waitFor(() => expect(control.value).toBe(5000));
    // Рамка подсвечена, когда фокус на кнопке внутри поля (QTY-18).
    await expect(canvasElement.querySelector('fb-form-field')).toHaveClass(
      'fb-form-field--focused',
    );

    // Стрелки в поле — на шаг.
    await userEvent.click(input);
    await userEvent.keyboard('{ArrowUp}');
    await waitFor(() => expect(control.value).toBe(6000));
    await userEvent.keyboard('{ArrowDown}{ArrowDown}');
    await waitFor(() => expect(control.value).toBe(4000));

    // Ввод цифр: разряды ставятся сами.
    await userEvent.clear(input);
    await waitFor(() => expect(control.value).toBeNull());
    await userEvent.type(input, '12500');
    await expect((input as HTMLInputElement).value).toMatch(spaced('12 500'));
    await waitFor(() => expect(control.value).toBe(12500));

    // Вставка с обычными пробелами и лишними символами.
    await userEvent.clear(input);
    await userEvent.paste('1 000 шт.');
    await waitFor(() => expect(control.value).toBe(1000));
    await expect((input as HTMLInputElement).value).toMatch(spaced('1 000'));
  },
});

/** Крупное поле 62 px (обёртка `size="lg"`): кнопки 54 px, число крупно и жирно. */
export const Large = meta.story({
  render: () => ({
    moduleMetadata: { imports },
    props: { control: makeControl(4000) },
    template: `
      <div style="max-width:360px">
        <fb-form-field label="Количество, шт." size="lg">
          <fb-number-input [formControl]="control" [step]="1000" [min]="1000" placeholder="от 1 000" />
        </fb-form-field>
      </div>
    `,
  }),
  play: async ({ canvas, canvasElement }) => {
    const input = canvas.getByRole('textbox', { name: 'Количество, шт.' });
    await expect(box(canvasElement).getBoundingClientRect().height).toBe(62);
    const plus = canvas.getByRole('button', { name: 'Увеличить' });
    await expect(plus.getBoundingClientRect().width).toBe(54);
    await expect(getComputedStyle(input).fontWeight).toBe('600');
    await expect(getComputedStyle(input).textAlign).toBe('center');

    await userEvent.tab();
    await userEvent.tab();
    await expect(input).toHaveFocus();
    // FIELD-12: крупное поле в фокусе — тёмная рамка с тенью.
    await waitFor(() => expect(getComputedStyle(box(canvasElement)).boxShadow).not.toBe('none'));
  },
});

/** Обычное поле 48 px — для окон и форм. */
export const Medium = meta.story({
  render: () => ({
    moduleMetadata: { imports },
    props: { control: makeControl(12) },
    template: `
      <div style="max-width:360px">
        <fb-form-field label="Количество" hint="Шаг 1">
          <fb-number-input [formControl]="control" />
        </fb-form-field>
      </div>
    `,
  }),
  play: async ({ canvas, canvasElement }) => {
    await expect(box(canvasElement).getBoundingClientRect().height).toBe(48);
    await userEvent.click(canvas.getByRole('button', { name: 'Увеличить' }));
    await waitFor(() => expect(control.value).toBe(13));
  },
});

/**
 * Минимум и максимум: на границе кнопка выключена и бледная, поле при этом не бледнеет.
 * Ввести больше максимума нельзя.
 */
export const MinMax = meta.story({
  render: () => ({
    moduleMetadata: { imports },
    props: { atMin: makeControl(1), atMax: makeControl(10) },
    template: `
      <div style="display:grid;gap:var(--space-5);max-width:360px">
        <fb-form-field label="На минимуме" hint="От 1 до 10">
          <fb-number-input [formControl]="atMin" [min]="1" [max]="10" />
        </fb-form-field>
        <fb-form-field label="На максимуме" hint="От 1 до 10">
          <fb-number-input [formControl]="atMax" [min]="1" [max]="10" />
        </fb-form-field>
      </div>
    `,
  }),
  play: async ({ canvas, canvasElement }) => {
    const [minusMin, minusMax] = canvas.getAllByRole('button', { name: 'Уменьшить' });
    const [plusMin, plusMax] = canvas.getAllByRole('button', { name: 'Увеличить' });
    await expect(minusMin).toBeDisabled();
    await expect(plusMin).toBeEnabled();
    await expect(plusMax).toBeDisabled();
    await expect(minusMax).toBeEnabled();
    await expect(Number(getComputedStyle(minusMin).opacity)).toBeLessThan(1);
    // Выключенная кнопка не делает поле выключенным.
    const field = canvasElement.querySelector('fb-form-field') as HTMLElement;
    await expect(field).not.toHaveClass('fb-form-field--disabled');
    await expect(getComputedStyle(box(canvasElement)).opacity).toBe('1');

    // Стрелка вниз на минимуме значение не меняет.
    const input = canvas.getByRole('textbox', { name: 'На минимуме' });
    await userEvent.click(input);
    await userEvent.keyboard('{ArrowDown}');
    await expect(input).toHaveValue('1');

    // С максимума «−» снова включает «+».
    await userEvent.click(minusMax);
    await waitFor(() => expect(plusMax).toBeEnabled());
    await expect(canvas.getByRole('textbox', { name: 'На максимуме' })).toHaveValue('9');
  },
});

/** Выключено: рамка бледная, поле и обе кнопки выключены, вне порядка Tab. */
export const Disabled = meta.story({
  render: () => ({
    moduleMetadata: { imports },
    props: { control: makeControl(4000, { disabled: true }) },
    template: `
      <div style="max-width:360px">
        <fb-form-field label="Количество, шт." size="lg">
          <fb-number-input [formControl]="control" [step]="1000" />
        </fb-form-field>
      </div>
    `,
  }),
  play: async ({ canvas, canvasElement }) => {
    const input = canvas.getByRole('textbox', { name: 'Количество, шт.' });
    await expect(input).toBeDisabled();
    for (const button of canvas.getAllByRole('button')) {
      await expect(button).toBeDisabled();
      // Кнопки второй раз не бледнеют: бледнеет вся рамка.
      await expect(getComputedStyle(button).opacity).toBe('1');
    }
    await expect(Number(getComputedStyle(box(canvasElement)).opacity)).toBeLessThan(1);
    await userEvent.tab();
    await expect(input).not.toHaveFocus();
  },
});

/** Только чтение: фон рамки светлый, число не меняется ни кнопками, ни стрелками. */
export const Readonly = meta.story({
  render: () => ({
    moduleMetadata: { imports },
    props: { control: makeControl(4000) },
    template: `
      <div style="max-width:360px">
        <fb-form-field label="Количество, шт." hint="Считается само">
          <fb-number-input [formControl]="control" [step]="1000" readonly />
        </fb-form-field>
      </div>
    `,
  }),
  play: async ({ canvas, canvasElement }) => {
    const input = canvas.getByRole('textbox', { name: 'Количество, шт.' });
    await expect(input).toHaveAttribute('readonly');
    await expect(canvasElement.querySelector('fb-form-field')).toHaveClass(
      'fb-form-field--readonly',
    );
    for (const button of canvas.getAllByRole('button')) {
      await expect(button).toBeDisabled();
    }
    await userEvent.click(input);
    await userEvent.keyboard('{ArrowUp}');
    await expect(control.value).toBe(4000);
  },
});

/** Ошибка: обязательное поле стёрли и ушли из него. `aria-invalid="true"` пишет Taiga. */
export const WithError = meta.story({
  render: () => ({
    moduleMetadata: { imports },
    props: { control: makeControl(null, { required: true }) },
    template: `
      <div style="max-width:360px">
        <fb-form-field label="Количество, шт." size="lg" [errorMessages]="{ required: 'Укажите количество' }">
          <fb-number-input [formControl]="control" [step]="1000" placeholder="от 1 000" />
        </fb-form-field>
      </div>
    `,
  }),
  play: async ({ canvas, canvasElement }) => {
    const input = canvas.getByRole('textbox', { name: 'Количество, шт.' });
    await expect(input).toHaveAttribute('aria-required', 'true');
    await expect(input).toHaveAttribute('aria-invalid', 'false');
    await userEvent.click(input);
    await userEvent.tab();
    await waitFor(() => expect(input).toHaveAttribute('aria-invalid', 'true'));
    const error = canvas.getByText('Укажите количество');
    await expect(input.getAttribute('aria-describedby')).toContain(error.parentElement?.id);
    await expect(canvasElement.querySelector('fb-form-field')).toHaveClass(
      'fb-form-field--invalid',
    );

    // Кнопка исправляет значение: ошибка уходит, Taiga пишет "false".
    await userEvent.click(canvas.getByRole('button', { name: 'Увеличить' }));
    await waitFor(() => expect(input).toHaveAttribute('aria-invalid', 'false'));
    await expect(control.value).toBe(1000);
  },
});

/** Дробные: `decimals` — сколько знаков после запятой. Точка при вводе становится запятой. */
export const Decimals = meta.story({
  render: () => ({
    moduleMetadata: { imports },
    props: { control: makeControl(1.13) },
    template: `
      <div style="max-width:360px">
        <fb-form-field label="Цена за штуку" hint="До двух знаков после запятой">
          <fb-number-input [formControl]="control" [step]="0.01" [decimals]="2" />
        </fb-form-field>
      </div>
    `,
  }),
  play: async ({ canvas }) => {
    const input = canvas.getByRole('textbox', { name: 'Цена за штуку' });
    await expect(input).toHaveValue('1,13');
    await userEvent.click(canvas.getByRole('button', { name: 'Увеличить' }));
    await waitFor(() => expect(control.value).toBe(1.14));
    await expect(input).toHaveValue('1,14');

    await userEvent.clear(input);
    await userEvent.type(input, '2.5');
    await expect(input).toHaveValue('2,5');
    await waitFor(() => expect(control.value).toBe(2.5));
  },
});

/** Длинное число в узкой колонке: поле не шире колонки, кнопки не сжимаются. */
export const LongNumber = meta.story({
  render: () => ({
    moduleMetadata: { imports },
    props: { control: makeControl(1234567890123) },
    template: `
      <div style="max-width:240px" data-testid="column">
        <fb-form-field label="Очень длинная подпись поля, которая переносится на вторую строку" size="lg">
          <fb-number-input [formControl]="control" [step]="1" />
        </fb-form-field>
      </div>
    `,
  }),
  play: async ({ canvas, canvasElement }) => {
    const column = canvas.getByTestId('column').getBoundingClientRect();
    await expect(box(canvasElement).getBoundingClientRect().width).toBeLessThanOrEqual(
      column.width,
    );
    const input = canvas.getByRole('textbox');
    await expect((input as HTMLInputElement).value).toMatch(spaced('1 234 567 890 123'));
    for (const button of canvas.getAllByRole('button')) {
      await expect(button.getBoundingClientRect().width).toBe(54);
    }
  },
});

/** Телефон, 375 px: поле во всю ширину, кнопки не меньше цели для пальца (44 px). */
export const Phone = meta.story({
  globals: { viewport: { value: 'phone' } },
  render: () => ({
    moduleMetadata: { imports },
    props: { big: makeControl(4000), small: new FormControl<number | null>(2) },
    template: `
      <div style="display:grid;gap:var(--space-5)" data-testid="column">
        <fb-form-field label="Количество, шт." size="lg">
          <fb-number-input [formControl]="big" [step]="1000" />
        </fb-form-field>
        <fb-form-field label="Копий">
          <fb-number-input [formControl]="small" [min]="1" />
        </fb-form-field>
      </div>
    `,
  }),
  play: async ({ canvas, canvasElement }) => {
    await expect(window.innerWidth).toBeLessThanOrEqual(375);
    const column = canvas.getByTestId('column').getBoundingClientRect();
    await expect(box(canvasElement, 0).getBoundingClientRect().width).toBe(column.width);
    for (const button of canvas.getAllByRole('button')) {
      const rect = button.getBoundingClientRect();
      await expect(rect.width).toBeGreaterThanOrEqual(44);
      await expect(rect.height).toBeGreaterThanOrEqual(44);
    }
  },
});
