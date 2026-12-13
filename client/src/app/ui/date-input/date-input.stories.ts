import { applicationConfig } from '@storybook/angular-vite';
import { FormControl, ReactiveFormsModule, Validators } from '@angular/forms';
import { WA_IS_MOBILE } from '@ng-web-apis/platform';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import preview from '../../../../.storybook/preview';
import { FormField } from '../form-field/form-field';
import { DateInput, isoDateRange } from './date-input';

/** Аргументы историй: входы поля. */
interface DateStoryArgs {
  /** Выключено. */
  disabled: boolean;
  /** Только чтение. */
  readonly: boolean;
  /** Обязательное. */
  required: boolean;
  /** Самая ранняя дата, `'YYYY-MM-DD'`; пусто — без границы. */
  min: string;
  /** Самая поздняя дата, `'YYYY-MM-DD'`; пусто — без границы. */
  max: string;
}

const meta = preview.meta({
  title: 'UI/Поле даты',
  args: {
    disabled: false,
    readonly: false,
    required: true,
    min: '',
    max: '',
  } satisfies DateStoryArgs,
  render: (args: DateStoryArgs) => ({
    moduleMetadata: { imports: [FormField, DateInput] },
    // Свои имена свойств истории: аргументы не должны совпасть со свойствами поля.
    props: {
      off: args.disabled,
      ro: args.readonly,
      req: args.required,
      from: args.min || null,
      to: args.max || null,
    },
    template: `
      <div style="max-width:360px" data-testid="column">
        <fb-form-field label="Плановая дата отгрузки" hint="В письме: «27/11 (пятница)»">
          <fb-date-input [disabled]="off" [readonly]="ro" [required]="req"
            [min]="from" [max]="to" />
        </fb-form-field>
      </div>
    `,
  }),
});

const dateBox = (root: HTMLElement) =>
  root.querySelector('fb-date-input input[tuiInputDate]') as HTMLInputElement;

/** Календарь открывается в tui-root, вне поля. */
const calendar = () => document.querySelector<HTMLElement>('tui-calendar');

/**
 * Дождаться, пока завершится закрытие календаря.
 */
async function calendarClosed(): Promise<void> {
  await waitFor(() => expect(document.querySelector('tui-dropdown')).toBeNull(), {
    timeout: 3000,
  });
}

/** Ввод с клавиатуры без клика: клик по полю открывает и закрывает календарь. */
async function typeKeys(input: HTMLElement, text: string): Promise<void> {
  input.focus();
  await userEvent.type(input, text, { skipClick: true });
}

/** Поле в обёртке. Ввод с клавиатуры по маске `ДД.ММ.ГГГГ`, заглушка — по-русски. */
export const Default = meta.story({
  play: async ({ canvas, canvasElement }) => {
    const input = canvas.getByRole('combobox', { name: 'Плановая дата отгрузки' });
    await expect(input).toBe(dateBox(canvasElement));
    await expect(input).toHaveAttribute('aria-required', 'true');
    await expect(input).toHaveAttribute('inputmode', 'numeric');

    // Клик открывает календарь, повторный клик закрывает.
    await userEvent.click(input);
    await waitFor(() => expect(calendar()).not.toBeNull());
    await expect(input).toHaveAttribute('aria-expanded', 'true');
    // Заглушка формата — русская (язык Taiga подключён в поле).
    const filler = canvasElement.querySelector('.t-filler') as HTMLInputElement | null;
    await waitFor(() => expect(filler?.value).toBe('ДД.ММ.ГГГГ'));
    await userEvent.click(input);
    await calendarClosed();
    await expect(input).toHaveAttribute('aria-expanded', 'false');

    await typeKeys(input, '25122026');
    await expect(input).toHaveValue('25.12.2026');
  },
});

const control = new FormControl<string | null>(null, Validators.required);

/**
 * С `FormControl`: значение — строка ISO `'YYYY-MM-DD'`, неполная дата — `null`.
 * `aria-invalid` пишет Taiga: `"false"` или `"true"`.
 */
export const WithFormControl = meta.story({
  render: () => ({
    moduleMetadata: { imports: [FormField, DateInput, ReactiveFormsModule] },
    props: { control, messages: { required: 'Укажите плановую дату отгрузки.' } },
    template: `
      <div style="max-width:360px">
        <fb-form-field label="Дата" [errorMessages]="messages">
          <fb-date-input [formControl]="control" />
        </fb-form-field>
      </div>
    `,
  }),
  play: async ({ canvas }) => {
    control.reset(null);
    const input = canvas.getByRole('combobox', { name: 'Дата' });
    await waitFor(() => expect(input).toHaveAttribute('aria-invalid', 'false'));

    // Ушли из пустого поля — ошибка (CEMAIL-10).
    await userEvent.click(input);
    await userEvent.tab();
    await calendarClosed();
    await waitFor(() => expect(input).toHaveAttribute('aria-invalid', 'true'));
    await expect(canvas.getByText('Укажите плановую дату отгрузки.')).toBeVisible();

    await typeKeys(input, '0503');
    await expect(control.value).toBeNull();
    await typeKeys(input, '2027');
    await expect(input).toHaveValue('05.03.2027');
    await expect(control.value).toBe('2027-03-05');
    await userEvent.tab();
    await waitFor(() => expect(input).toHaveAttribute('aria-invalid', 'false'));

    // Значение, записанное страницей, видно в поле.
    control.setValue('2026-01-31');
    await waitFor(() => expect(input).toHaveValue('31.01.2026'));
    control.setValue(null);
    await waitFor(() => expect(input).toHaveValue(''));
  },
});

