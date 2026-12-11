import { Component, input, signal } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { TuiInput, TuiTextfield } from '@taiga-ui/core';
import { expect, userEvent, waitFor } from 'storybook/test';
import preview from '../../../../.storybook/preview';
import { Input } from '../input/input';
import { Textarea } from '../textarea/textarea';
import { FB_FIELD_CONTROL } from './field-control';
import { FormField } from './form-field';
import { TaigaFieldControl } from './taiga-field-control';

/**
 * Тестовое поле на Taiga — образец для полей следующей волны: автор пишет только шаблон.
 */
@Component({
  selector: 'fb-story-taiga-field',
  imports: [TuiTextfield, TuiInput, ReactiveFormsModule],
  providers: [{ provide: FB_FIELD_CONTROL, useExisting: StoryTaigaField }],
  template: `
    <tui-textfield class="fb-field-textfield" [tuiTextfieldCleaner]="true" [invalid]="invalid()">
      <input
        tuiInput
        autocomplete="off"
        [formControl]="innerControl"
        [id]="id()"
        [readonly]="readonly()"
        [placeholder]="placeholder()"
        [attr.aria-describedby]="describedBy()"
        [attr.aria-required]="ariaRequired()"
      />
    </tui-textfield>
  `,
})
class StoryTaigaField extends TaigaFieldControl {
  readonly placeholder = input('');
}

const meta = preview.meta({
  title: 'UI/Поле формы',
  component: FormField,
  args: {
    label: 'Название',
    hint: 'Как на этикетке',
    error: '',
    errorMessages: { required: 'Укажите название' },
    required: undefined,
    size: 'md',
  },
  argTypes: {
    size: { control: 'inline-radio', options: ['md', 'lg'] },
    required: { control: 'select', options: [undefined, true, false] },
    errorMessages: { control: 'object' },
  },
  render: (args) => ({
    moduleMetadata: { imports: [Input] },
    props: args,
    template: `
      <div style="max-width:360px">
        <fb-form-field [label]="label" [hint]="hint" [error]="error" [errorMessages]="errorMessages"
          [required]="required" [size]="size">
          <input fbInput placeholder="Цветная" autocomplete="off" />
        </fb-form-field>
      </div>
    `,
  }),
});

const box = (root: HTMLElement, index = 0) =>
  root.querySelectorAll<HTMLElement>('.fb-form-field__box')[index];

/** Все входы — на панели Controls. Подпись связана с полем, подсказка — через `aria-describedby`. */
export const Default = meta.story({
  play: async ({ canvas }) => {
    const input = canvas.getByRole('textbox', { name: 'Название' });
    const hint = canvas.getByText('Как на этикетке');
    await expect(input.getAttribute('aria-describedby')).toContain(hint.id);
    await expect(input).not.toHaveAttribute('aria-invalid');
  },
});

/** Состояния: обычное, ошибка, выключено, только чтение. Наведение — тёмная рамка. */
export const States = meta.story({
  render: () => ({
    moduleMetadata: { imports: [Input] },
    template: `
      <div style="display:grid;gap:var(--space-5);max-width:360px">
        <fb-form-field label="Обычное" hint="Подсказка под полем">
          <input fbInput placeholder="19750" autocomplete="off" />
        </fb-form-field>
        <fb-form-field label="С ошибкой" error="Без пробелов">
          <input fbInput value="AB 12" autocomplete="off" />
        </fb-form-field>
        <fb-form-field label="Выключено" hint="Сейчас поменять нельзя">
          <input fbInput value="80 х 120" disabled required autocomplete="off" />
        </fb-form-field>
        <fb-form-field label="Только чтение" hint="Считается само">
          <input fbInput value="4" readonly required autocomplete="off" />
        </fb-form-field>
      </div>
    `,
  }),
  play: async ({ canvas, canvasElement }) => {
    const invalid = canvas.getByRole('textbox', { name: 'С ошибкой' });
    await expect(invalid).toHaveAttribute('aria-invalid', 'true');
    const error = canvas.getByText('Без пробелов');
    await expect(invalid.getAttribute('aria-describedby')).toContain(error.parentElement?.id);
    await expect(error.parentElement).toHaveAttribute('aria-live', 'polite');

    const [, , disabled, readonly] = Array.from(canvasElement.querySelectorAll('fb-form-field'));
    await expect(disabled).toHaveClass('fb-form-field--disabled');
    await expect(readonly).toHaveClass('fb-form-field--readonly');
    // FIELD-35: у выключенного и только для чтения звёздочки нет.
    await expect(disabled.querySelector('.fb-form-field__required')).toBeNull();
    await expect(readonly.querySelector('.fb-form-field__required')).toBeNull();
    await expect(getComputedStyle(box(canvasElement, 3)).cursor).toBe('default');
  },
});

