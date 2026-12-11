import { expect, fn, userEvent } from 'storybook/test';
import preview from '../../../../.storybook/preview';
import { Button } from '../button/button';
import { Icon } from '../icon/icon';
import { Card, CardFooter, CardHeader } from './card';

const meta = preview.meta({
  title: 'UI/Карточка',
  component: Card,
  subcomponents: { CardHeader, CardFooter },
  args: {
    heading: 'Заголовок',
    subheading: 'Подзаголовок',
    headingLevel: 2,
    padding: 'default',
    footerDivider: false,
    interactive: false,
    activate: fn(),
  },
  argTypes: {
    headingLevel: { control: 'inline-radio', options: [2, 3, 4] },
    padding: { control: 'inline-radio', options: ['default', 'compact', 'none'] },
  },
  render: (args) => ({
    props: args,
    template: `
      <fb-card [heading]="heading" [subheading]="subheading" [headingLevel]="headingLevel"
        [padding]="padding" [footerDivider]="footerDivider" [interactive]="interactive"
        (activate)="activate()">
        Содержимое карточки: текст, поля, таблица.
      </fb-card>
    `,
  }),
});

/** Карточка с настройками на панели Controls. */
export const Default = meta.story({
  play: async ({ canvas, canvasElement }) => {
    await expect(canvas.getByRole('heading', { level: 2, name: 'Заголовок' })).toBeVisible();
    await expect(canvas.queryByRole('button')).toBeNull();
    await expect(canvasElement.querySelector('fb-card')).not.toHaveAttribute('title');
  },
});

/** Обычная карточка не реагирует на клик: события `activate` нет. */
export const NotInteractive = meta.story({
  play: async ({ canvasElement, args }) => {
    await userEvent.click(canvasElement.querySelector('fb-card') as HTMLElement);
    await expect(args.activate).not.toHaveBeenCalled();
  },
});

/** Три вида отступов: `default`, `compact`, `none` (превью вровень с краем, углы обрезаны). */
export const Paddings = meta.story({
  render: () => ({
    template: `
      <div style="display:grid;gap:var(--space-4);grid-template-columns:repeat(auto-fill,minmax(250px,1fr));max-width:820px">
        <fb-card heading="default" subheading="--space-8 / --pad-card / --space-9">Большая панель.</fb-card>
        <fb-card padding="compact" heading="compact" subheading="Отступ 16 px, радиус 12 px" [headingLevel]="3">
          Карточка в сетке.
        </fb-card>
        <fb-card padding="none">
          <div style="aspect-ratio:4/3;background:var(--tint);border-bottom:var(--border-soft)"></div>
          <div style="padding:var(--space-4)">
            <h3 style="margin:0;font-size:var(--text-md)">none</h3>
            <p style="margin:0;color:var(--muted)">Превью вровень с краем.</p>
          </div>
        </fb-card>
      </div>
    `,
  }),
  play: async ({ canvasElement }) => {
    const cards = canvasElement.querySelectorAll('fb-card');
    await expect(cards[0]).toHaveClass('fb-card--padding-default');
    await expect(cards[1]).toHaveClass('fb-card--padding-compact');
    await expect(getComputedStyle(cards[2]).overflow).toBe('hidden');
    await expect(getComputedStyle(cards[2]).paddingTop).toBe('0px');
  },
});

/**
 * Уровни заголовка и подпись. `role="region"` на теге — карточка становится областью,
 * подписанной заголовком через `aria-labelledby`.
 */
export const HeadingLevels = meta.story({
  render: () => ({
    template: `
      <div style="display:grid;gap:var(--space-4);max-width:720px">
        <fb-card heading="Уровень 2" role="region">h2 по умолчанию, область с подписью.</fb-card>
        <fb-card heading="Уровень 3" [headingLevel]="3" padding="compact">h3</fb-card>
        <fb-card heading="Уровень 4" [headingLevel]="4" padding="compact">h4</fb-card>
      </div>
    `,
  }),
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('heading', { level: 2, name: 'Уровень 2' })).toBeVisible();
    await expect(canvas.getByRole('heading', { level: 3, name: 'Уровень 3' })).toBeVisible();
    await expect(canvas.getByRole('heading', { level: 4, name: 'Уровень 4' })).toBeVisible();
    await expect(canvas.getByRole('region', { name: 'Уровень 2' })).toBeVisible();
  },
});

/** Без заголовка: только содержимое. Так выглядит карточка с одной строкой текста. */
export const WithoutHeader = meta.story({
  render: () => ({
    template: `
      <fb-card style="max-width:720px">
        <p style="margin:0;color:var(--muted)">Все пункты обработаны.</p>
      </fb-card>
    `,
  }),
  play: async ({ canvas }) => {
    await expect(canvas.queryByRole('heading')).toBeNull();
  },
});