const rangeControl = new FormControl<string | null>(
  '2026-12-12',
  isoDateRange('2026-12-10', '2026-12-20'),
);

/**
 * Границы `min` / `max`: дату вне них не ввести с клавиатуры (маска подставляет границу)
 * и не выбрать в календаре. Значение от страницы проверяет `isoDateRange` у контрола.
 */
export const MinMax = meta.story({
  render: () => ({
    moduleMetadata: { imports: [FormField, DateInput, ReactiveFormsModule] },
    props: { control: rangeControl },
    template: `
      <div style="max-width:360px">
        <fb-form-field label="Дата" hint="С 10 по 20 декабря 2026">
          <fb-date-input [formControl]="control" min="2026-12-10" max="2026-12-20" />
        </fb-form-field>
      </div>
    `,
  }),
  play: async ({ canvas }) => {
    rangeControl.reset('2026-12-12');
    const input = canvas.getByRole('combobox', { name: 'Дата' });
    await waitFor(() => expect(input).toHaveValue('12.12.2026'));

    await userEvent.clear(input);
    await typeKeys(input, '01122026');
    await expect(input).toHaveValue('10.12.2026');
    await expect(rangeControl.value).toBe('2026-12-10');

    await userEvent.clear(input);
    await typeKeys(input, '31122026');
    await expect(input).toHaveValue('20.12.2026');
    await expect(rangeControl.value).toBe('2026-12-20');
    await calendarClosed();

    // Значение от страницы вне границ — ошибка проверки isoDateRange.
    rangeControl.setValue('2026-12-25');
    rangeControl.markAsTouched();
    await waitFor(() => expect(canvas.getByText('Не позже 20.12.2026')).toBeVisible());
    await waitFor(() => expect(input).toHaveAttribute('aria-invalid', 'true'));
  },
});

const calendarControl = new FormControl<string | null>('2026-12-12');

/** Календарь: открывается по клику, дни по-русски с понедельника, выбор дня закрывает его. */
export const Calendar = meta.story({
  render: () => ({
    moduleMetadata: { imports: [FormField, DateInput, ReactiveFormsModule] },
    props: { control: calendarControl },
    template: `
      <div style="max-width:360px">
        <fb-form-field label="Дата">
          <fb-date-input [formControl]="control" min="2026-12-10" max="2026-12-20" />
        </fb-form-field>
      </div>
    `,
  }),
  play: async ({ canvas }) => {
    calendarControl.reset('2026-12-12');
    const input = canvas.getByRole('combobox', { name: 'Дата' });
    await userEvent.click(input);
    await waitFor(() => expect(calendar()).not.toBeNull());
    const sheet = within(calendar() as HTMLElement);
    await waitFor(() => expect(sheet.getByText(/Декабрь/)).toBeVisible());
    await expect(sheet.getAllByText(/^(ПН|Пн)$/).length).toBeGreaterThan(0);
    // Пока календарь выезжает, он не принимает клики — ждём. День вне границ выбрать
    // нельзя: Taiga снимает с него указатель.
    const pointer = (day: string) => getComputedStyle(sheet.getByText(day)).pointerEvents;
    await waitFor(() => expect(pointer('15')).not.toBe('none'));
    await expect(pointer('25')).toBe('none');

    await userEvent.click(sheet.getByText('15'));
    await waitFor(() => expect(calendarControl.value).toBe('2026-12-15'));
    await expect(input).toHaveValue('15.12.2026');
    await waitFor(() => expect(calendar()).toBeNull());
    // Фокус остался в поле.
    await expect(document.activeElement).toBe(input);
  },
});

export const OpenCalendar = meta.story({
  play: async ({ canvas, canvasElement }) => {
    const input = canvas.getByRole('combobox', { name: 'Плановая дата отгрузки' });
    await userEvent.click(input);
    const page = within(canvasElement.ownerDocument.body);
    const popup = await page.findByRole('dialog', { name: 'Выбрать дату в календаре' });
    await expect(input).toHaveAttribute('aria-haspopup', 'dialog');
    await userEvent.keyboard('{Escape}');
    await calendarClosed();
    await expect(input).toHaveFocus();
    await userEvent.click(input);
    await waitFor(() =>
      expect(page.getByRole('dialog', { name: 'Выбрать дату в календаре' })).not.toBe(popup),
    );
  },
});

