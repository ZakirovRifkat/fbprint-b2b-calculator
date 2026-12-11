import { expect, screen, userEvent, waitFor } from 'storybook/test';
import preview from '../../../../.storybook/preview';
import { Button } from '../button/button';
import { Icon } from '../icon/icon';
import { IconButton } from '../icon-button/icon-button';
import { Hint } from './hint';

const DIRECTIONS = ['top', 'bottom', 'start', 'end'] as const;

/** Подсказка выводится в слое оверлея вне холста истории, поэтому ищем по всему документу. */
const findHint = () => screen.findByRole('tooltip');
const noHint = () => waitFor(() => expect(screen.queryByRole('tooltip')).toBeNull());

const meta = preview.meta({
  title: 'UI/Подсказка',
  component: Hint,
  args: {
    fbHint: 'Удалить пункт',
    fbHintDirection: 'top',
  },
  argTypes: {
    fbHint: { control: 'text' },
    fbHintDirection: { control: 'inline-radio', options: DIRECTIONS },
  },
  render: (args) => ({
    props: args,
    moduleMetadata: { imports: [Hint, IconButton, Icon] },
    template: `
      <div style="padding:var(--space-24)">
        <button fbIconButton variant="ghost-danger" ariaLabel="Удалить пункт 1"
          [fbHint]="fbHint" [fbHintDirection]="fbHintDirection">
          <fb-icon name="trash" />
        </button>
      </div>
    `,
  }),
});

/** Кнопка-корзина с подсказкой. Наведите курсор или перейдите на кнопку клавишей Tab. */
export const Default = meta.story({
  play: async ({ canvas }) => {
    const button = canvas.getByRole('button', { name: 'Удалить пункт 1' });
    await expect(button).not.toHaveAttribute('aria-describedby');

    await userEvent.hover(button);
    const hint = await findHint();
    await expect(hint).toHaveTextContent('Удалить пункт');
    await expect(button).toHaveAttribute('aria-describedby', hint.id);
    // Сторона top: пузырь над кнопкой.
    await waitFor(() =>
      expect(hint.getBoundingClientRect().bottom).toBeLessThanOrEqual(
        button.getBoundingClientRect().top,
      ),
    );

    await userEvent.unhover(button);
    await noHint();
    await expect(button).not.toHaveAttribute('aria-describedby');
  },
});

/** Фокус с клавиатуры показывает подсказку, Esc и уход фокуса прячут. */
export const Keyboard = meta.story({
  render: () => ({
    moduleMetadata: { imports: [Hint, Button] },
    template: `
      <div style="display:flex;gap:var(--space-4);padding:var(--space-10)">
        <button fbButton variant="text">Назад</button>
        <button fbButton variant="secondary" fbHint="Файл в формате .xlsx">Скачать Excel</button>
        <button fbButton variant="text">Дальше</button>
      </div>
    `,
  }),
  play: async ({ canvas }) => {
    const before = canvas.getByRole('button', { name: 'Назад' });
    const button = canvas.getByRole('button', { name: 'Скачать Excel' });

    before.focus();
    await userEvent.tab();
    await expect(button).toHaveFocus();
    const hint = await findHint();
    await expect(hint).toHaveTextContent('Файл в формате .xlsx');
    await expect(button).toHaveAttribute('aria-describedby', hint.id);

    await userEvent.keyboard('{Escape}');
    await noHint();
    await expect(button).toHaveFocus();

    // Снова на кнопку и с неё: подсказка уходит вместе с фокусом.
    await userEvent.tab({ shift: true });
    await userEvent.tab();
    await findHint();
    await userEvent.tab();
    await noHint();
  },
});

/** Esc прячет и подсказку, открытую наведением. */
export const EscapeAfterHover = meta.story({
  play: async ({ canvas }) => {
    const button = canvas.getByRole('button', { name: 'Удалить пункт 1' });
    await userEvent.hover(button);
    await findHint();
    await userEvent.keyboard('{Escape}');
    await noHint();
    await userEvent.unhover(button);
  },
});

