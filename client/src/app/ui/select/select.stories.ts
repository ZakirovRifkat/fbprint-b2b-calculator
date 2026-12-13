import { FormControl, FormsModule, ReactiveFormsModule, Validators } from '@angular/forms';
import { expect, screen, userEvent, waitFor, within } from 'storybook/test';
import preview from '../../../../.storybook/preview';
import { FormField } from '../form-field/form-field';
import { Select, SelectGroup, SelectOption, SelectValue } from './select';

const options: readonly SelectOption[] = [
  { value: 0, label: 'Нулевой вариант' },
  { value: 'second', label: 'Второй вариант' },
  { value: 'disabled', label: 'Недоступный вариант', disabled: true },
];

interface SelectArgs {
  options: readonly SelectOption[];
  groups: readonly SelectGroup[];
  placeholder: string;
  emptyLabel: string | null;
  noOptionsLabel: string;
  ariaLabel: string | null;
  initial: SelectValue | null;
  disabled: boolean;
  readonly: boolean;
  required: boolean;
  error: boolean;
}

const meta = preview.meta({
  title: 'UI/Список выбора',
  args: {
    options,
    groups: [],
    placeholder: 'Выберите вариант',
    emptyLabel: null,
    noOptionsLabel: 'Нет вариантов',
    ariaLabel: null,
    initial: null,
    disabled: false,
    readonly: false,
    required: false,
    error: false,
  } satisfies SelectArgs,
  render: (args: SelectArgs) => {
    const field = new FormControl<SelectValue | null>(
      { value: args.initial, disabled: args.disabled },
      args.required ? Validators.required : null,
    );
    if (args.error) {
      field.markAsTouched();
    }

    return {
      moduleMetadata: { imports: [Select, FormField, ReactiveFormsModule] },
      props: {
        field,
        items: args.options,
        sections: args.groups,
        prompt: args.placeholder,
        clearOption: args.emptyLabel,
        emptyPrompt: args.noOptionsLabel,
        fieldLabel: args.ariaLabel,
        viewOnly: args.readonly,
      },
      template: `
        <div style="max-width: var(--dialog-sm, 420px)">
          <fb-form-field label="Вариант" hint="Выберите один вариант"
            [errorMessages]="{ required: 'Укажите вариант' }">
            <fb-select [formControl]="field" [options]="items" [groups]="sections"
              [placeholder]="prompt" [emptyLabel]="clearOption" [noOptionsLabel]="emptyPrompt"
              [ariaLabel]="fieldLabel" [readonly]="viewOnly" />
          </fb-form-field>
          <output aria-label="Выбранный ключ">{{ field.value ?? 'Пусто' }}</output>
        </div>
      `,
    };
  },
});