/**
 * Слоты: справа от заголовка — кнопка или подпись, внизу — действия. Подвал прижат к низу.
 * Линия над подвалом — только с `footerDivider`.
 */
export const WithSlots = meta.story({
  render: () => ({
    moduleMetadata: { imports: [CardHeader, CardFooter, Button, Icon] },
    template: `
      <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(250px,1fr));gap:var(--space-3);max-width:820px">
        <fb-card padding="compact" heading="Название" subheading="Подпись · 100 × 70" [headingLevel]="3">
          <span fbCardHeader style="color:var(--muted);font-size:var(--text-sm)">Пункт 1</span>
          Короткое описание.
          <div fbCardFooter style="display:flex;justify-content:space-between;align-items:center">
            <button fbButton variant="text">Изменить</button>
            <button fbButton variant="text-danger">Удалить</button>
          </div>
        </fb-card>
        <fb-card padding="compact" footerDivider heading="Название подлиннее" [headingLevel]="3">
          Описание в две-три строки, чтобы карточка стала выше соседних и было видно,
          что подвал у всех стоит внизу. Над этим подвалом — линия.
          <div fbCardFooter>
            <button fbButton variant="text">Изменить</button>
          </div>
        </fb-card>
      </div>
      <div style="margin-top:var(--space-6);max-width:820px">
        <fb-card heading="Заголовок" subheading="3 пункта">
          <div fbCardHeader>
            <button fbButton variant="secondary" size="md"><fb-icon name="download" />Скачать</button>
          </div>
          Содержимое.
        </fb-card>
      </div>
    `,
  }),
  play: async ({ canvas, canvasElement }) => {
    await expect(canvas.getAllByRole('button', { name: 'Изменить' })).toHaveLength(2);
    await expect(canvas.getByRole('button', { name: /Скачать/ })).toBeVisible();
    const footers = canvasElement.querySelectorAll('.fb-card__footer');
    await expect(getComputedStyle(footers[0]).borderTopStyle).toBe('none');
    await expect(getComputedStyle(footers[1]).borderTopStyle).toBe('solid');
  },
});

/**
 * Кликабельная: Tab ставит фокус, Enter, Space и клик дают `activate`; зажатый Enter
 * не повторяет. Заголовок — `span`, имя кнопки — весь видимый текст карточки.
 * Вложенные кнопки и поля здесь не показаны: внутри `role="button"` их запрещает axe.
 * Что они не нажимают карточку, проверяет юнит-тест.
 */
export const Interactive = meta.story({
  args: { interactive: true, heading: 'Пункт 1', subheading: 'Нажмите, чтобы открыть' },
  play: async ({ canvas, args }) => {
    const card = canvas.getByRole('button', { name: /Пункт 1/ });
    await expect(canvas.queryByRole('heading')).toBeNull();
    await userEvent.tab();
    await expect(card).toHaveFocus();
    await userEvent.keyboard('{Enter}');
    await userEvent.keyboard(' ');
    await userEvent.click(card);
    await expect(args.activate).toHaveBeenCalledTimes(3);
  },
});

/** Длинный текст переносится, даже одно длинное слово не ломает карточку. */
export const LongText = meta.story({
  render: () => ({
    template: `
      <fb-card style="max-width:360px"
        heading="Очень длинный заголовок карточки, который не помещается в одну строку"
        subheading="Подзаголовок_без_пробелов_который_тоже_нужно_перенести_по_краю">
        Длинное содержимое: Lorem ipsum dolor sit amet, consectetur adipiscing elit, sed do
        eiusmod tempor incididunt ut labore et dolore magna aliqua.
      </fb-card>
    `,
  }),
  play: async ({ canvasElement }) => {
    const card = canvasElement.querySelector('fb-card') as HTMLElement;
    await expect(card.scrollWidth).toBeLessThanOrEqual(card.clientWidth);
  },
});

/** Телефон: обычная, плотная (`--space-3` `--space-4`) и кликабельная карточки. */
export const Phone = meta.story({
  globals: { viewport: { value: 'phone' } },
  args: { activate: fn() },
  render: (args) => ({
    props: args,
    moduleMetadata: { imports: [CardHeader, CardFooter, Button] },
    template: `
      <div style="display:grid;gap:var(--space-3)">
        <fb-card heading="Заголовок" subheading="Подзаголовок">Содержимое.</fb-card>
        <fb-card padding="compact" heading="Название" [headingLevel]="3">
          Короткое описание.
          <div fbCardFooter><button fbButton variant="text">Изменить</button></div>
        </fb-card>
        <fb-card interactive heading="Пункт 1" (activate)="activate()">Нажмите карточку.</fb-card>
      </div>
    `,
  }),
  play: async ({ canvas, args }) => {
    await userEvent.click(canvas.getByRole('button', { name: /Пункт 1/ }));
    await expect(args.activate).toHaveBeenCalledOnce();
  },
});
