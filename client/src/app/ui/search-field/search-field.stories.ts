import { FormControl, ReactiveFormsModule, Validators } from '@angular/forms';
import { moduleMetadata } from '@storybook/angular-vite';
import { expect, fn, userEvent, waitFor } from 'storybook/test';
import preview from '../../../../.storybook/preview';
import { FormField } from '../form-field/form-field';
import { SearchField } from './search-field';

/** Шпион выхода submitted: отдаётся в шаблон через props. */
const searched = fn();
/** Шпион слушателя Esc над полем: проверяет, всплыл ли Esc. */
const escaped = fn();

const frame = (root: HTMLElement, index = 0) =>
  root.querySelectorAll<HTMLElement>('.fb-search-field__frame')[index];

const height = (el: HTMLElement) => el.getBoundingClientRect().height;

/** Отступы 2 × 12 px и строка 16 px × 1,45. Дробную рамку браузер округляет до пикселей экрана. */
function mediumHeight(element: HTMLElement): number {
  const { borderTopWidth, borderBottomWidth } = getComputedStyle(element);
  return 2 * 12 + 16 * 1.45 + parseFloat(borderTopWidth) + parseFloat(borderBottomWidth);
}

/** Аргументы историй. Имена не совпадают со свойствами поля (правило CONVENTIONS). */
interface SearchStoryArgs {
  /** Размер поля (`size`). */
  fieldSize: 'sm' | 'md' | 'lg';
  /** Подсказка в пустом поле (`placeholder`). */
  hintText: string;
  /** Подпись для диктора (`ariaLabel`). */
  labelText: string;
  /** Подпись кнопки очистки (`clearLabel`). */
  clearText: string;
  /** Esc очищает поле (`clearOnEscape`). */
  escapeClearsText: boolean;
  /** Выключено (через `FormControl`). */
  off: boolean;
  /** Только чтение (`readonly`). */
  ro: boolean;
}

const meta = preview.meta({
  title: 'UI/Поиск',
  component: SearchField,
  decorators: [moduleMetadata({ imports: [ReactiveFormsModule, FormField] })],
  args: {
    fieldSize: 'md',
    hintText: 'Артикул, название или файл',
    labelText: 'Найти артикул',
    clearText: 'Очистить поиск',
    escapeClearsText: true,
    off: false,
    ro: false,
  } satisfies SearchStoryArgs as never,
  argTypes: {
    fieldSize: { control: 'inline-radio', options: ['sm', 'md', 'lg'], name: 'size' },
    hintText: { control: 'text', name: 'placeholder' },
    labelText: { control: 'text', name: 'ariaLabel' },
    clearText: { control: 'text', name: 'clearLabel' },
    escapeClearsText: { control: 'boolean', name: 'clearOnEscape' },
    off: { control: 'boolean', name: 'disabled (FormControl)' },
    ro: { control: 'boolean', name: 'readonly' },
  } as never,
  render: (args) => {
    const a = args as unknown as SearchStoryArgs;
    return {
      props: {
        ...a,
        // С контролом выключает контрол, а не вход disabled.
        query: new FormControl({ value: '', disabled: a.off }),
        searched,
        escaped,
      },
      template: `
        <div style="max-width:420px" (keydown.escape)="escaped()">
          <fb-search-field [size]="fieldSize" [placeholder]="hintText" [ariaLabel]="labelText"
            [clearLabel]="clearText" [clearOnEscape]="escapeClearsText" [readonly]="ro" [formControl]="query"
            (submitted)="searched($event)" />
          <p style="margin-top:var(--space-2);color:var(--muted)">Значение: «<span data-testid="out">{{ query.value }}</span>»</p>
        </div>
      `,
    };
  },
});

/**
 * Все входы — на панели Controls. Ввод пишет значение в `FormControl`; кнопка очистки
 * очищает поле, фокус остаётся в поле.
 */
