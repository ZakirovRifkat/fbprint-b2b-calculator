import { expect, fn, userEvent, waitFor } from 'storybook/test';
import preview from '../../../../.storybook/preview';
import { Pagination } from './pagination';

const onPage = fn<(page: number) => void>();

const meta = preview.meta({
  component: Pagination,
  title: 'UI/Страницы',
  args: {
    pageCount: 10,
    page: 1,
    label: 'Страницы списка',
    disabled: false,
  },
  render: (args) => ({
    props: {
      total: args.pageCount,
      initialPage: args.page,
      navigationLabel: args.label,
      off: args.disabled,
      onPage,
    },
    template: `
      <fb-pagination
        [pageCount]="total"
        [page]="initialPage"
        [label]="navigationLabel"
        [disabled]="off"
        (pageChange)="onPage($event)"
      />
    `,
  }),
});

/** Переход мышью или клавиатурой. Текущая страница остаётся в порядке Tab. */
export const Default = meta.story({
  play: async ({ canvas }) => {
    onPage.mockClear();
    const previous = canvas.getByRole('button', { name: 'Предыдущая страница' });
    const next = canvas.getByRole('button', { name: 'Следующая страница' });
    const first = canvas.getByRole('button', { name: 'Страница 1' });
    const second = canvas.getByRole('button', { name: 'Страница 2' });

    await expect(canvas.getByRole('navigation', { name: 'Страницы списка' })).toBeVisible();
    await expect(previous).toBeDisabled();
    await expect(first).toHaveAttribute('aria-current', 'page');
    await userEvent.tab();
    await expect(first).toHaveFocus();
    await userEvent.keyboard('{Enter}');
    await expect(onPage).not.toHaveBeenCalled();
    await userEvent.tab();
    await expect(second).toHaveFocus();
    await userEvent.keyboard(' ');
    await expect(second).toHaveAttribute('aria-current', 'page');
    await expect(second).toHaveFocus();
    await expect(onPage).toHaveBeenLastCalledWith(2);

    await userEvent.click(previous);
    await expect(first).toHaveAttribute('aria-current', 'page');
    await expect(first).toHaveFocus();
    await expect(onPage).toHaveBeenLastCalledWith(1);

    await userEvent.click(next);
    await expect(second).toHaveAttribute('aria-current', 'page');
    await expect(next).toHaveFocus();
  },
});

/** Номера по краям и вокруг текущей страницы, пропуски без кнопок. */
export const Gaps = meta.story({
  args: { page: 5 },
  globals: { viewport: { value: 'desktop' } },
  play: async ({ canvas }) => {
    const buttons = canvas.getAllByRole('button');
    await expect(window.innerWidth).toBe(1280);
    await expect(buttons.map((button) => button.textContent?.trim())).toEqual([
      '‹',
      '1',
      '4',
      '5',
      '6',
      '10',
      '›',
    ]);
    await expect(new Set(buttons.map((button) => button.getBoundingClientRect().top)).size).toBe(1);
    await expect(canvas.getAllByText('…')).toHaveLength(2);
  },
});

/** При одной странице пагинация скрыта. */
export const SinglePage = meta.story({
  args: { pageCount: 1 },
  play: async ({ canvas }) => {
    await expect(canvas.queryByRole('navigation')).not.toBeInTheDocument();
  },
});

/** После уменьшения списка вызывающий экран получает номер доступной страницы. */
export const ClampAfterRemoval = meta.story({
  render: () => ({
    props: { total: 5, selection: 5 },
    template: `
      <button type="button" (click)="total = 3">Сократить список</button>
      <output aria-label="Выбранная страница">{{ selection }}</output>
      <fb-pagination [pageCount]="total" [(page)]="selection" />
    `,
  }),
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Сократить список' }));
    await waitFor(() => expect(canvas.getByLabelText('Выбранная страница')).toHaveTextContent('3'));
    await expect(canvas.getByRole('button', { name: 'Страница 3' })).toHaveAttribute(
      'aria-current',
      'page',
    );
  },
});

/** Номер остаётся видимым, пока переходы временно недоступны. */
export const Disabled = meta.story({
  args: { page: 3, disabled: true },
  play: async ({ canvas }) => {
    for (const button of canvas.getAllByRole('button')) {
      await expect(button).toBeDisabled();
    }
    await expect(canvas.getByRole('button', { name: 'Страница 3' })).toHaveAttribute(
      'aria-current',
      'page',
    );
  },
});

/** Длинные номера в конце списка. Недоступная стрелка сохраняет размер. */
export const LongNumbers = meta.story({
  args: { page: 12345, pageCount: 12345 },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('button', { name: 'Страница 12345' })).toBeVisible();
    await expect(canvas.getByRole('button', { name: 'Следующая страница' })).toBeDisabled();
  },
});

/** До 720 px кнопки не меньше 44 px и переносятся при нехватке места. */
export const Phone = meta.story({
  args: { page: 5 },
  globals: { viewport: { value: 'phone' } },
  play: async ({ canvas }) => {
    await expect(window.innerWidth).toBeLessThanOrEqual(375);
    const row = canvas.getByRole('navigation').getBoundingClientRect();
    for (const button of canvas.getAllByRole('button')) {
      const rect = button.getBoundingClientRect();
      await expect(rect.width).toBeGreaterThanOrEqual(44);
      await expect(rect.height).toBeGreaterThanOrEqual(44);
      await expect(rect.right).toBeLessThanOrEqual(row.right);
    }
  },
});
