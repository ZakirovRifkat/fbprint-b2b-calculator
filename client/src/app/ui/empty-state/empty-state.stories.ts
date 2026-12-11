import { expect, fn, userEvent } from 'storybook/test';
import preview from '../../../../.storybook/preview';
import { Button } from '../button/button';
import { Card } from '../card/card';
import { EmptyLabel, EmptyState, EmptyStateAction, EmptyStateImage } from './empty-state';

/** Обработчик кнопки в истории `WithAction`. */
const onReset = fn();

const meta = preview.meta({
  title: 'UI/Пустое состояние',
  component: EmptyState,
  subcomponents: { EmptyStateImage, EmptyStateAction, EmptyLabel },
  args: {
    variant: 'empty',
    density: 'comfortable',
    heading: 'Пока пусто',
    text: 'Здесь появятся добавленные пункты. Начните с первого шага.',
    headingLevel: null,
    align: 'start',
    small: false,
    framed: false,
    announce: false,
  },
  argTypes: {
    variant: { control: 'inline-radio', options: ['empty', 'not-found'] },
    density: { control: 'inline-radio', options: ['comfortable', 'compact', 'inline'] },
    align: { control: 'inline-radio', options: ['start', 'center'] },
    headingLevel: { control: 'inline-radio', options: [null, 2, 3, 4] },
  },
  render: (args) => ({
    props: args,
    template: `
      <fb-empty-state [variant]="variant" [density]="density" [heading]="heading" [text]="text"
        [headingLevel]="headingLevel" [align]="align" [small]="small" [framed]="framed"
        [announce]="announce" />
    `,
  }),
});

/** Все входы на панели Controls, в слотах — рисунок и кнопка. */
export const Default = meta.story({
  render: (args) => ({
    props: args,
    moduleMetadata: { imports: [EmptyLabel, EmptyStateImage, EmptyStateAction, Button] },
    template: `
      <fb-empty-state [variant]="variant" [density]="density" [heading]="heading" [text]="text"
        [headingLevel]="headingLevel" [align]="align" [small]="small" [framed]="framed"
        [announce]="announce">
        <fb-empty-label fbEmptyStateImage />
        <button fbButton variant="dark" fbEmptyStateAction>Начать</button>
      </fb-empty-state>
    `,
  }),
  play: async ({ canvas, canvasElement }) => {
    const title = canvas.getByText('Пока пусто');
    await expect(title.tagName).toBe('P');
    await expect(canvas.queryByRole('heading')).toBeNull();
    await expect(canvas.queryByRole('status')).toBeNull();
    await expect(canvasElement.querySelector('.fb-empty-state__image')).toHaveAttribute(
      'aria-hidden',
      'true',
    );
    await expect(canvas.getByRole('button', { name: 'Начать' })).toBeVisible();
  },
});

/** Оба смысла в просторном виде: «пока пусто» и «ничего не найдено». */
export const Variants = meta.story({
  render: () => ({
    moduleMetadata: { imports: [EmptyLabel, EmptyStateImage] },
    template: `
      <div style="display:grid;gap:var(--space-6);grid-template-columns:repeat(auto-fit,minmax(280px,1fr))">
        <fb-empty-state framed variant="empty" heading="Пока пусто"
          text="Здесь появятся добавленные пункты.">
          <fb-empty-label fbEmptyStateImage />
        </fb-empty-state>
        <fb-empty-state framed variant="not-found" heading="Ничего не найдено"
          text="Проверьте номер или название." />
      </div>
    `,
  }),
  play: async ({ canvasElement }) => {
    const blocks = canvasElement.querySelectorAll('fb-empty-state');
    await expect(blocks[0]).toHaveClass('fb-empty-state--empty');
    await expect(blocks[1]).toHaveClass('fb-empty-state--not-found');
    await expect(getComputedStyle(blocks[0]).paddingTop).toBe('40px');
    await expect(getComputedStyle(blocks[1]).paddingTop).toBe('28px');
  },
});