export const Default = meta.story({
  play: async ({ canvas }) => {
    const input = canvas.getByRole('searchbox', { name: 'Найти артикул' });
    await userEvent.type(input, 'борщ');
    await waitFor(() => expect(canvas.getByTestId('out')).toHaveTextContent('борщ'));
    await expect(input).toHaveAttribute('aria-keyshortcuts', 'Escape');

    const clear = canvas.getByRole('button', { name: 'Очистить поиск' });
    await userEvent.click(clear);
    await expect(input).toHaveValue('');
    await expect(input).toHaveFocus();
    await waitFor(() => expect(canvas.getByTestId('out')).toHaveTextContent(/^$/));
    await expect(canvas.queryByRole('button', { name: 'Очистить поиск' })).toBeNull();
    await expect(input).not.toHaveAttribute('aria-keyshortcuts');
  },
});

/**
 * Клавиатура: Enter — выход `submitted`. Esc очищает непустое поле и не всплывает
 * к слушателю выше; в пустом поле Esc всплывает.
 */
export const Keyboard = meta.story({
  play: async ({ canvas }) => {
    escaped.mockClear();
    const input = canvas.getByRole('searchbox', { name: 'Найти артикул' });
    await userEvent.type(input, '10165{Enter}');
    await expect(searched).toHaveBeenLastCalledWith('10165');
    await expect(canvas.getByTestId('out')).toHaveTextContent('10165');

    await userEvent.keyboard('{Escape}');
    await expect(input).toHaveValue('');
    await expect(input).toHaveFocus();
    await waitFor(() => expect(canvas.getByTestId('out')).toHaveTextContent(/^$/));
    await expect(escaped).not.toHaveBeenCalled();

    await userEvent.keyboard('{Escape}');
    await expect(escaped).toHaveBeenCalledTimes(1);
  },
});

/** `clearOnEscape = false`: Esc не очищает поле и всплывает (его обработает список). */
export const EscapeOff = meta.story({
  args: { escapeClearsText: false } as never,
  play: async ({ canvas }) => {
    escaped.mockClear();
    const input = canvas.getByRole('searchbox', { name: 'Найти артикул' });
    await userEvent.type(input, 'борщ');
    await expect(input).not.toHaveAttribute('aria-keyshortcuts');
    await userEvent.keyboard('{Escape}');
    await expect(input).toHaveValue('борщ');
    await expect(escaped).toHaveBeenCalledTimes(1);

    const clear = canvas.getByRole('button', { name: 'Очистить поиск' });
    await userEvent.tab();
    await expect(clear).toHaveFocus();
    await userEvent.keyboard('{Enter}');
    await expect(input).toHaveValue('');
    await expect(input).toHaveFocus();
  },
});

/**
 * Три размера, как на сайте: `sm` — поиск в заявке (40 px), `md` — поиск артикулов
 * (пилюля, около 50 px), `lg` — поиск по каталогу (62 px).
 */
export const Sizes = meta.story({
  render: () => ({
    template: `
      <div style="display:grid;gap:var(--space-4);max-width:420px">
        <fb-search-field size="sm" ariaLabel="Найти в заявке по артикулу или названию"
          placeholder="Артикул или название" />
        <fb-search-field size="md" ariaLabel="Найти артикул" placeholder="Артикул, название или файл" />
        <fb-search-field size="lg" ariaLabel="Поиск по каталогу" placeholder="Например, 10165 или борщ" />
      </div>
    `,
  }),
  play: async ({ canvasElement }) => {
    await expect(height(frame(canvasElement, 0))).toBeCloseTo(40, 0);
    const medium = frame(canvasElement, 1);
    await expect(height(medium)).toBeCloseTo(mediumHeight(medium), 1);
    await expect(height(frame(canvasElement, 2))).toBeCloseTo(62, 0);
  },
});

/** Без видимой подписи: имя поля для диктора — из `ariaLabel`. Кнопка очистки не растит поле. */
export const NoLabel = meta.story({
  args: { fieldSize: 'sm', labelText: 'Найти в заявке по артикулу или названию' } as never,
  play: async ({ canvas, canvasElement }) => {
    const input = canvas.getByRole('searchbox', {
      name: 'Найти в заявке по артикулу или названию',
    });
    const before = height(frame(canvasElement));
    await userEvent.type(input, 'Пункт');
    await expect(canvas.getByRole('button', { name: 'Очистить поиск' })).toBeVisible();
    await expect(height(frame(canvasElement))).toBe(before);
  },
});