/** Выключенное поле: бледное, вне порядка Tab. */
export const Disabled = meta.story({
  render: () => ({
    moduleMetadata: { imports: [Input] },
    template: `
      <div style="max-width:360px">
        <fb-form-field label="Название">
          <input fbInput value="Этикетка" disabled autocomplete="off" />
        </fb-form-field>
      </div>
    `,
  }),
  play: async ({ canvas, canvasElement }) => {
    const input = canvas.getByRole('textbox', { name: 'Название' });
    await expect(input).toBeDisabled();
    await expect(Number(getComputedStyle(box(canvasElement)).opacity)).toBeLessThan(1);
    await userEvent.tab();
    await expect(input).not.toHaveFocus();
  },
});

/** Выключенная кнопка внутри рамки (например, «Показать пароль») не делает поле выключенным. */
export const DisabledButtonInside = meta.story({
  render: () => ({
    moduleMetadata: { imports: [Input] },
    template: `
      <div style="max-width:360px">
        <fb-form-field label="Пароль">
          <input fbInput type="password" autocomplete="current-password" />
          <button type="button" disabled style="margin:0 var(--space-2);align-self:center">Показать</button>
        </fb-form-field>
      </div>
    `,
  }),
  play: async ({ canvasElement }) => {
    const field = canvasElement.querySelector('fb-form-field') as HTMLElement;
    await expect(field).not.toHaveClass('fb-form-field--disabled');
    await expect(getComputedStyle(box(canvasElement)).opacity).toBe('1');
  },
});

/**
 * Фокус с клавиатуры. Обычное поле — синяя рамка `--focus-ring`, своя рамка не меняется
 * (FIELD-11). Крупное — тёмная рамка и внутренняя тень, без синей (FIELD-12).
 */
export const Focus = meta.story({
  render: () => ({
    moduleMetadata: { imports: [Input] },
    template: `
      <div style="display:grid;gap:var(--space-6);max-width:360px">
        <fb-form-field label="Обычное"><input fbInput autocomplete="off" /></fb-form-field>
        <fb-form-field label="Крупное" size="lg"><input fbInput autocomplete="off" /></fb-form-field>
      </div>
    `,
  }),
  play: async ({ canvas, canvasElement }) => {
    const md = box(canvasElement, 0);
    const lg = box(canvasElement, 1);
    const borderBefore = getComputedStyle(md).borderColor;

    await userEvent.tab();
    await expect(canvas.getByRole('textbox', { name: 'Обычное' })).toHaveFocus();
    await waitFor(() => expect(getComputedStyle(md).outlineStyle).toBe('solid'));
    await expect(getComputedStyle(md).boxShadow).toBe('none');
    await expect(getComputedStyle(md).borderColor).toBe(borderBefore);

    await userEvent.tab();
    await expect(canvas.getByRole('textbox', { name: 'Крупное' })).toHaveFocus();
    await waitFor(() => expect(getComputedStyle(lg).boxShadow).not.toBe('none'));
    await expect(getComputedStyle(lg).outlineStyle).toBe('none');
    await expect(getComputedStyle(md).outlineStyle).toBe('none');
  },
});