/** Три плотности: просторная, внутри панели, строка в выпадающем списке. */
export const Densities = meta.story({
  render: () => ({
    template: `
      <div style="display:grid;gap:var(--space-4);max-width:720px">
        <fb-empty-state framed density="comfortable" heading="comfortable" text="Заголовок Unbounded." />
        <fb-empty-state framed density="compact" heading="compact" text="Заголовок основным шрифтом, мелкий текст." />
        <fb-empty-state framed density="inline" variant="not-found" text="inline — строка в списке." />
      </div>
    `,
  }),
  play: async ({ canvasElement }) => {
    const titles = canvasElement.querySelectorAll('.fb-empty-state__title');
    await expect(getComputedStyle(titles[0]).fontFamily).toContain('Unbounded');
    await expect(getComputedStyle(titles[1]).fontFamily).not.toContain('Unbounded');
  },
});

/** Уровни заголовка: по умолчанию абзац `<p>`, вне оглавления; можно `h2`–`h4`. */
export const HeadingLevels = meta.story({
  render: () => ({
    template: `
      <div style="display:grid;gap:var(--space-4);max-width:720px">
        <fb-empty-state framed heading="Абзац по умолчанию" />
        <fb-empty-state framed heading="Уровень 2" [headingLevel]="2" />
        <fb-empty-state framed heading="Уровень 3" [headingLevel]="3" />
        <fb-empty-state framed heading="Уровень 4" [headingLevel]="4" />
      </div>
    `,
  }),
  play: async ({ canvas }) => {
    await expect(canvas.getByText('Абзац по умолчанию').tagName).toBe('P');
    await expect(canvas.getByRole('heading', { level: 2, name: 'Уровень 2' })).toBeVisible();
    await expect(canvas.getByRole('heading', { level: 3, name: 'Уровень 3' })).toBeVisible();
    await expect(canvas.getByRole('heading', { level: 4, name: 'Уровень 4' })).toBeVisible();
  },
});

/** Все пустые блоки текущего сайта, собранные из одного элемента. Тексты — с сайта. */
export const SiteExamples = meta.story({
  render: () => ({
    moduleMetadata: { imports: [EmptyLabel, EmptyStateImage, EmptyStateAction, Button, Card] },
    template: `
      <div style="display:grid;gap:var(--space-6);max-width:820px">
        <!-- Пустой черновик в панели: по центру, рисунок, мелкий текст. -->
        <fb-card heading="Заявка" subheading="Пока нет позиций">
          <fb-empty-state density="compact" align="center"
            heading="Здесь появятся выбранные этикетки"
            text="Найдите артикул в шаге 2 или загрузите заявку из Excel.">
            <fb-empty-label fbEmptyStateImage />
          </fb-empty-state>
        </fb-card>

        <!-- Под фильтры ничего: внутри рамки таблицы, по центру, кнопка сброса. -->
        <div style="background:var(--white);border:var(--border);border-radius:var(--radius-lg)">
          <fb-empty-state variant="not-found" density="compact" align="center"
            text="Под фильтры ничего не подходит.">
            <button fbButton variant="text" fbEmptyStateAction>Сбросить фильтры</button>
          </fb-empty-state>
        </div>

        <!-- Выпадающий список поиска: строка, объявляется диктору. -->
        <div style="max-width:420px;background:var(--white);border:var(--border);border-radius:var(--radius);box-shadow:var(--shadow-popover)">
          <fb-empty-state variant="not-found" density="inline" announce
            text="Ничего не найдено. Проверьте номер или название." />
        </div>

        <!-- Пустой список на отдельной странице: карточка по левому краю, тёмная кнопка. -->
        <fb-empty-state framed heading="Пока нет заявок"
          text="Соберите заявку на вкладке «Расчёт» и отправьте её менеджеру. Она появится здесь с номером.">
          <a fbButton variant="dark" href="#calc" fbEmptyStateAction>Перейти к расчёту</a>
        </fb-empty-state>

        <!-- Под фильтр ничего: карточка с одной строкой. -->
        <fb-empty-state framed variant="not-found" text="Отгруженных заявок пока нет." />
        <fb-empty-state framed variant="not-found" text="Все заявки отгружены." />
        <fb-empty-state framed variant="not-found" text="У всех артикулов есть макет." />
        <fb-empty-state framed variant="not-found"
          text="Ничего не нашлось. Проверьте артикул или название." />

        <!-- Пояснение мелким приглушённым текстом внутри раскрытой карточки. -->
        <fb-card padding="compact">
          <fb-empty-state density="inline" small
            text="Позиций нет: заявку отправили до того, как сайт начал их сохранять. Состав заявки есть у менеджера в Excel." />
        </fb-card>
      </div>
    `,
  }),
  play: async ({ canvas, canvasElement }) => {
    const blocks = canvasElement.querySelectorAll('fb-empty-state');
    await expect(blocks).toHaveLength(9);
    await expect(canvas.getByRole('status')).toHaveTextContent('Ничего не найдено');
    await expect(canvas.getByRole('button', { name: 'Сбросить фильтры' })).toBeVisible();
    await expect(canvas.getByRole('link', { name: 'Перейти к расчёту' })).toHaveAttribute(
      'href',
      '#calc',
    );
    // Пустой черновик — по центру, мелкий текст; пустой список — по левому краю.
    await expect(getComputedStyle(blocks[0]).textAlign).toBe('center');
    await expect(getComputedStyle(blocks[0]).fontSize).toBe('14px');
    await expect(getComputedStyle(blocks[3]).textAlign).toBe('left');
  },
});

