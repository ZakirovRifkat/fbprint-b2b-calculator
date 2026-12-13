import { ChangeDetectionStrategy, Component, TemplateRef, inject, viewChild } from '@angular/core';
import { FormControl, FormsModule, ReactiveFormsModule } from '@angular/forms';
import { provideRouter } from '@angular/router';
import { applicationConfig } from '@storybook/angular-vite';
import { expect, fn, userEvent, waitFor, within } from 'storybook/test';
import preview from '../../../../.storybook/preview';
import { DialogContent, FbDialog } from '../dialog/dialog';
import { FormField } from '../form-field/form-field';
import { Autocomplete, AutocompleteItem } from './autocomplete';

const items: readonly AutocompleteItem[] = [
  { id: 'a', label: 'Первый вариант', detail: 'Код 01' },
  { id: 'b', label: 'Недоступный вариант', disabled: true },
  { id: 'c', label: 'Третий вариант', detail: 'Код 03' },
];

interface StoryArgs {
  query: string;
  items: readonly AutocompleteItem[];
  placeholder: string;
  ariaLabel: string;
  loading: boolean;
  disabled: boolean;
  readOnly: boolean;
  required: boolean;
  size: 'sm' | 'md' | 'lg';
  listLabel: string;
  emptyText: string;
  loadingText: string;
  onSelected: (item: AutocompleteItem) => void;
}

const meta = preview.meta({
  title: 'UI/Автодополнение',
  args: {
    query: '',
    items,
    placeholder: 'Начните вводить',
    ariaLabel: 'Поиск',
    loading: false,
    disabled: false,
    readOnly: false,
    required: false,
    size: 'lg',
    listLabel: 'Варианты',
    emptyText: 'Ничего не найдено.',
    loadingText: 'Загружаем…',
    onSelected: fn(),
  } satisfies StoryArgs,
  argTypes: {
    size: { options: ['sm', 'md', 'lg'], control: 'select' },
    onSelected: { control: false },
  },
  render: (args: StoryArgs) => ({
    moduleMetadata: { imports: [Autocomplete] },
    props: {
      text: args.query,
      choices: args.items,
      hint: args.placeholder,
      label: args.ariaLabel,
      pending: args.loading,
      off: args.disabled,
      ro: args.readOnly,
      req: args.required,
      fieldSize: args.size,
      popupLabel: args.listLabel,
      empty: args.emptyText,
      waiting: args.loadingText,
      select: args.onSelected,
    },
    template: `
      <fb-autocomplete [query]="text" [items]="choices" [placeholder]="hint" [ariaLabel]="label"
        [loading]="pending" [disabled]="off" [readonly]="ro" [required]="req"
        [size]="fieldSize" [listLabel]="popupLabel" [emptyText]="empty" [loadingText]="waiting"
        (selected)="select($event)" />
    `,
  }),
});

export const Default = meta.story({
  play: async ({ canvas, canvasElement, args }) => {
    const input = canvas.getByRole('combobox', { name: args.ariaLabel });
    const page = within(canvasElement.ownerDocument.body);
    await userEvent.tab();
    await expect(input).toHaveFocus();
    const list = await page.findByRole('listbox', { name: args.listLabel });
    await expect(input).toHaveAttribute('aria-controls', list.id);
    await userEvent.keyboard('{ArrowDown}{ArrowDown}');
    const third = within(list).getByRole('option', { name: /Третий вариант/ });
    await expect(input).toHaveAttribute('aria-activedescendant', third.id);
    await expect(input).toHaveFocus();
    await userEvent.keyboard('{Enter}');
    await expect(args.onSelected).toHaveBeenCalledWith(items[2]);
    await waitFor(() => expect(list).not.toBeInTheDocument());
  },
});

export const Escape = meta.story({
  args: { query: 'Первый' },
  play: async ({ canvas, canvasElement, args }) => {
    const input = canvas.getByRole('combobox', { name: args.ariaLabel });
    const page = within(canvasElement.ownerDocument.body);
    await userEvent.click(input);
    await page.findByRole('listbox', { name: args.listLabel });
    await userEvent.keyboard('{Escape}');
    await expect(input).toHaveFocus();
    await expect(input).toHaveValue(args.query);
    await expect(input).toHaveAttribute('aria-expanded', 'false');
  },
});

export const NoResults = meta.story({
  args: { items: [], query: 'Неизвестный' },
  play: async ({ canvas, canvasElement, args }) => {
    await userEvent.click(canvas.getByRole('combobox', { name: args.ariaLabel }));
    const page = within(canvasElement.ownerDocument.body);
    await expect(await page.findByText(args.emptyText)).toBeVisible();
    await expect(page.queryByRole('listbox')).not.toBeInTheDocument();
  },
});

