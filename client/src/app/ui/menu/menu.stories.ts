import { expect, fn, screen, userEvent, waitFor } from 'storybook/test';
import preview from '../../../../.storybook/preview';
import { Menu, MenuLink, MenuSelection } from './menu';

const links: readonly MenuLink[] = [
  { label: 'Пункт 1', href: '#first' },
  { label: 'Пункт 2', href: '#second' },
  { label: 'Пункт 3', href: '#third' },
];

interface MenuArgs {
  menuLabel: string;
  items: readonly MenuLink[];
  currentHref: string | null;
  open: boolean;
  selected: (selection: MenuSelection) => void;
}

const meta = preview.meta({
  title: 'UI/Выпадающее меню',
  args: {
    menuLabel: 'Разделы',
    items: links,
    currentHref: null,
    open: false,
    selected: fn((selection: MenuSelection) => selection.event.preventDefault()),
  } satisfies MenuArgs,
  render: (args: MenuArgs) => ({
    moduleMetadata: { imports: [Menu] },
    props: {
      title: args.menuLabel,
      links: args.items,
      route: args.currentHref,
      expanded: args.open,
      onSelect: args.selected,
    },
    template: `
      <div style="display:flex;justify-content:flex-end;align-items:center;gap:var(--space-4)">
        <fb-menu [menuLabel]="title" [items]="links" [currentHref]="route"
          [(open)]="expanded" (selected)="onSelect($event)" />
      </div>
      <button type="button">Вне меню</button>
    `,
  }),
});

/** Меню под кнопкой, справа. Выбор ссылки закрывает список (TABS-07a, TABS-07c). */
export const Default = meta.story({
  play: async ({ args, canvas }) => {
    const trigger = canvas.getByRole('button', { name: 'Разделы' });
    await expect(trigger).toHaveAttribute('aria-expanded', 'false');

    await userEvent.click(trigger);
    await expect(trigger).toHaveAttribute('aria-expanded', 'true');
    const first = await screen.findByRole('link', { name: 'Пункт 1' });
    await expect(first).toHaveAttribute('href', '#first');
    await waitFor(() => expect(getComputedStyle(first).pointerEvents).toBe('auto'));
    await userEvent.click(first);

    await expect(args.selected).toHaveBeenCalledWith(expect.objectContaining({ link: links[0] }));
    await expect(trigger).toHaveAttribute('aria-expanded', 'false');
    await waitFor(() => expect(screen.queryByRole('link', { name: 'Пункт 1' })).toBeNull());

    await userEvent.click(trigger);
    await screen.findByRole('link', { name: 'Пункт 1' });
    await userEvent.click(canvas.getByRole('button', { name: 'Вне меню' }));
    await waitFor(() => expect(trigger).toHaveAttribute('aria-expanded', 'false'));
  },
});

/** Текущая страница отмечена у ссылки. Повторный выбор закрывает меню (TABS-07b, TABS-07c). */
export const Current = meta.story({
  args: { currentHref: '#second', open: true },
  play: async ({ canvas }) => {
    const trigger = canvas.getByRole('button', { name: 'Разделы' });
    const current = await screen.findByRole('link', { name: 'Пункт 2' });
    await expect(trigger).toHaveClass('fb-menu__trigger--current');
    await expect(current).toHaveAttribute('aria-current', 'page');
    await expect(screen.getByRole('link', { name: 'Пункт 1' })).not.toHaveAttribute('aria-current');
    await waitFor(() => expect(getComputedStyle(current).pointerEvents).toBe('auto'));
    await userEvent.click(current);
    await expect(trigger).toHaveAttribute('aria-expanded', 'false');
  },
});

/** Enter и пробел открывают список, Tab проходит по ссылкам, Esc возвращает фокус (TABS-07c, TABS-16). */
export const Keyboard = meta.story({
  play: async ({ canvas }) => {
    const trigger = canvas.getByRole('button', { name: 'Разделы' });
    trigger.focus();
    await userEvent.keyboard('{Enter}');
    const first = await screen.findByRole('link', { name: 'Пункт 1' });
    await userEvent.tab();
    await expect(first).toHaveFocus();
    await userEvent.tab();
    await expect(screen.getByRole('link', { name: 'Пункт 2' })).toHaveFocus();
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(trigger).toHaveAttribute('aria-expanded', 'false'));
    await expect(trigger).toHaveFocus();

    await userEvent.keyboard(' ');
    await waitFor(() => expect(trigger).toHaveAttribute('aria-expanded', 'true'));
    await screen.findByRole('link', { name: 'Пункт 1' });
    await userEvent.tab();
    await userEvent.tab();
    await userEvent.tab();
    await userEvent.tab();
    await expect(canvas.getByRole('button', { name: 'Вне меню' })).toHaveFocus();
    await expect(trigger).toHaveAttribute('aria-expanded', 'false');
  },
});

/** Пустой список скрывает кнопку и исключает её из обхода Tab (TABS-16). */
export const Empty = meta.story({
  args: { items: [] },
  play: async ({ canvas }) => {
    await expect(canvas.queryByRole('button', { name: 'Разделы' })).toBeNull();
  },
});

/** Длинные подписи переносятся внутри выпадающего списка. */
export const LongText = meta.story({
  args: {
    menuLabel: 'Дополнительные разделы',
    items: [{ label: 'Очень длинное название пункта выпадающего меню', href: '#long' }],
    open: true,
  },
  play: async () => {
    const link = await screen.findByRole('link', { name: /Очень длинное название/ });
    await expect(link.scrollWidth).toBeLessThanOrEqual(link.clientWidth);
  },
});

/** На телефоне список остаётся внутри окна, а кнопка и ссылки удобны для касания (TABS-19). */
export const Phone = meta.story({
  globals: { viewport: { value: 'phone' } },
  args: { open: true },
  play: async ({ canvas }) => {
    await expect(window.innerWidth).toBeLessThanOrEqual(375);
    const trigger = canvas.getByRole('button', { name: 'Разделы' });
    const group = await screen.findByRole('group', { name: 'Разделы' });
    await waitFor(() => {
      const box = group.getBoundingClientRect();
      const button = trigger.getBoundingClientRect();
      expect(box.width).toBeGreaterThan(0);
      expect(box.left).toBeGreaterThanOrEqual(0);
      expect(box.right).toBeLessThanOrEqual(window.innerWidth);
      expect(box.top).toBeGreaterThanOrEqual(button.bottom);
      expect(button.height).toBeGreaterThanOrEqual(44);
    });
  },
});