/** Поле с отдельным ключом и видимой подписью. Escape закрывает список. */
export const Default = meta.story({
  play: async ({ canvas }) => {
    const field = canvas.getByRole('combobox', { name: 'Вариант' });
    await userEvent.tab();
    await expect(field).toHaveFocus();
    await userEvent.keyboard('{ArrowDown}');
    const first = await screen.findByRole('option', { name: 'Нулевой вариант' });
    await userEvent.keyboard('{ArrowDown}');
    await expect(first).toHaveFocus();
    await userEvent.keyboard('{ArrowDown}');
    await expect(screen.getByRole('option', { name: 'Второй вариант' })).toHaveFocus();
    await userEvent.keyboard('{Enter}');
    await expect(field).toHaveValue('Второй вариант');
    await expect(canvas.getByLabelText('Выбранный ключ')).toHaveTextContent('second');
    await expect(field).toHaveAttribute('aria-expanded', 'false');

    await userEvent.click(field);
    await expect(await screen.findByRole('option', { name: 'Второй вариант' })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    await userEvent.keyboard('{Escape}');
    await expect(field).toHaveAttribute('aria-expanded', 'false');
    await expect(field).toHaveFocus();
  },
});

/** Группы и явный пункт для очистки значения. */
export const Groups = meta.story({
  args: {
    options: [],
    initial: 0,
    emptyLabel: 'Без выбора',
    groups: [
      { label: 'Числа', options: options.slice(0, 1) },
      { label: 'Другие варианты', options: options.slice(1) },
    ],
  },
  play: async ({ canvas }) => {
    const field = canvas.getByRole('combobox', { name: 'Вариант' });
    await expect(field).toHaveValue('Нулевой вариант');
    await expect(canvas.getByLabelText('Выбранный ключ')).toHaveTextContent('0');
    await userEvent.click(field);
    const group = await screen.findByRole('group', { name: 'Другие варианты' });
    await waitFor(() =>
      expect(within(group).getByRole('option', { name: 'Недоступный вариант' })).toBeVisible(),
    );
    await expect(screen.getByRole('option', { name: 'Недоступный вариант' })).toBeDisabled();
    const clearOption = screen.getByRole('option', { name: 'Без выбора' });
    await waitFor(() => expect(getComputedStyle(clearOption).pointerEvents).toBe('auto'));
    await userEvent.click(clearOption);
    await expect(field).toHaveValue('');
    await expect(field).toHaveAttribute('aria-expanded', 'false');
    await expect(canvas.getByLabelText('Выбранный ключ')).toHaveTextContent('Пусто');
  },
});

/** Состояние ошибки и связанный с полем текст. */
export const Error = meta.story({
  args: { required: true, error: true },
  play: async ({ canvas }) => {
    const field = canvas.getByRole('combobox', { name: 'Вариант' });
    await expect(field).toHaveAttribute('aria-required', 'true');
    await expect(field).toHaveAttribute('aria-invalid', 'true');
    await expect(field).toHaveAccessibleDescription('Выберите один вариант Укажите вариант');
  },
});

/** Выключенное поле сохраняет подпись значения. */
export const Disabled = meta.story({
  args: { initial: 'second', disabled: true },
  play: async ({ canvas }) => {
    const field = canvas.getByRole('combobox', { name: 'Вариант' });
    await expect(field).toBeDisabled();
    await expect(field).toHaveValue('Второй вариант');
  },
});

/** Выбор ещё недоступен, пока список пуст. */
export const NoOptions = meta.story({
  args: { options: [] },
  play: async ({ canvas }) => {
    const field = canvas.getByLabelText('Вариант');
    await expect(field).toHaveAttribute('placeholder', 'Нет вариантов');
    await userEvent.click(field);
    await expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
  },
});

/** Длинная подпись на телефоне умещается в поле. Пункт не ниже 44 px. */
export const Phone = meta.story({
  args: {
    initial: 'long',
    options: [
      {
        value: 'long',
        label: 'Вариант с длинной подписью, которая не должна расширять поле на узком экране',
      },
    ],
  },
  globals: { viewport: { value: 'phone' } },
  play: async ({ canvas }) => {
    const field = canvas.getByRole('combobox', { name: 'Вариант' });
    await expect(window.innerWidth).toBeLessThanOrEqual(375);
    await expect(field.getBoundingClientRect().right).toBeLessThanOrEqual(window.innerWidth);
    await userEvent.click(field);
    const option = await screen.findByRole('option');
    await expect(option.getBoundingClientRect().height).toBeGreaterThanOrEqual(44);
  },
});

/** Двусторонняя привязка формы на шаблоне. */
export const TemplateForm = meta.story({
  render: () => ({
    moduleMetadata: { imports: [Select, FormField, FormsModule] },
    props: { items: options, selected: null },
    template: `
      <fb-form-field label="Вариант">
        <fb-select [options]="items" [(ngModel)]="selected" />
      </fb-form-field>
      <output aria-label="Выбранный ключ">{{ selected ?? 'Пусто' }}</output>
    `,
  }),
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getByRole('combobox', { name: 'Вариант' }));
    const option = await screen.findByRole('option', { name: 'Нулевой вариант' });
    await waitFor(() => expect(getComputedStyle(option).pointerEvents).toBe('auto'));
    await userEvent.click(option);
    await expect(canvas.getByLabelText('Выбранный ключ')).toHaveTextContent('0');
  },
});