/** В `fb-form-field`: подпись над полем, рамку и фокус рисует обёртка, своей рамки нет. */
export const InFormField = meta.story({
  render: () => ({
    props: { query: new FormControl(''), searched },
    template: `
      <div style="max-width:420px">
        <fb-form-field label="Поиск по каталогу" size="lg">
          <fb-search-field size="lg" placeholder="Например, 10165 или борщ" [formControl]="query"
            (submitted)="searched($event)" />
        </fb-form-field>
      </div>
    `,
  }),
  play: async ({ canvas, canvasElement }) => {
    const input = canvas.getByRole('searchbox', { name: 'Поиск по каталогу' });
    const field = canvasElement.querySelector('fb-form-field') as HTMLElement;
    const box = canvasElement.querySelector('.fb-form-field__box') as HTMLElement;
    await expect(height(box)).toBe(62);
    await expect(getComputedStyle(frame(canvasElement)).borderTopStyle).toBe('none');

    await userEvent.type(input, 'борщ');
    await expect(field).toHaveClass('fb-form-field--focused');
    await userEvent.click(canvas.getByRole('button', { name: 'Очистить поиск' }));
    await expect(input).toHaveFocus();
    await expect(field).toHaveClass('fb-form-field--focused');
    await userEvent.type(input, 'щи{Enter}');
    await expect(searched).toHaveBeenLastCalledWith('щи');
  },
});

/**
 * Ошибка в обёртке: красную рамку и тень фокуса рисует только обёртка, у внутренней
 * рамки поля нет ни рамки, ни тени.
 */
export const InFormFieldError = meta.story({
  render: () => ({
    props: { query: new FormControl('', Validators.required) },
    template: `
      <div style="max-width:420px">
        <fb-form-field label="Поиск" size="lg" [errorMessages]="{ required: 'Введите запрос' }">
          <fb-search-field size="lg" placeholder="Название" [formControl]="query" />
        </fb-form-field>
      </div>
    `,
  }),
  play: async ({ canvas, canvasElement }) => {
    const input = canvas.getByRole('searchbox', { name: 'Поиск' });
    const field = canvasElement.querySelector('fb-form-field') as HTMLElement;
    await userEvent.click(input);
    await userEvent.tab();
    await waitFor(() => expect(canvas.getByText('Введите запрос')).toBeVisible());
    await expect(input).toHaveAttribute('aria-invalid', 'true');

    await userEvent.click(input);
    await expect(field).toHaveClass('fb-form-field--invalid');
    await expect(field).toHaveClass('fb-form-field--focused');
    const style = getComputedStyle(frame(canvasElement));
    await expect(style.boxShadow).toBe('none');
    await expect(style.borderTopStyle).toBe('none');
  },
});

/**
 * Только чтение: само по себе и в обёртке. Кнопки очистки нет, Esc не чистит; в обёртке
 * текст приглушён, как у обёртки.
 */
export const Readonly = meta.story({
  render: () => ({
    props: { first: new FormControl('Пункт 1'), second: new FormControl('Пункт 2') },
    template: `
      <div style="display:grid;gap:var(--space-4);max-width:420px">
        <fb-search-field ariaLabel="Найти" readonly [formControl]="first" />
        <fb-form-field label="Поиск в обёртке">
          <fb-search-field readonly [formControl]="second" />
        </fb-form-field>
      </div>
    `,
  }),
  play: async ({ canvas, canvasElement }) => {
    const plain = canvas.getByRole('searchbox', { name: 'Найти' });
    const wrapped = canvas.getByRole('searchbox', { name: 'Поиск в обёртке' });
    await expect(plain).toHaveAttribute('readonly');
    await expect(canvas.queryByRole('button', { name: 'Очистить поиск' })).toBeNull();
    await userEvent.click(plain);
    await userEvent.keyboard('{Escape}');
    await expect(plain).toHaveValue('Пункт 1');

    const box = canvasElement.querySelector('.fb-form-field__box') as HTMLElement;
    await expect(getComputedStyle(wrapped).color).toBe(getComputedStyle(box).color);
    await expect(getComputedStyle(wrapped).color).not.toBe(getComputedStyle(plain).color);
  },
});

