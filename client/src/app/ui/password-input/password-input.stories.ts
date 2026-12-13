import { FormControl, ReactiveFormsModule, Validators } from '@angular/forms';
import { expect, userEvent, waitFor } from 'storybook/test';
import preview from '../../../../.storybook/preview';
import { FormField } from '../form-field/form-field';
import { PasswordAutocomplete, PasswordInput } from './password-input';

/** Аргументы историй: входы поля. */
interface PasswordStoryArgs {
  /** Выключено. */
  disabled: boolean;
  /** Только чтение. */
  readonly: boolean;
  /** Обязательное. */
  required: boolean;
  /** Подсказка менеджеру паролей. */
  autocomplete: PasswordAutocomplete;
  /** Имя поля в HTML-форме. */
  name: string;
  /** Пароль виден текстом. */
  visible: boolean;
  /** Название кнопки, когда пароль скрыт. */
  showLabel: string;
  /** Название кнопки, когда пароль виден. */
  hideLabel: string;
}

const meta = preview.meta({
  title: 'UI/Поле пароля',
  args: {
    disabled: false,
    readonly: false,
    required: true,
    autocomplete: 'current-password',
    name: 'password',
    visible: false,
    showLabel: 'Показать пароль',
    hideLabel: 'Скрыть пароль',
  } satisfies PasswordStoryArgs,
  argTypes: {
    autocomplete: { control: 'inline-radio', options: ['current-password', 'new-password'] },
  },
  render: (args: PasswordStoryArgs) => ({
    moduleMetadata: { imports: [FormField, PasswordInput] },
    // Свои имена свойств истории: аргументы не должны совпасть со свойствами поля.
    props: {
      off: args.disabled,
      ro: args.readonly,
      req: args.required,
      ac: args.autocomplete,
      fieldName: args.name,
      revealed: args.visible,
      show: args.showLabel,
      hide: args.hideLabel,
    },
    template: `
      <div style="max-width:360px" data-testid="column">
        <fb-form-field label="Пароль">
          <fb-password-input [disabled]="off" [readonly]="ro" [required]="req"
            [autocomplete]="ac" [name]="fieldName" [visible]="revealed"
            [showLabel]="show" [hideLabel]="hide" />
        </fb-form-field>
      </div>
    `,
  }),
});

const passwordBox = (root: HTMLElement) =>
  root.querySelector('fb-password-input input') as HTMLInputElement;

/**
 * Поле в обёртке. Кнопка-глаз показывает и скрывает пароль: `aria-pressed` и название
 * меняются, фокус остаётся в поле (LOGINDLG-05–07).
 */
export const Default = meta.story({
  play: async ({ canvas, canvasElement }) => {
    const input = passwordBox(canvasElement);
    // Подпись связана с полем (у поля пароля нет роли textbox — ищем по подписи).
    await expect(canvas.getByLabelText(/^Пароль/)).toBe(input);
    await expect(input).toHaveAttribute('type', 'password');
    await expect(input).toHaveAttribute('autocomplete', 'current-password');
    await expect(input).toHaveAttribute('aria-required', 'true');
    await expect(input).toBeRequired();
    await expect(input).toHaveAttribute('name', 'password');

    await userEvent.type(input, 'secret-1');
    await expect(input).toHaveValue('secret-1');

    // Мышью: показать. Фокус, выделение и его направление сохраняются.
    input.setSelectionRange(1, 4, 'backward');
    const toggle = canvas.getByRole('button', { name: 'Показать пароль' });
    await expect(toggle).toHaveAttribute('aria-pressed', 'false');
    await userEvent.click(toggle);
    await waitFor(() => expect(input).toHaveAttribute('type', 'text'));
    await expect(toggle).toHaveAttribute('aria-pressed', 'true');
    await expect(toggle).toHaveAccessibleName('Скрыть пароль');
    await waitFor(() => expect(document.activeElement).toBe(input));
    await expect(input.selectionStart).toBe(1);
    await expect(input.selectionEnd).toBe(4);
    await expect(input.selectionDirection).toBe('backward');
    await expect(canvasElement.querySelector('fb-form-field')).toHaveClass(
      'fb-form-field--focused',
    );

    // С клавиатуры: Tab на кнопку, Enter — пароль скрыт, фокус вернулся в поле (LOGINDLG-07).
    await userEvent.tab();
    await expect(document.activeElement).toBe(toggle);
    await userEvent.keyboard('{Enter}');
    await waitFor(() => expect(input).toHaveAttribute('type', 'password'));
    await expect(toggle).toHaveAttribute('aria-pressed', 'false');
    await expect(toggle).toHaveAccessibleName('Показать пароль');
    await waitFor(() => expect(document.activeElement).toBe(input));

    // Пробел тоже переключает.
    await userEvent.tab();
    await userEvent.keyboard(' ');
    await waitFor(() => expect(input).toHaveAttribute('type', 'text'));
  },
});