/** Обычное поле — ровно 48 px, как в окнах; крупное — ровно 62 px, как поле тиража. */
export const Sizes = meta.story({
  render: () => ({
    moduleMetadata: { imports: [Input] },
    template: `
      <div style="display:grid;gap:var(--space-5);max-width:360px">
        <fb-form-field label="Обычное, 48 px"><input fbInput placeholder="1,13" autocomplete="off" /></fb-form-field>
        <fb-form-field label="Крупное, 62 px" size="lg"><input fbInput placeholder="от 1000" inputmode="numeric" autocomplete="off" /></fb-form-field>
      </div>
    `,
  }),
  play: async ({ canvasElement }) => {
    await expect(box(canvasElement, 0).getBoundingClientRect().height).toBe(48);
    await expect(box(canvasElement, 1).getBoundingClientRect().height).toBe(62);
  },
});

/** Обязательное поле: звёздочка вплотную к подписи, скрыта от диктора; обязательность — у поля. */
export const Required = meta.story({
  render: () => ({
    moduleMetadata: { imports: [Input] },
    template: `
      <div style="display:grid;gap:var(--space-5);max-width:360px">
        <fb-form-field label="Имя"><input fbInput required autocomplete="off" /></fb-form-field>
        <fb-form-field label="Роль" required><input fbInput autocomplete="off" /></fb-form-field>
      </div>
    `,
  }),
  play: async ({ canvas }) => {
    // Имя для диктора — без звёздочки: она скрыта через aria-hidden.
    await expect(canvas.getByRole('textbox', { name: 'Имя' })).toBeRequired();
    await expect(canvas.getByRole('textbox', { name: 'Роль' })).toHaveAttribute(
      'aria-required',
      'true',
    );
  },
});

/** Многострочное поле со счётчиком символов. */
export const WithTextarea = meta.story({
  render: () => ({
    moduleMetadata: { imports: [Textarea] },
    template: `
      <div style="max-width:360px">
        <fb-form-field label="Наименование" hint="Как в счёте">
          <textarea fbTextarea maxlength="300" counter autocomplete="off"></textarea>
        </fb-form-field>
      </div>
    `,
  }),
  play: async ({ canvas, canvasElement }) => {
    const textarea = canvas.getByRole('textbox', { name: 'Наименование' });
    await userEvent.type(textarea, 'Этикетка');
    await waitFor(() =>
      expect(canvasElement.querySelector('.fb-form-field__counter')).toHaveTextContent('8 / 300'),
    );
  },
});

/** Длинная подпись, подсказка и ошибка переносятся, поле не шире колонки. */
export const LongText = meta.story({
  render: () => ({
    moduleMetadata: { imports: [Input] },
    template: `
      <div style="max-width:280px" data-testid="column">
        <fb-form-field
          label="Очень длинная подпись поля, которая не помещается в одну строку и переносится"
          hint="Подсказка тоже длинная: объясняет, какое значение ждёт форма и в каком виде его вводить"
          error="Ошибка из нескольких строк: значение не подходит, проверьте его и попробуйте ещё раз"
          required
        >
          <input fbInput value="Значение" autocomplete="off" />
        </fb-form-field>
      </div>
    `,
  }),
  play: async ({ canvas, canvasElement }) => {
    const column = canvas.getByTestId('column').getBoundingClientRect();
    const label = canvasElement.querySelector('.fb-form-field__label') as HTMLElement;
    const lineHeight = parseFloat(getComputedStyle(label).lineHeight);
    await expect(label.getBoundingClientRect().height).toBeGreaterThan(lineHeight * 1.5);
    await expect(box(canvasElement).getBoundingClientRect().width).toBeLessThanOrEqual(
      column.width,
    );
    await expect(label.querySelector('.fb-form-field__required')).not.toBeNull();
  },
});

/**
 * Поле на Taiga внутри обёртки: компонент со своим `tui-textfield` (класс fb-field-textfield).
 * Вид Taiga погашен, рамку рисует обёртка. `aria-invalid` пишет Taiga: `"true"`/`"false"`.
 */