/** Выключено: бледное, ввода и кнопки очистки нет. */
export const Disabled = meta.story({
  args: { off: true } as never,
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('searchbox', { name: 'Найти артикул' })).toBeDisabled();
    await expect(canvas.queryByRole('button', { name: 'Очистить поиск' })).toBeNull();
  },
});

/**
 * Комбобокс (заготовка для выпадающего списка): `role="combobox"`, `aria-expanded`,
 * `aria-controls`, `aria-activedescendant` на поле.
 */
export const Combobox = meta.story({
  render: () => ({
    props: { open: true },
    template: `
      <div style="max-width:420px">
        <fb-search-field ariaLabel="Найти" [ariaExpanded]="open" ariaControls="story-options"
          ariaActiveDescendant="story-option-1" [clearOnEscape]="false" />
        @if (open) {
          <ul id="story-options" role="listbox" aria-label="Варианты"
            style="margin:var(--space-2) 0 0;padding:var(--space-2);list-style:none">
            <li id="story-option-1" role="option" aria-selected="true">Пункт 1</li>
            <li id="story-option-2" role="option" aria-selected="false">Пункт 2</li>
          </ul>
        }
        <button type="button" (click)="open = !open">Список</button>
      </div>
    `,
  }),
  play: async ({ canvas }) => {
    const input = canvas.getByRole('combobox', { name: 'Найти' });
    await expect(input).toHaveAttribute('aria-expanded', 'true');
    await expect(input).toHaveAttribute('aria-autocomplete', 'list');
    await expect(input).toHaveAttribute('aria-controls', 'story-options');
    await expect(input).toHaveAttribute('aria-activedescendant', 'story-option-1');

    await userEvent.click(canvas.getByRole('button', { name: 'Список' }));
    await waitFor(() => expect(input).toHaveAttribute('aria-expanded', 'false'));
    await expect(input).not.toHaveAttribute('aria-activedescendant');
  },
});

/** Длинный текст прокручивается внутри поля, поле не растягивается. */
export const LongText = meta.story({
  render: () => ({
    props: {
      query: new FormControl('Очень длинный запрос, который не помещается в поле поиска целиком'),
    },
    template: `
      <div style="max-width:240px" data-testid="column">
        <fb-search-field ariaLabel="Найти артикул" [formControl]="query" />
      </div>
    `,
  }),
  play: async ({ canvas, canvasElement }) => {
    const column = canvas.getByTestId('column').getBoundingClientRect();
    await expect(frame(canvasElement).getBoundingClientRect().width).toBeLessThanOrEqual(
      column.width,
    );
    await expect(canvas.getByRole('button', { name: 'Очистить поиск' })).toBeVisible();
  },
});

/**
 * Телефон, 375 px: все три размера во всю ширину. `sm` — 44 px (SEARCH-14), `md` и `lg` —
 * как на широком экране; кнопка очистки 44 px и поле не растит.
 */
export const Phone = meta.story({
  globals: { viewport: { value: 'phone' } },
  render: () => ({
    props: {
      a: new FormControl('Пункт'),
      b: new FormControl('Пункт'),
      c: new FormControl('Пункт'),
    },
    template: `
      <div data-testid="column" style="display:grid;gap:var(--space-4)">
        <fb-search-field size="sm" ariaLabel="Поиск sm" [formControl]="a" />
        <fb-search-field size="md" ariaLabel="Поиск md" [formControl]="b" />
        <fb-search-field size="lg" ariaLabel="Поиск lg" [formControl]="c" />
      </div>
    `,
  }),
  play: async ({ canvas, canvasElement }) => {
    await expect(window.innerWidth).toBeLessThanOrEqual(375);
    const column = canvas.getByTestId('column').getBoundingClientRect();
    for (let i = 0; i < 3; i++) {
      await expect(frame(canvasElement, i).getBoundingClientRect().width).toBe(column.width);
    }
    await expect(height(frame(canvasElement, 0))).toBeCloseTo(44, 0);
    const medium = frame(canvasElement, 1);
    await expect(height(medium)).toBeCloseTo(mediumHeight(medium), 1);
    await expect(height(frame(canvasElement, 2))).toBeCloseTo(62, 0);
    for (const clear of canvas.getAllByRole('button', { name: 'Очистить поиск' })) {
      await expect(clear.getBoundingClientRect().height).toBe(44);
    }
  },
});