/** Новый пароль: `autocomplete="new-password"`, браузер предложит придумать пароль. */
export const NewPassword = meta.story({
  args: { autocomplete: 'new-password' },
  play: async ({ canvasElement }) => {
    await expect(passwordBox(canvasElement)).toHaveAttribute('autocomplete', 'new-password');
  },
});

/** Выключено: поле и кнопка-глаз недоступны. */
export const Disabled = meta.story({
  args: { disabled: true },
  play: async ({ canvas, canvasElement }) => {
    await waitFor(() => expect(passwordBox(canvasElement)).toBeDisabled());
    await expect(canvas.getByRole('button', { name: 'Показать пароль' })).toBeDisabled();
    await expect(canvasElement.querySelector('fb-form-field')).toHaveClass(
      'fb-form-field--disabled',
    );
  },
});

/** Только чтение: пароль нельзя изменить, но можно посмотреть. */
export const Readonly = meta.story({
  args: { readonly: true },
  play: async ({ canvas, canvasElement }) => {
    const input = passwordBox(canvasElement);
    await expect(input).toHaveAttribute('readonly');
    const toggle = canvas.getByRole('button', { name: 'Показать пароль' });
    await userEvent.click(toggle);
    await waitFor(() => expect(input).toHaveAttribute('type', 'text'));
  },
});

const control = new FormControl('', [Validators.required, Validators.minLength(8)]);

/**
 * С `FormControl`: значение — в контроле. Минимальная длина — проверка контрола
 * (`Validators.minLength(8)`). `aria-invalid` пишет Taiga: `"false"` или `"true"`.
 */
export const WithFormControl = meta.story({
  render: () => ({
    moduleMetadata: { imports: [FormField, PasswordInput, ReactiveFormsModule] },
    props: { control, messages: { required: 'Введите пароль' } },
    template: `
      <div style="max-width:360px">
        <fb-form-field label="Новый пароль" hint="Буквы и цифры" [errorMessages]="messages">
          <fb-password-input [formControl]="control" autocomplete="new-password" />
        </fb-form-field>
      </div>
    `,
  }),
  play: async ({ canvas, canvasElement }) => {
    control.reset('');
    const input = passwordBox(canvasElement);
    await waitFor(() => expect(input).toHaveAttribute('aria-invalid', 'false'));

    // Уход из поля (Tab на кнопку-глаз и дальше) — ошибка «Введите пароль».
    await userEvent.click(input);
    await userEvent.tab();
    await userEvent.tab();
    await waitFor(() => expect(input).toHaveAttribute('aria-invalid', 'true'));
    await expect(canvas.getByText('Введите пароль')).toBeVisible();

    await userEvent.type(input, 'abc');
    await expect(control.value).toBe('abc');
    await waitFor(() => expect(canvas.getByText('Не меньше 8 символов')).toBeVisible());

    await userEvent.type(input, 'defgh');
    await expect(control.value).toBe('abcdefgh');
    await waitFor(() => expect(input).toHaveAttribute('aria-invalid', 'false'));

    // Значение, записанное страницей, видно в поле.
    control.setValue('from-page');
    await waitFor(() => expect(input).toHaveValue('from-page'));
  },
});