export const Loading = meta.story({
  args: { loading: true },
  play: async ({ canvas, canvasElement, args }) => {
    await userEvent.click(canvas.getByRole('combobox', { name: args.ariaLabel }));
    await expect(
      await within(canvasElement.ownerDocument.body).findByText(args.loadingText),
    ).toBeVisible();
  },
});

export const Disabled = meta.story({ args: { disabled: true } });

export const ReactiveForm = meta.story({
  render: () => ({
    moduleMetadata: { imports: [Autocomplete, FormField, ReactiveFormsModule] },
    props: { ctrl: new FormControl('Исходный текст', { nonNullable: true }), choices: items },
    template: `
      <fb-form-field label="Найти вариант">
        <fb-autocomplete [formControl]="ctrl" [items]="choices" />
      </fb-form-field>
      <output aria-label="Значение формы">{{ ctrl.value }}</output>
    `,
  }),
  play: async ({ canvas }) => {
    const field = canvas.getByRole('combobox', { name: 'Найти вариант' });
    await expect(field).toHaveValue('Исходный текст');
    await userEvent.clear(field);
    await userEvent.type(field, 'Первый');
    await expect(canvas.getByLabelText('Значение формы')).toHaveTextContent('Первый');
    await userEvent.keyboard('{ArrowDown}{Enter}');
    await expect(field).toHaveValue('');
    await expect(canvas.getByLabelText('Значение формы').textContent).toBe('');
  },
});

export const NgModel = meta.story({
  render: () => ({
    moduleMetadata: { imports: [Autocomplete, FormsModule] },
    props: { model: 'Исходный текст', choices: items },
    template: `
      <fb-autocomplete [(ngModel)]="model" [items]="choices" ariaLabel="Найти вариант" />
      <output aria-label="Значение модели">{{ model }}</output>
    `,
  }),
  play: async ({ canvas }) => {
    const field = canvas.getByRole('combobox', { name: 'Найти вариант' });
    await expect(field).toHaveValue('Исходный текст');
    await userEvent.clear(field);
    await userEvent.type(field, 'Новый текст');
    await expect(canvas.getByLabelText('Значение модели')).toHaveTextContent('Новый текст');
  },
});

@Component({
  selector: 'fb-autocomplete-dialog-demo',
  imports: [Autocomplete],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <button type="button" (click)="open()">Открыть окно поиска</button>
    <ng-template #content>
      <fb-autocomplete [items]="choices" ariaLabel="Найти вариант" />
    </ng-template>
  `,
})
class AutocompleteDialogDemo {
  private readonly dialog = inject(FbDialog);
  private readonly content = viewChild.required<TemplateRef<DialogContent<void>>>('content');
  protected readonly choices = items;

  protected open(): void {
    void this.dialog.open(this.content(), { title: 'Окно поиска' });
  }
}

export const InDialog = meta.story({
  decorators: [applicationConfig({ providers: [provideRouter([])] })],
  render: () => ({
    moduleMetadata: { imports: [AutocompleteDialogDemo] },
    template: `<fb-autocomplete-dialog-demo />`,
  }),
  play: async ({ canvas, canvasElement }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Открыть окно поиска' }));
    const page = within(canvasElement.ownerDocument.body);
    const dialog = await page.findByRole('dialog', { name: 'Окно поиска' });
    const input = within(dialog).getByRole('combobox', { name: 'Найти вариант' });
    await userEvent.click(input);
    const firstOption = await within(dialog).findByRole('option', { name: /Первый вариант/ });
    await expect(firstOption).toBeVisible();
    await waitFor(() => {
      const bounds = firstOption.getBoundingClientRect();
      const hit = firstOption.ownerDocument.elementFromPoint(
        bounds.left + bounds.width / 2,
        bounds.top + bounds.height / 2,
      );
      expect(firstOption.contains(hit)).toBe(true);
    });
    await userEvent.click(firstOption);
    await waitFor(() => expect(firstOption).not.toBeInTheDocument());
    await expect(dialog).toBeVisible();
    await expect(input).toHaveFocus();
  },
});

export const Phone = meta.story({
  globals: { viewport: { value: 'phone' } },
  args: {
    items: [
      {
        id: 'long',
        label: 'Длинное название варианта, которое занимает несколько строк на телефоне',
      },
    ],
  },
  play: async ({ canvas, canvasElement, args }) => {
    await userEvent.click(canvas.getByRole('combobox', { name: args.ariaLabel }));
    await expect(await within(canvasElement.ownerDocument.body).findByRole('option')).toBeVisible();
  },
});
