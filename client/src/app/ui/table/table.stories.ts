import { expect, fn, userEvent, waitFor, within } from 'storybook/test';
import preview from '../../../../.storybook/preview';
import { Table, TableCell, TableColumn, TableRowDetail, TableSort } from './table';

interface Item {
  id: string;
  name: string;
  group: string;
  score: number;
}

const rows: readonly Item[] = [
  { id: 'a', name: 'Первый пункт', group: 'Группа А', score: 15 },
  { id: 'b', name: 'Второй пункт', group: 'Группа Б', score: 24 },
];
const columns: readonly TableColumn<Item>[] = [
  { key: 'name', label: 'Название', sortable: true, width: '40%', rowHeader: true },
  { key: 'group', label: 'Группа' },
  { key: 'score', label: 'Баллы', align: 'end', sortable: true },
];

interface StoryArgs {
  rows: readonly Item[];
  columns: readonly TableColumn<Item>[];
  label: string;
  loading: boolean;
  clickable: boolean;
  emptyVariant: 'empty' | 'not-found';
  emptyText: string;
  pageCount: number;
  page: number;
  sort: TableSort | null;
  highlightedKey: string | null;
  highlightRevision: number;
  onOpen: (row: Item) => void;
  onSort: (sort: TableSort | null) => void;
  onPage: (page: number) => void;
}

const meta = preview.meta({
  title: 'UI/Таблица',
  args: {
    rows,
    columns,
    label: 'Список пунктов',
    loading: false,
    clickable: true,
    emptyVariant: 'empty',
    emptyText: '',
    pageCount: 3,
    page: 1,
    sort: null,
    highlightedKey: null,
    highlightRevision: 0,
    onOpen: fn(),
    onSort: fn(),
    onPage: fn(),
  } satisfies StoryArgs,
  argTypes: {
    emptyVariant: { options: ['empty', 'not-found'], control: 'select' },
    onOpen: { control: false },
    onSort: { control: false },
    onPage: { control: false },
  },
  render: (args: StoryArgs) => ({
    moduleMetadata: { imports: [Table, TableCell, TableRowDetail] },
    props: {
      entries: args.rows,
      fields: args.columns,
      tableName: args.label,
      pending: args.loading,
      actionable: args.clickable,
      emptyKind: args.emptyVariant,
      message: args.emptyText,
      pages: args.pageCount,
      currentPage: args.page,
      order: args.sort,
      mark: args.highlightedKey,
      revision: args.highlightRevision,
      keyOf: (item: Item) => item.id,
      nameOf: (item: Item) => `Открыть: ${item.name}`,
      opened: args.onOpen,
      sorted: args.onSort,
      moved: args.onPage,
    },
    template: `
      <fb-table #itemsTable [rows]="entries" [columns]="fields" [label]="tableName" [rowKey]="keyOf"
        [loading]="pending" [clickable]="actionable" [rowLabel]="nameOf"
        [emptyVariant]="emptyKind" [emptyText]="message" [pageCount]="pages" [page]="currentPage"
        [sort]="order" [highlightedKey]="mark" [highlightRevision]="revision"
        (rowActivated)="opened($event)"
        (sortChange)="sorted($event)" (pageChange)="moved($event)">
        <ng-template fbCell="group" [fbCellFor]="itemsTable" let-row><strong>{{ row.group }}</strong></ng-template>
        <ng-template fbRowDetail [fbRowDetailFor]="itemsTable" let-row>Подробности: {{ row.name }}</ng-template>
      </fb-table>
    `,
  }),
});

export const Default = meta.story({
  play: async ({ canvas, args }) => {
    const table = canvas.getByRole('table', { name: args.label });
    const ui = within(table);
    const sort = ui.getByRole('button', { name: 'Название' });
    await userEvent.click(sort);
    await expect(args.onSort).toHaveBeenCalledWith({ key: 'name', direction: 'ascending' });
    await expect(ui.getByRole('columnheader', { name: 'Название' })).toHaveAttribute(
      'aria-sort',
      'ascending',
    );
    await userEvent.keyboard('{Enter}');
    await expect(args.onSort).toHaveBeenCalledWith({ key: 'name', direction: 'descending' });
    await userEvent.keyboard('{Enter}');
    await expect(args.onSort).toHaveBeenLastCalledWith(null);
    await expect(ui.getByRole('columnheader', { name: 'Название' })).not.toHaveAttribute(
      'aria-sort',
    );

    const first = ui.getByRole('row', { name: /Первый пункт/ });
    await expect(within(first).getByRole('rowheader', { name: 'Первый пункт' })).toHaveAttribute(
      'scope',
      'row',
    );
    await expect(within(first).getByText('Группа А').tagName).toBe('STRONG');
    await userEvent.click(within(first).getByRole('button', { name: 'Подробнее' }));
    await expect(ui.getByText('Подробности: Первый пункт')).toBeVisible();
    await userEvent.click(within(first).getByRole('button', { name: 'Открыть: Первый пункт' }));
    await expect(args.onOpen).toHaveBeenCalledOnce();
    await expect(args.onOpen).toHaveBeenCalledWith(rows[0]);
    const next = canvas.getByRole('button', { name: 'Следующая страница' });
    await userEvent.click(next);
    await expect(args.onPage).toHaveBeenCalledWith(2);
  },
});