/** Ошибка строкой из обёртки, например ответ сервера «Неверный пароль». */
export const Error = meta.story({
  render: () => ({
    moduleMetadata: { imports: [FormField, PasswordInput] },
    template: `
      <div style="max-width:360px">
        <fb-form-field label="Пароль" error="Неверный пароль">
          <fb-password-input />
        </fb-form-field>
      </div>
    `,
  }),
  play: async ({ canvas, canvasElement }) => {
    const input = passwordBox(canvasElement);
    await waitFor(() => expect(input).toHaveAttribute('aria-invalid', 'true'));
    await expect(canvas.getByText('Неверный пароль')).toBeVisible();
    await expect(canvasElement.querySelector('fb-form-field')).toHaveClass(
      'fb-form-field--invalid',
    );
  },
});

const longValue = 'очень-длинный-пароль-который-не-помещается-в-поле-целиком-1234567890';

/** Длинный пароль прокручивается внутри поля и не заходит под кнопку-глаз. */
export const LongValue = meta.story({
  render: () => ({
    moduleMetadata: { imports: [FormField, PasswordInput, ReactiveFormsModule] },
    props: { control: new FormControl(longValue) },
    template: `
      <div style="max-width:240px" data-testid="column">
        <fb-form-field label="Пароль">
          <fb-password-input [formControl]="control" [visible]="true" />
        </fb-form-field>
      </div>
    `,
  }),
  play: async ({ canvas, canvasElement }) => {
    const column = canvas.getByTestId('column').getBoundingClientRect();
    const box = canvasElement.querySelector('.fb-form-field__box') as HTMLElement;
    const input = passwordBox(canvasElement);
    await expect(input).toHaveValue(longValue);
    await expect(input).toHaveAttribute('type', 'text');
    await expect(box.getBoundingClientRect().width).toBeLessThanOrEqual(column.width);
    // Текст кончается до кнопки: правый отступ поля не меньше ширины кнопки.
    // Отступ Taiga считает по ширине кнопки после отрисовки (ResizeObserver) — ждём.
    const toggle = canvas.getByRole('button', { name: 'Скрыть пароль' }).getBoundingClientRect();
    await waitFor(() => {
      const padding = parseFloat(getComputedStyle(input).paddingRight);
      return expect(input.getBoundingClientRect().right - padding).toBeLessThanOrEqual(toggle.left);
    });
    await expect(toggle.right).toBeLessThanOrEqual(box.getBoundingClientRect().right);
  },
});

/** Широкий экран: кнопка-глаз 40 × 40, как `.password-toggle` на сайте. */
export const Desktop = meta.story({
  play: async ({ canvas, canvasElement }) => {
    const box = canvasElement.querySelector('.fb-form-field__box') as HTMLElement;
    await expect(box.getBoundingClientRect().height).toBe(48);
    const toggle = canvas.getByRole('button', { name: 'Показать пароль' }).getBoundingClientRect();
    await expect(toggle.width).toBe(40);
    await expect(toggle.height).toBe(40);
    // Прижата к правому краю: 4 px до внутренней стороны рамки (1 px).
    await expect(Math.round(box.getBoundingClientRect().right - toggle.right)).toBe(5);
  },
});

/** Телефон, 375 px: поле во всю ширину, кнопка-глаз не меньше 44 px (`--tap`). */
export const Phone = meta.story({
  globals: { viewport: { value: 'phone' } },
  play: async ({ canvas, canvasElement }) => {
    await expect(window.innerWidth).toBeLessThanOrEqual(375);
    const column = canvas.getByTestId('column').getBoundingClientRect();
    const box = canvasElement.querySelector('.fb-form-field__box') as HTMLElement;
    await expect(box.getBoundingClientRect().width).toBe(column.width);
    const toggle = canvas.getByRole('button', { name: 'Показать пароль' }).getBoundingClientRect();
    await expect(toggle.width).toBeGreaterThanOrEqual(44);
    await expect(toggle.height).toBeGreaterThanOrEqual(44);
    await expect(toggle.bottom).toBeLessThanOrEqual(box.getBoundingClientRect().bottom);
  },
});