/** Выключено и только чтение: календарь не открывается. */
export const States = meta.story({
  render: () => {
    const off = new FormControl<string | null>({ value: '2026-12-27', disabled: true });
    return {
      moduleMetadata: { imports: [FormField, DateInput, ReactiveFormsModule] },
      props: { off, ro: new FormControl<string | null>('2026-12-27') },
      template: `
        <div style="display:grid;gap:var(--space-5);max-width:360px">
          <fb-form-field label="Выключено">
            <fb-date-input [formControl]="off" />
          </fb-form-field>
          <fb-form-field label="Только чтение">
            <fb-date-input [formControl]="ro" readonly />
          </fb-form-field>
        </div>
      `,
    };
  },
  play: async ({ canvas, canvasElement }) => {
    const disabled = canvas.getByRole('combobox', { name: 'Выключено' });
    const readonly = canvas.getByRole('combobox', { name: 'Только чтение' });
    await waitFor(() => expect(disabled).toBeDisabled());
    await expect(disabled).toHaveValue('27.12.2026');
    await expect(readonly).toHaveAttribute('readonly');
    await expect(readonly).toHaveValue('27.12.2026');
    const [offField, roField] = Array.from(canvasElement.querySelectorAll('fb-form-field'));
    await expect(offField).toHaveClass('fb-form-field--disabled');
    await expect(roField).toHaveClass('fb-form-field--readonly');

    await userEvent.click(readonly);
    await new Promise((resolve) => setTimeout(resolve, 300));
    await expect(calendar()).toBeNull();
  },
});

/** Ошибка строкой из обёртки — поле без контрола. */
export const Error = meta.story({
  render: () => ({
    moduleMetadata: { imports: [FormField, DateInput] },
    template: `
      <div style="max-width:360px">
        <fb-form-field label="Дата" error="Укажите плановую дату отгрузки.">
          <fb-date-input />
        </fb-form-field>
      </div>
    `,
  }),
  play: async ({ canvas }) => {
    const input = canvas.getByRole('combobox', { name: 'Дата' });
    await waitFor(() => expect(input).toHaveAttribute('aria-invalid', 'true'));
    await expect(canvas.getByText('Укажите плановую дату отгрузки.')).toBeVisible();
  },
});

/** Узкая колонка: дата целиком помещается рядом с иконкой календаря. */
export const Narrow = meta.story({
  render: () => ({
    moduleMetadata: { imports: [FormField, DateInput, ReactiveFormsModule] },
    props: { control: new FormControl<string | null>('2026-12-27') },
    template: `
      <div style="max-width:180px" data-testid="column">
        <fb-form-field label="Плановая дата отгрузки заявки по договору">
          <fb-date-input [formControl]="control" />
        </fb-form-field>
      </div>
    `,
  }),
  play: async ({ canvas, canvasElement }) => {
    const column = canvas.getByTestId('column').getBoundingClientRect();
    const box = canvasElement.querySelector('.fb-form-field__box') as HTMLElement;
    const input = dateBox(canvasElement);
    await expect(box.getBoundingClientRect().width).toBeLessThanOrEqual(column.width);
    await expect(input).toHaveValue('27.12.2026');
    // Текст не обрезан: прокрутки внутри поля нет.
    await expect(input.scrollWidth).toBeLessThanOrEqual(input.clientWidth);
  },
});

/**
 * Телефон, 375 px, и мобильный браузер: поверх иконки календаря — родной выбор даты
 * (`input type="date"` Taiga). Taiga решает по браузеру, поэтому история подменяет `WA_IS_MOBILE`.
 */
export const Phone = meta.story({
  globals: { viewport: { value: 'phone' } },
  decorators: [applicationConfig({ providers: [{ provide: WA_IS_MOBILE, useValue: true }] })],
  play: async ({ canvas, canvasElement }) => {
    await expect(window.innerWidth).toBeLessThanOrEqual(375);
    const column = canvas.getByTestId('column').getBoundingClientRect();
    const box = canvasElement.querySelector('.fb-form-field__box') as HTMLElement;
    await expect(box.getBoundingClientRect().width).toBe(column.width);
    await expect(box.getBoundingClientRect().height).toBeGreaterThanOrEqual(44);

    const native = canvasElement.querySelector<HTMLInputElement>('input[type="date"]');
    await expect(native).not.toBeNull();
    // Родной выбор даты: цель для пальца не меньше 40 px (ширина Taiga — 2.5rem).
    await expect(native?.getBoundingClientRect().width).toBeGreaterThanOrEqual(40);
  },
});