export const Loading = meta.story({
  args: { loading: true },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('table')).toHaveAttribute('aria-busy', 'true');
    await expect(canvas.getByRole('status')).toHaveTextContent('Загружаем');
  },
});

export const Empty = meta.story({ args: { rows: [], pageCount: 0 } });
export const NotFound = meta.story({
  args: { rows: [], pageCount: 3, emptyVariant: 'not-found' },
  play: async ({ canvas }) => {
    await expect(canvas.getByText('Ничего не найдено.')).toBeVisible();
    await expect(canvas.queryByRole('navigation')).not.toBeInTheDocument();
  },
});

export const Highlight = meta.story({
  args: { highlightedKey: 'a' },
  render: () => ({
    moduleMetadata: { imports: [Table] },
    props: {
      entries: rows,
      fields: columns,
      keyOf: (item: Item) => item.id,
      revision: 0,
      visible: true,
    },
    template: `
      <button type="button" (click)="revision = revision + 1">Обновить строку</button>
      <button type="button" (click)="visible = !visible">Переключить строки</button>
      <fb-table [rows]="visible ? entries : []" [columns]="fields" [rowKey]="keyOf"
        highlightedKey="a" [highlightRevision]="revision" />
    `,
  }),
  play: async ({ canvas }) => {
    const row = canvas.getByRole('row', { name: /Первый пункт/ });
    const trigger = canvas.getByRole('button', { name: 'Обновить строку' });
    await userEvent.click(trigger);
    await waitFor(() => expect(row.getAnimations()).toHaveLength(1));
    const first = row.getAnimations()[0];
    await userEvent.click(trigger);
    await waitFor(() => {
      const animations = row.getAnimations();
      expect(animations).toHaveLength(1);
      expect(animations[0]).not.toBe(first);
    });
    const toggle = canvas.getByRole('button', { name: 'Переключить строки' });
    await userEvent.click(toggle);
    await expect(row).not.toBeInTheDocument();
    await userEvent.click(toggle);
    const restored = canvas.getByRole('row', { name: /Первый пункт/ });
    await expect(restored.getAnimations()).toHaveLength(0);
  },
});

export const Phone = meta.story({
  globals: { viewport: { value: 'phone' } },
  args: {
    columns: [
      { ...columns[0], mobile: { order: -2, gridColumn: '1 / 3' } },
      { ...columns[1], mobile: { hidden: true } },
      { ...columns[2], mobile: { order: -1, gridColumn: '3', labelHidden: true } },
    ],
    rows: [
      {
        id: 'long',
        name: 'Название пункта, занимающее несколько строк на телефоне',
        group: 'Группа',
        score: 4,
      },
    ],
  },
  play: async ({ canvas }) => {
    const row = canvas.getByRole('row', { name: /Название пункта/ });
    await expect(getComputedStyle(row).display).toBe('grid');
    const rowHeader = within(row).getByRole('rowheader');
    const score = within(row).getByRole('cell', { name: '4' });
    await expect(score.querySelector('.mobile-label')).not.toBeInTheDocument();
    await expect(within(row).queryByRole('cell', { name: 'Группа' })).not.toBeInTheDocument();
    await expect(getComputedStyle(rowHeader).order).toBe('-2');
    await expect(getComputedStyle(score).gridColumnStart).toBe('3');
    await expect(score.getBoundingClientRect().top).toBe(rowHeader.getBoundingClientRect().top);
    const bounds = row.getBoundingClientRect();
    await expect(bounds.right).toBeLessThanOrEqual(375);
  },
});
