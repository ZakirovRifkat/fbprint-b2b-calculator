import { FormControl, ReactiveFormsModule, Validators } from '@angular/forms';
import { expect, userEvent, waitFor } from 'storybook/test';
import preview from '../../../../.storybook/preview';
import { FormField } from '../form-field/form-field';
import { Textarea } from './textarea';

/** Аргументы историй: входы многострочного поля. */
interface TextareaStoryArgs {
  /** Высота в строках. */
  rows: number;
  /** Наибольшая длина. */
  maxlength: number;
  /** Показать счётчик символов. */
  counter: boolean;
  /** Выключено. */
  disabled: boolean;
  /** Только чтение. */
  readonly: boolean;
}

const meta = preview.meta({
  title: 'UI/Многострочное поле',
  args: {
    rows: 3,
    maxlength: 300,
    counter: true,
    disabled: false,
    readonly: false,
  } satisfies TextareaStoryArgs,
  render: (args: TextareaStoryArgs) => ({
    moduleMetadata: { imports: [FormField, Textarea] },
    // Свои имена свойств истории: аргументы не должны совпасть со свойствами директивы.
    props: {
      lines: args.rows,
      limit: args.maxlength,
      withCounter: args.counter,
      off: args.disabled,
      ro: args.readonly,
    },
    template: `
      <div style="max-width:360px" data-testid="column">
        <fb-form-field label="Наименование" hint="Как в счёте">
          <textarea fbTextarea [rows]="lines" [maxlength]="limit" [counter]="withCounter"
            [disabled]="off" [readonly]="ro" autocomplete="off"></textarea>
        </fb-form-field>
      </div>
    `,
  }),
});

const counterOf = (root: HTMLElement) => root.querySelector('.fb-form-field__counter');

/** Три строки, счётчик символов; всё — на панели Controls. */
export const Default = meta.story({
  play: async ({ canvas, canvasElement }) => {
    const textarea = canvas.getByRole('textbox', { name: 'Наименование' });
    await expect(textarea).toHaveAttribute('rows', '3');
    await userEvent.type(textarea, 'Этикетка');
    await waitFor(() => expect(counterOf(canvasElement)).toHaveTextContent('8 / 300'));
  },
});

/** Без счётчика. */
export const WithoutCounter = meta.story({
  args: { counter: false },
  play: async ({ canvasElement }) => {
    await expect(counterOf(canvasElement)).toBeNull();
  },
});

/** Выключено. */
export const Disabled = meta.story({
  args: { disabled: true },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('textbox', { name: 'Наименование' })).toBeDisabled();
  },
});

/** Только чтение: фон --paper-soft, приглушённый текст. */
export const Readonly = meta.story({
  args: { readonly: true },
  play: async ({ canvas, canvasElement }) => {
    await expect(canvas.getByRole('textbox', { name: 'Наименование' })).toHaveAttribute('readonly');
    await expect(canvasElement.querySelector('fb-form-field')).toHaveClass(
      'fb-form-field--readonly',
    );
  },
});

/** Ошибка `FormControl` после ухода из поля; счётчик следит за `setValue`. */
export const Error = meta.story({
  render: () => {
    const control = new FormControl('', [Validators.required]);
    return {
      moduleMetadata: { imports: [FormField, Textarea, ReactiveFormsModule] },
      props: { control, fill: () => control.setValue('Пункт 1') },
      template: `
        <div style="display:grid;gap:var(--space-4);max-width:360px">
          <fb-form-field label="Наименование" [errorMessages]="{ required: 'Укажите наименование' }">
            <textarea fbTextarea [formControl]="control" maxlength="300" counter></textarea>
          </fb-form-field>
          <button type="button" (click)="fill()">Заполнить</button>
        </div>
      `,
    };
  },
  play: async ({ canvas, canvasElement }) => {
    const textarea = canvas.getByRole('textbox', { name: 'Наименование' });
    await userEvent.click(textarea);
    await userEvent.tab();
    await waitFor(() => expect(textarea).toHaveAttribute('aria-invalid', 'true'));
    await expect(canvas.getByText('Укажите наименование')).toBeVisible();
    await userEvent.click(canvas.getByRole('button', { name: 'Заполнить' }));
    await waitFor(() => expect(counterOf(canvasElement)).toHaveTextContent('7 / 300'));
    await expect(textarea).not.toHaveAttribute('aria-invalid');
  },
});

/** Длинный текст переносится; поле тянется только по высоте. */
export const LongText = meta.story({
  render: () => ({
    moduleMetadata: { imports: [FormField, Textarea] },
    template: `
      <div style="max-width:280px">
        <fb-form-field label="Наименование">
          <textarea fbTextarea autocomplete="off">Очень длинное наименование, которое занимает несколько строк и не помещается в три строки поля, поэтому появляется прокрутка внутри</textarea>
        </fb-form-field>
      </div>
    `,
  }),
  play: async ({ canvas }) => {
    const textarea = canvas.getByRole('textbox', { name: 'Наименование' });
    await expect(getComputedStyle(textarea).resize).toBe('vertical');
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
  },
});