/** Строка «ничего не найдено» в выпадающем списке: объявляется диктору (`role="status"`). */
export const Announced = meta.story({
  args: {
    variant: 'not-found',
    density: 'inline',
    heading: '',
    text: 'Ничего не найдено. Проверьте номер или название.',
    announce: true,
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('status')).toHaveTextContent('Ничего не найдено');
  },
});

/** Кнопка сброса: стоит в ряду действий, Tab попадает на неё, Enter доходит до обработчика. */
export const WithAction = meta.story({
  render: () => ({
    props: { onReset },
    moduleMetadata: { imports: [EmptyStateAction, Button] },
    template: `
      <fb-empty-state variant="not-found" density="compact" text="Под фильтры ничего не подходит.">
        <button fbButton variant="text" fbEmptyStateAction (click)="onReset()">Сбросить фильтры</button>
      </fb-empty-state>
    `,
  }),
  play: async ({ canvas, canvasElement }) => {
    const button = canvas.getByRole('button', { name: 'Сбросить фильтры' });
    await expect(button.parentElement).toHaveClass('fb-empty-state__actions');
    await expect(canvasElement.querySelector('.fb-empty-state__text')).toHaveTextContent(
      'Под фильтры ничего не подходит.',
    );
    await userEvent.tab();
    await expect(button).toHaveFocus();
    await userEvent.keyboard('{Enter}');
    await expect(onReset).toHaveBeenCalledOnce();
  },
});

/** Длинный текст: строка не длиннее ~60 знаков, длинное слово переносится. */
export const LongText = meta.story({
  args: {
    heading: 'Очень длинный заголовок пустого состояния, который не помещается в одну строку',
    text: 'Длинное пояснение: Lorem ipsum dolor sit amet, consectetur adipiscing elit, sed do eiusmod tempor incididunt ut labore et dolore magna aliqua. Очень_длинное_слово_без_пробелов_тоже_переносится_по_краю_блока.',
    framed: true,
  },
  play: async ({ canvasElement }) => {
    const block = canvasElement.querySelector('fb-empty-state') as HTMLElement;
    const text = canvasElement.querySelector('.fb-empty-state__text') as HTMLElement;
    await expect(block.scrollWidth).toBeLessThanOrEqual(block.clientWidth);
    await expect(getComputedStyle(text).maxWidth).not.toBe('none');
  },
});

/** Телефон: как на широком экране, заголовок остаётся `--text-lg` (EMPTY-16). */
export const Phone = meta.story({
  globals: { viewport: { value: 'phone' } },
  render: () => ({
    moduleMetadata: { imports: [EmptyStateAction, Button] },
    template: `
      <fb-empty-state framed heading="Пока нет заявок"
        text="Соберите заявку на вкладке «Расчёт» и отправьте её менеджеру. Она появится здесь с номером.">
        <a fbButton variant="dark" href="#calc" fbEmptyStateAction>Перейти к расчёту</a>
      </fb-empty-state>
    `,
  }),
  play: async ({ canvas, canvasElement }) => {
    const title = canvasElement.querySelector('.fb-empty-state__title') as HTMLElement;
    await expect(getComputedStyle(title).fontSize).toBe('22px');
    await expect(canvas.getByRole('link', { name: 'Перейти к расчёту' })).toBeVisible();
  },
});
