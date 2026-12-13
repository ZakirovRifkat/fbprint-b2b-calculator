import { FormControl, ReactiveFormsModule, Validators } from '@angular/forms';
import { expect, userEvent, waitFor } from 'storybook/test';
import preview from '../../../../.storybook/preview';
import { FormField } from '../form-field/form-field';
import { Input } from './input';

/** Аргументы историй: входы поля и высота обёртки. */
interface InputStoryArgs {
  /** Выключено. */
  disabled: boolean;
  /** Только чтение. */
  readonly: boolean;
  /** Обязательное. */
  required: boolean;
  /** Высота обёртки. */
  size: 'md' | 'lg';
}

const meta = preview.meta({
  title: 'UI/Текстовое поле',
  args: { disabled: false, readonly: false, required: false, size: 'md' } satisfies InputStoryArgs,
  argTypes: { size: { control: 'inline-radio', options: ['md', 'lg'] } },
  render: (args: InputStoryArgs) => ({
    moduleMetadata: { imports: [FormField, Input] },
    // Свои имена свойств истории: аргументы не должны совпасть со свойствами директивы.
    props: { off: args.disabled, ro: args.readonly, req: args.required, size: args.size },
    template: `
      <div style="max-width:360px" data-testid="column">
        <fb-form-field label="Название" hint="Как на этикетке" [size]="size">
          <input fbInput [disabled]="off" [readonly]="ro" [required]="req"
            placeholder="Цветная" autocomplete="off" />
        </fb-form-field>
      </div>
    `,
  }),
});

/** Поле в обёртке; выключено, только чтение, обязательность и высота — на панели Controls. */
export const Default = meta.story({
  play: async ({ canvas }) => {
    const input = canvas.getByRole('textbox', { name: 'Название' });
    await userEvent.type(input, 'Этикетка');
    await expect(input).toHaveValue('Этикетка');
  },
});

/** Крупное поле, 62 px. */
export const Large = meta.story({
  args: { size: 'lg' },
  play: async ({ canvasElement }) => {
    const box = canvasElement.querySelector('.fb-form-field__box') as HTMLElement;
    await expect(box.getBoundingClientRect().height).toBe(62);
  },
});

/** Выключено. */
export const Disabled = meta.story({
  args: { disabled: true },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('textbox', { name: 'Название' })).toBeDisabled();
  },
});

/** Только чтение: фон --paper-soft, приглушённый текст. */
export const Readonly = meta.story({
  args: { readonly: true },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('textbox', { name: 'Название' })).toHaveAttribute('readonly');
  },
});

/** Ошибка `FormControl` после ухода из поля. */
export const Error = meta.story({
  render: () => ({
    moduleMetadata: { imports: [FormField, Input, ReactiveFormsModule] },
    props: { control: new FormControl('', Validators.required) },
    template: `
      <div style="max-width:360px">
        <fb-form-field label="Название">
          <input fbInput [formControl]="control" autocomplete="off" />
        </fb-form-field>
      </div>
    `,
  }),
  play: async ({ canvas }) => {
    const input = canvas.getByRole('textbox', { name: 'Название' });
    await userEvent.click(input);
    await userEvent.tab();
    await waitFor(() => expect(input).toHaveAttribute('aria-invalid', 'true'));
    await expect(canvas.getByText('Заполните поле')).toBeVisible();
  },
});

/** Длинное значение прокручивается внутри поля, поле не растягивается. */
export const LongText = meta.story({
  render: () => ({
    moduleMetadata: { imports: [FormField, Input] },
    template: `
      <div style="max-width:240px" data-testid="column">
        <fb-form-field label="Название">
          <input fbInput value="Очень длинное значение, которое не помещается в поле целиком" autocomplete="off" />
        </fb-form-field>
      </div>
    `,
  }),
  play: async ({ canvas, canvasElement }) => {
    const column = canvas.getByTestId('column').getBoundingClientRect();
    const box = canvasElement.querySelector('.fb-form-field__box') as HTMLElement;
    await expect(box.getBoundingClientRect().width).toBeLessThanOrEqual(column.width);
  },
});

/** Телефон, 375 px: поле во всю ширину колонки. */
export const Phone = meta.story({
  globals: { viewport: { value: 'phone' } },
  play: async ({ canvas, canvasElement }) => {
    await expect(window.innerWidth).toBeLessThanOrEqual(375);
    const column = canvas.getByTestId('column').getBoundingClientRect();
    const box = canvasElement.querySelector('.fb-form-field__box') as HTMLElement;
    await expect(box.getBoundingClientRect().width).toBe(column.width);
    await expect(box.getBoundingClientRect().height).toBeGreaterThanOrEqual(44);
  },
});