export const WithTaigaField = meta.story({
  render: () => {
    const form = new FormGroup({
      title: new FormControl('', [Validators.required, Validators.maxLength(5)]),
      big: new FormControl(''),
    });
    return {
      moduleMetadata: { imports: [StoryTaigaField, ReactiveFormsModule] },
      props: {
        form,
        disable: () => form.controls.title.disable(),
        enable: () => form.controls.title.enable(),
        reset: () => form.reset(),
      },
      template: `
        <form [formGroup]="form" style="display:grid;gap:var(--space-5);max-width:360px">
          <fb-form-field label="Поле Taiga" hint="Не длиннее 5 символов">
            <fb-story-taiga-field formControlName="title" placeholder="Пункт 1" />
          </fb-form-field>
          <fb-form-field label="Поле Taiga, крупное" size="lg">
            <fb-story-taiga-field formControlName="big" />
          </fb-form-field>
          <div style="display:flex;gap:var(--space-2)">
            <button type="button" (click)="disable()">Выключить</button>
            <button type="button" (click)="enable()">Включить</button>
            <button type="button" (click)="reset()">Сбросить</button>
          </div>
        </form>
      `,
    };
  },
  play: async ({ canvas, canvasElement }) => {
    const field = canvasElement.querySelector('fb-form-field') as HTMLElement;
    const textfield = field.querySelector('tui-textfield') as HTMLElement;
    const input = canvas.getByRole('textbox', { name: 'Поле Taiga' });
    const style = getComputedStyle(input);
    await expect(style.outlineStyle).toBe('none');
    await expect(style.boxShadow).toBe('none');
    await expect(box(canvasElement, 0).getBoundingClientRect().height).toBe(48);
    await expect(box(canvasElement, 1).getBoundingClientRect().height).toBe(62);
    await expect(input).toHaveAttribute('aria-required', 'true');

    // Ошибка после ухода из поля; aria-invalid="true" пишет Taiga (вместе с классом tui-invalid).
    await userEvent.click(input);
    await userEvent.tab();
    await waitFor(() => expect(textfield).toHaveClass('tui-invalid'));
    await expect(input).toHaveAttribute('aria-invalid', 'true');
    await expect(canvas.getByText('Заполните поле')).toBeVisible();

    // После ввода и ухода — другая ошибка, aria-invalid остаётся "true".
    await userEvent.type(input, 'Слишком длинно');
    await userEvent.tab();
    await waitFor(() => expect(canvas.getByText('Не больше 5 символов')).toBeVisible());
    await waitFor(() => expect(textfield).toHaveClass('tui-invalid'));
    await expect(input).toHaveAttribute('aria-invalid', 'true');
    await expect(field).toHaveClass('fb-form-field--invalid');

    // Выключить и включить контрол.
    await userEvent.click(canvas.getByRole('button', { name: 'Выключить' }));
    await waitFor(() => expect(input).toBeDisabled());
    await expect(field).toHaveClass('fb-form-field--disabled');
    await expect(field).not.toHaveClass('fb-form-field--focused');
    await userEvent.click(canvas.getByRole('button', { name: 'Включить' }));
    await waitFor(() => expect(input).toBeEnabled());
    await expect(field).not.toHaveClass('fb-form-field--disabled');

    // Сброс формы: ошибка уходит, Taiga пишет aria-invalid="false".
    await userEvent.click(canvas.getByRole('button', { name: 'Сбросить' }));
    await waitFor(() => expect(input).toHaveAttribute('aria-invalid', 'false'));
    await expect(field).not.toHaveClass('fb-form-field--invalid');
    await expect(input).toHaveValue('');
  },
});

/**
 * Поле на Taiga без контрола: строка `error` обёртки переводит запасной контрол поля
 * в ошибку, и Taiga ставит `aria-invalid="true"`.
 */
