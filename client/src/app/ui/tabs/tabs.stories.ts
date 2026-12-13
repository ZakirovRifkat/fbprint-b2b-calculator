import { moduleMetadata } from '@storybook/angular-vite';
import { expect, fn, userEvent } from 'storybook/test';
import preview from '../../../../.storybook/preview';
import { TabLink, Tabs } from './tabs';

const visit = fn((event: MouseEvent) => event.preventDefault());

const meta = preview.meta({
  title: 'UI/Вкладки разделов',
  component: Tabs,
  subcomponents: { TabLink },
  decorators: [moduleMetadata({ imports: [TabLink] })],
  args: { navigationLabel: 'Разделы', totalCount: 12, activeSection: 'overview' } as never,
  argTypes: {
    navigationLabel: { control: 'text', name: 'ariaLabel' },
    totalCount: { control: 'number', name: 'count' },
    activeSection: { control: 'inline-radio', options: ['overview', 'history', 'settings'] },
  } as never,
  render: (args) => ({
    props: { ...args, visit },
    template: `
      <fb-tabs [ariaLabel]="navigationLabel">
        <a fbTabLink href="#overview" [attr.aria-current]="activeSection === 'overview' ? 'page' : null"
          (click)="visit($event)">Обзор</a>
        <a fbTabLink href="#history" [count]="totalCount"
          [attr.aria-current]="activeSection === 'history' ? 'page' : null"
          (click)="visit($event)">История</a>
        <a fbTabLink href="#settings" [attr.aria-current]="activeSection === 'settings' ? 'page' : null"
          (click)="visit($event)">Настройки</a>
      </fb-tabs>
    `,
  }),
});

/** Обычная навигация: Tab переводит фокус, Enter активирует ссылку (TABS-13). */
export const Default = meta.story({
  play: async ({ canvas }) => {
    visit.mockClear();
    await expect(canvas.getByRole('navigation', { name: 'Разделы' })).toBeVisible();
    const overview = canvas.getByRole('link', { name: 'Обзор' });
    const history = canvas.getByRole('link', { name: 'История 12' });
    await expect(overview).toHaveAttribute('aria-current', 'page');
    await expect(history).not.toHaveAttribute('aria-current');
    await expect(history).toHaveAttribute('href', '#history');

    await userEvent.tab();
    await expect(overview).toHaveFocus();
    await userEvent.tab();
    await expect(history).toHaveFocus();
    await userEvent.keyboard('{Enter}');
    await expect(visit).toHaveBeenCalledTimes(1);
    await expect((visit.mock.calls[0][0].target as HTMLElement).closest('a')).toBe(history);
  },
});

/** Если число равно нулю, вкладка остаётся без метки (TABS-09). */
export const WithoutCount = meta.story({
  args: { totalCount: 0, activeSection: 'history' } as never,
  play: async ({ canvas, canvasElement }) => {
    await expect(canvas.getByRole('link', { name: 'История' })).toHaveAttribute(
      'aria-current',
      'page',
    );
    await expect(canvasElement.querySelector('fb-badge')).toBeNull();
  },
});

/** Длинная подпись и счётчик помещаются в узкую колонку. */
export const LongText = meta.story({
  render: () => ({
    template: `
      <div style="max-width:260px">
        <fb-tabs>
          <a fbTabLink href="#overview" aria-current="page">Обзор</a>
          <a fbTabLink href="#settings" [count]="123">
            Оченьдлинноеназваниеразделакотороеумещаетсявнесколькострок
          </a>
        </fb-tabs>
      </div>
    `,
  }),
  play: async ({ canvas }) => {
    const navigation = canvas.getByRole('navigation', { name: 'Разделы' });
    await expect(navigation.scrollWidth).toBeLessThanOrEqual(navigation.clientWidth);
    await expect(canvas.getByText('123')).toBeVisible();
  },
});

/** Телефон: равная ширина ссылок, область на всю строку, метка 18 px (TABS-19). */
export const Phone = meta.story({
  globals: { viewport: { value: 'phone' } },
  play: async ({ canvas, canvasElement }) => {
    await expect(window.innerWidth).toBeLessThanOrEqual(375);
    const navigation = canvas.getByRole('navigation', { name: 'Разделы' });
    const tabsHost = canvasElement.querySelector('fb-tabs') as HTMLElement;
    await expect(navigation.clientWidth).toBe(tabsHost.clientWidth - 2);
    const links = canvas.getAllByRole('link');
    const firstLink = links[0].getBoundingClientRect();
    for (const link of links) {
      const rect = link.getBoundingClientRect();
      await expect(rect.top).toBe(firstLink.top);
      await expect(rect.width).toBeCloseTo(firstLink.width, 1);
      await expect(rect.height).toBeGreaterThanOrEqual(44);
    }
    const badge = navigation.querySelector('fb-badge') as HTMLElement;
    await expect(badge.getBoundingClientRect().height).toBe(18);
  },
});