/** Четыре стороны. `start` и `end` — по направлению письма. Нет места — встаёт с другой стороны. */
export const Directions = meta.story({
  render: () => ({
    props: { directions: DIRECTIONS },
    moduleMetadata: { imports: [Hint, Button] },
    template: `
      <div style="display:flex;gap:var(--space-6);flex-wrap:wrap;padding:var(--space-24)">
        @for (d of directions; track d) {
          <button fbButton variant="outline" [fbHint]="'Подсказка: ' + d" [fbHintDirection]="d">{{ d }}</button>
        }
      </div>
    `,
  }),
  play: async ({ canvas }) => {
    const button = canvas.getByRole('button', { name: 'bottom' });
    await userEvent.hover(button);
    const hint = await findHint();
    await expect(hint).toHaveTextContent('Подсказка: bottom');
    await waitFor(() =>
      expect(hint.getBoundingClientRect().top).toBeGreaterThanOrEqual(
        button.getBoundingClientRect().bottom,
      ),
    );
    await userEvent.unhover(button);
    await noHint();
  },
});

/** Шаблон вместо строки: подсказка с разметкой. */
export const WithTemplate = meta.story({
  render: () => ({
    moduleMetadata: { imports: [Hint, Button] },
    template: `
      <ng-template #tpl><strong>Пункт 1</strong><br />Сначала уберите связанные записи</ng-template>
      <div style="padding:var(--space-24)">
        <button fbButton variant="text" [fbHint]="tpl">Убрать</button>
      </div>
    `,
  }),
  play: async ({ canvas }) => {
    const button = canvas.getByRole('button', { name: 'Убрать' });
    await userEvent.hover(button);
    const hint = await findHint();
    await expect(hint.querySelector('strong')).toHaveTextContent('Пункт 1');
    await userEvent.unhover(button);
    await noHint();
  },
});

/** Длинный текст переносится, ширина пузыря не больше 20rem. */
export const LongText = meta.story({
  args: {
    fbHint:
      'Очень длинная подсказка, которая не помещается в одну строку и переносится. Длинное_слово_без_пробелов_тоже_переносится_по_ширине',
  },
  play: async ({ canvas }) => {
    const button = canvas.getByRole('button', { name: 'Удалить пункт 1' });
    await userEvent.hover(button);
    const hint = await findHint();
    await expect(hint.getBoundingClientRect().width).toBeLessThanOrEqual(320);
    await userEvent.unhover(button);
    await noHint();
  },
});

/** Пустой текст — подсказки нет: ни при фокусе с клавиатуры, ни при наведении. */
export const Empty = meta.story({
  args: { fbHint: '' },
  play: async ({ canvas }) => {
    const button = canvas.getByRole('button', { name: 'Удалить пункт 1' });
    // Фокус с клавиатуры показывает подсказку сразу, без задержки: проверяем без ожидания.
    await userEvent.tab();
    await expect(button).toHaveFocus();
    await expect(screen.queryByRole('tooltip')).toBeNull();
    await expect(button).not.toHaveAttribute('aria-describedby');
  },
});

/** Телефон: подсказка не показывается, кнопку нажимают как обычно, подпись даёт `aria-label`. */
export const Phone = meta.story({
  globals: { viewport: { value: 'phone' } },
  render: (args) => ({
    props: args,
    moduleMetadata: { imports: [Hint, IconButton, Icon] },
    template: `
      <div style="display:flex;justify-content:space-between;padding:var(--space-10) 0">
        <button fbIconButton variant="ghost-danger" ariaLabel="Удалить пункт 1"
          [fbHint]="fbHint" [fbHintDirection]="fbHintDirection"><fb-icon name="trash" /></button>
        <button fbIconButton variant="ghost-danger" ariaLabel="Удалить пункт 2"
          fbHint="Удалить пункт"><fb-icon name="trash" /></button>
      </div>
    `,
  }),
});