export const TaigaFieldWithoutControl = meta.story({
  render: () => {
    const error = signal('');
    return {
      moduleMetadata: { imports: [StoryTaigaField] },
      props: {
        error,
        toggle: () => error.set(error() ? '' : 'Значение не подходит'),
      },
      template: `
        <div style="display:grid;gap:var(--space-4);max-width:360px">
          <fb-form-field label="Поле Taiga без контрола" [error]="error()">
            <fb-story-taiga-field />
          </fb-form-field>
          <button type="button" (click)="toggle()">Ошибка</button>
        </div>
      `,
    };
  },
  play: async ({ canvas, canvasElement }) => {
    const input = canvas.getByRole('textbox', { name: 'Поле Taiga без контрола' });
    const button = canvas.getByRole('button', { name: 'Ошибка' });
    await userEvent.click(button);
    await waitFor(() => expect(input).toHaveAttribute('aria-invalid', 'true'));
    await expect(canvas.getByText('Значение не подходит')).toBeVisible();

    // Ввод и уход из поля ошибку не сбрасывают.
    await userEvent.type(input, 'Пункт');
    await userEvent.tab();
    const textfield = canvasElement.querySelector('tui-textfield') as HTMLElement;
    await waitFor(() => expect(textfield).toHaveClass('tui-invalid'));
    await expect(input).toHaveAttribute('aria-invalid', 'true');

    await userEvent.click(button);
    await waitFor(() => expect(input).toHaveAttribute('aria-invalid', 'false'));
  },
});

/**
 * С `FormControl`: ошибка появляется у тронутого поля и пропадает после исправления.
 * Ошибка сервера — `control.setErrors({ server: 'Текст' })`.
 */
export const WithFormControl = meta.story({
  render: () => {
    const form = new FormGroup({
      name: new FormControl('', { validators: [Validators.required, Validators.maxLength(10)] }),
    });
    return {
      moduleMetadata: { imports: [ReactiveFormsModule, Input] },
      props: {
        form,
        messages: { required: 'Укажите название' },
        serverCheck: () => {
          form.controls.name.setErrors({ server: 'Такое название уже есть' });
          form.controls.name.markAsTouched();
        },
      },
      template: `
        <form [formGroup]="form" style="display:grid;gap:var(--space-4);max-width:360px">
          <fb-form-field label="Название" hint="Коротко, как на этикетке" [errorMessages]="messages">
            <input fbInput formControlName="name" autocomplete="off" />
          </fb-form-field>
          <button type="button" (click)="serverCheck()">Проверить на сервере</button>
        </form>
      `,
    };
  },
  play: async ({ canvas }) => {
    const input = canvas.getByRole('textbox', { name: 'Название' });
    await expect(input).toHaveAttribute('aria-required', 'true');
    await expect(input).not.toHaveAttribute('aria-invalid');
    await expect(canvas.queryByText('Укажите название')).toBeNull();

    await userEvent.click(input);
    await userEvent.tab();
    await waitFor(() => expect(input).toHaveAttribute('aria-invalid', 'true'));
    const error = canvas.getByText('Укажите название');
    await expect(input.getAttribute('aria-describedby')).toContain(error.parentElement?.id);

    await userEvent.type(input, 'Этикетка');
    await waitFor(() => expect(input).not.toHaveAttribute('aria-invalid'));

    await userEvent.click(canvas.getByRole('button', { name: 'Проверить на сервере' }));
    await waitFor(() => expect(canvas.getByText('Такое название уже есть')).toBeVisible());
    await expect(input).toHaveAttribute('aria-invalid', 'true');
  },
});

/** Телефон, 375 px: поле во всю ширину, подпись и ошибка переносятся. */
export const Phone = meta.story({
  globals: { viewport: { value: 'phone' } },
  render: () => ({
    moduleMetadata: { imports: [Input] },
    template: `
      <div style="display:grid;gap:var(--space-5)" data-testid="column">
        <fb-form-field label="Название" hint="Как на этикетке" required>
          <input fbInput autocomplete="off" />
        </fb-form-field>
        <fb-form-field label="Тираж, шт." size="lg" error="Нужно не меньше 1000 шт.">
          <input fbInput value="500" inputmode="numeric" autocomplete="off" />
        </fb-form-field>
      </div>
    `,
  }),
  play: async ({ canvas, canvasElement }) => {
    const column = canvas.getByTestId('column').getBoundingClientRect();
    await expect(window.innerWidth).toBeLessThanOrEqual(375);
    await expect(box(canvasElement, 0).getBoundingClientRect().width).toBe(column.width);
    await expect(box(canvasElement, 0).getBoundingClientRect().height).toBeGreaterThanOrEqual(44);
  },
});
