import { FormControl, FormsModule, ReactiveFormsModule, Validators } from '@angular/forms';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import preview from '../../../../.storybook/preview';
import { FormField } from '../form-field/form-field';
import { MultiSelect, MultiSelectOption, MultiSelectSummaryContext } from './multi-select';

interface StoryArgs {
  placeholder: string;
  ariaLabel: string;
  options: readonly MultiSelectOption[];
  selected: readonly string[];
  disabled: boolean;
  readOnly: boolean;
  error: string;
  required: boolean;
}

const meta = preview.meta({
  title: 'UI/Множественный выбор',
  args: {
    placeholder: 'Выберите варианты',
    ariaLabel: 'Категории',
    options: [
      { value: 'one', label: 'Первый вариант' },
      { value: 'two', label: 'Второй вариант' },
      { value: 'three', label: 'Недоступный вариант', disabled: true },
    ],
    selected: [],
    disabled: false,
    readOnly: false,
    error: '',
    required: false,
  } satisfies StoryArgs,
  render: (args: StoryArgs) => {
    const ctrl = new FormControl(
      { value: args.selected, disabled: args.disabled },
      { nonNullable: true, validators: args.required ? Validators.required : null },
    );
    if (args.error) {
      ctrl.markAsTouched();
      ctrl.setErrors({ server: args.error });
    }
    return {
      moduleMetadata: { imports: [FormField, MultiSelect, ReactiveFormsModule] },
      props: {
        ctrl,
        choices: args.options,
        name: args.ariaLabel,
        hint: args.placeholder,
        ro: args.readOnly,
      },
      template: `
      <fb-form-field [label]="name">
        <fb-multi-select [formControl]="ctrl" [options]="choices" [ariaLabel]="name"
          [placeholder]="hint" [readonly]="ro" />
      </fb-form-field>
    `,
    };
  },
});

export const Default = meta.story({
  play: async ({ canvas, canvasElement }) => {
    const trigger = canvas.getByRole('button', { name: /Категории/ });
    await userEvent.click(trigger);
    const page = within(canvasElement.ownerDocument.body);
    const group = await page.findByRole('group', { name: 'Варианты' });
    const options = within(group);
    const all = options.getByRole('checkbox', { name: 'Все' });
    const first = options.getByRole('checkbox', { name: 'Первый вариант' });
    await waitFor(() => expect(getComputedStyle(first).pointerEvents).toBe('auto'));
    await userEvent.click(first);
    await expect(all).toBePartiallyChecked();
    await userEvent.click(all);
    await expect(all).toBeChecked();
    await expect(trigger).toHaveTextContent('Выбрано: 2');
    await expect(options.getByRole('checkbox', { name: 'Недоступный вариант' })).not.toBeChecked();
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(group).not.toBeInTheDocument());
    await expect(trigger).toHaveFocus();
  },
});

export const Disabled = meta.story({ args: { disabled: true } });
export const ReadOnly = meta.story({ args: { readOnly: true, selected: ['one'] } });
export const Error = meta.story({ args: { error: 'Выберите хотя бы один вариант.' } });
export const Empty = meta.story({ args: { options: [], placeholder: 'Нет вариантов' } });

export const Required = meta.story({
  args: { required: true },
  play: async ({ canvas }) => {
    const trigger = canvas.getByRole('button', { name: /Категории/ });
    await expect(trigger).toHaveAccessibleDescription('Обязательное поле.');
    await expect(getComputedStyle(trigger).borderWidth).toBe('0px');
  },
});

const formatNames = ({ selected, options }: MultiSelectSummaryContext): string =>
  selected.length === options.length && options.length > 0
    ? 'все'
    : selected.map((choice) => choice.label).join(', ') || 'не выбраны';

export const CustomOptions = meta.story({
  render: () => ({
    moduleMetadata: { imports: [MultiSelect, FormsModule] },
    props: {
      model: ['one'],
      choices: [
        { value: 'one', label: 'Север', count: 1 },
        { value: 'two', label: 'Юг', count: 2 },
      ],
      formatNames,
    },
    template: `
      <fb-multi-select [(ngModel)]="model" [options]="choices"
        ariaLabel="Регионы" [formatSummary]="formatNames">
        <ng-template #fbOption let-option>
          <span>{{ option.label }} <small>Записей: {{ option.count }}</small></span>
        </ng-template>
      </fb-multi-select>
      <output aria-label="Выбранные ключи">{{ model.join(', ') }}</output>
    `,
  }),
  play: async ({ canvas, canvasElement }) => {
    const trigger = canvas.getByRole('button', { name: 'Регионы: Север' });
    await userEvent.click(trigger);
    const page = within(canvasElement.ownerDocument.body);
    const group = await page.findByRole('group', { name: 'Варианты' });
    const south = within(group).getByRole('checkbox', { name: /Юг Записей: 2/ });
    await waitFor(() => expect(getComputedStyle(south).pointerEvents).toBe('auto'));
    await userEvent.click(south);
    await expect(trigger).toHaveAccessibleName('Регионы: все');
    await expect(canvas.getByLabelText('Выбранные ключи')).toHaveTextContent('one, two');
  },
});

export const Phone = meta.story({
  globals: { viewport: { value: 'phone' } },
  args: {
    options: [
      { value: 'long', label: 'Длинное название для проверки переноса текста на телефоне' },
    ],
  },
  play: async ({ canvas, canvasElement }) => {
    await userEvent.click(canvas.getByRole('button', { name: /Категории/ }));
    const option = await within(canvasElement.ownerDocument.body).findByRole('checkbox', {
      name: /Длинное/,
    });
    await waitFor(() => expect(option).toBeVisible());
  },
});
