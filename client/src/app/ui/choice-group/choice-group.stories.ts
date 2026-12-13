import { moduleMetadata } from '@storybook/angular-vite';
import { FormControl, FormsModule, ReactiveFormsModule } from '@angular/forms';
import { expect, fn, userEvent, waitFor } from 'storybook/test';
import preview from '../../../../.storybook/preview';
import { ChoiceGroup, ChoiceOption, ChoiceOptionTemplate } from './choice-group';

/** Подписи срока — пример текста с сайта. */
const TERMS: ChoiceOption[] = [
  { value: 'standard', label: 'Стандартный' },
  { value: 'urgent', label: 'Срочный' },
  { value: 'emergency', label: 'Экстренный' },
];

const COMPANIES: ChoiceOption[] = [
  { value: 'c1', label: 'Глобал Фуд' },
  { value: 'c2', label: 'Компания 2' },
  { value: 'c3', label: 'Компания 3' },
];

/** Телефон ли сейчас — та же граница, что `bp.phone` (720 px). */
function isPhone(): boolean {
  return window.matchMedia('(max-width: 720px)').matches;
}

function radios(root: HTMLElement): HTMLInputElement[] {
  return Array.from(root.querySelectorAll<HTMLInputElement>('input[type=radio]'));
}

/** Шпионы выходов `valueChange` и `optionActivate`. */
const keyboardChanged = fn();
const activated = fn();
/** Поле формы истории WithFormControl: создаётся заново в каждом render, play берёт его здесь. */
let formControl = new FormControl<string | null>(null);

const meta = preview.meta({
  title: 'UI/Выбор одного',
  component: ChoiceGroup,
  args: {
    label: 'Срок изготовления',
    labelHidden: false,
    appearance: 'tile',
    density: 'default',
    disabled: false,
    value: 'standard',
    options: TERMS,
    name: '',
    describedBy: '',
  },
  argTypes: {
    appearance: { control: 'inline-radio', options: ['tile', 'pill'] },
    density: { control: 'inline-radio', options: ['default', 'compact'] },
    value: { control: 'inline-radio', options: [null, 'standard', 'urgent', 'emergency'] },
  },
  render: (args) => ({
    props: { ...args, changed: fn() },
    template: `
      <fb-choice-group [label]="label" [labelHidden]="labelHidden" [appearance]="appearance"
        [density]="density" [disabled]="disabled" [options]="options" [name]="name"
        [describedBy]="describedBy" [(value)]="value" (valueChange)="changed($event)" />
    `,
  }),
});

/** Группа с настройками на панели Controls. */
export const Default = meta.story({
  play: async ({ canvas }) => {
    const group = canvas.getByRole('radiogroup', { name: 'Срок изготовления' });
    await expect(group).toBeVisible();
    await waitFor(() => expect(canvas.getByRole('radio', { name: 'Стандартный' })).toBeChecked());
    await expect(canvas.getAllByRole('radio')).toHaveLength(3);
  },
});

/**
 * Плитки (`tile`), как срок изготовления: три равные колонки, радиус 12 px, мелкий кегль.
 * Выбранная тёмная, выключенные бледные (URG-05, URG-12). Пояснение связано через `describedBy`.
 */
export const Tiles = meta.story({
  globals: { viewport: { value: 'desktop' } },
  render: () => ({
    props: {
      options: [
        TERMS[0],
        { ...TERMS[1], disabled: true },
        { ...TERMS[2], disabled: true },
      ] satisfies ChoiceOption[],
    },
    template: `
      <div style="max-width:420px">
        <fb-choice-group label="Срок изготовления" appearance="tile" [options]="options"
          value="standard" describedBy="term-note" />
        <p id="term-note" style="margin:var(--space-2) 0 0;font-size:var(--text-sm);color:var(--muted)">
          Срочный и экстренный заказ — от 4 000 шт.
        </p>
      </div>
    `,
  }),
  play: async ({ canvas, canvasElement }) => {
    const group = canvas.getByRole('radiogroup', { name: 'Срок изготовления' });
    await expect(group).toHaveAccessibleDescription('Срочный и экстренный заказ — от 4 000 шт.');
    await waitFor(() => expect(canvas.getByRole('radio', { name: 'Срочный' })).toBeDisabled());
    const faces = Array.from(canvasElement.querySelectorAll<HTMLElement>('.fb-choice-group__face'));
    const [first, second] = faces.map((f) => f.getBoundingClientRect());
    await expect(Math.round(first.width)).toBe(Math.round(second.width));
    await expect(first.top).toBe(second.top);
    await expect(getComputedStyle(faces[0]).borderRadius).toBe('12px');
    await expect(getComputedStyle(faces[0]).color).toBe('rgb(255, 255, 255)');
    await expect(getComputedStyle(faces[1]).opacity).toBe('0.45');
  },
});

/** Пилюли (`pill`), как выбор компании: по ширине текста, с переносом, полужирная подпись. */
export const Pills = meta.story({
  globals: { viewport: { value: 'desktop' } },
  args: { label: 'Компания-заказчик', appearance: 'pill', options: COMPANIES, value: 'c1' },
  play: async ({ canvas, canvasElement }) => {
    await expect(canvas.getByRole('radiogroup', { name: 'Компания-заказчик' })).toBeVisible();
    const face = canvasElement.querySelector('.fb-choice-group__face') as HTMLElement;
    await expect(getComputedStyle(face).borderRadius).toBe('999px');
    await expect(getComputedStyle(face).fontWeight).toBe('600');
    const [a, b] = Array.from(canvasElement.querySelectorAll('.fb-choice-group__option')).map((o) =>
      o.getBoundingClientRect(),
    );
    await expect(a.top).toBe(b.top);
  },
});

/** Подпись спрятана с экрана, но диктор её читает: рядом уже стоит заголовок с тем же смыслом. */
export const HiddenLabel = meta.story({
  args: { label: 'Компания-заказчик', labelHidden: true, appearance: 'pill', options: COMPANIES },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('radiogroup', { name: 'Компания-заказчик' })).toBeVisible();
    await expect(canvas.getByText('Компания-заказчик')).toHaveClass('visually-hidden');
  },
});

/** Вторая строка под подписью (`description`): мелкая, приглушённая, у выбранного — светлая. */
export const WithDescription = meta.story({
  args: {
    options: [
      { value: 'standard', label: 'Стандартный', description: 'Пояснение 1' },
      { value: 'urgent', label: 'Срочный', description: 'Пояснение 2' },
      { value: 'emergency', label: 'Экстренный', description: 'Пояснение 3' },
    ],
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('radio', { name: 'Срочный Пояснение 2' })).not.toBeChecked();
  },
});

/** Вся группа выключена (URG-04): все варианты бледные, в порядок Tab не входят. */
export const Disabled = meta.story({
  render: () => ({
    props: { options: TERMS },
    template: `
      <button type="button">До группы</button>
      <fb-choice-group label="Срок изготовления" appearance="tile" [options]="options"
        value="standard" disabled />
      <button type="button">После группы</button>
    `,
  }),
  play: async ({ canvas }) => {
    for (const radio of canvas.getAllByRole('radio')) {
      await expect(radio).toBeDisabled();
    }
    canvas.getByRole('button', { name: 'До группы' }).focus();
    await userEvent.tab();
    await expect(canvas.getByRole('button', { name: 'После группы' })).toHaveFocus();
  },
});

/** Нет вариантов: только подпись, без роли `radiogroup` (пустая группа — ошибка доступности). */
export const Empty = meta.story({
  args: { options: [], value: null },
  play: async ({ canvas, canvasElement }) => {
    await expect(canvas.queryByRole('radiogroup')).toBeNull();
    await expect(radios(canvasElement)).toHaveLength(0);
  },
});

/** Ничего не выбрано: Tab встаёт на первый вариант, пробел его выбирает. */
export const NoSelection = meta.story({
  args: { value: null, label: 'Компания-заказчик', appearance: 'pill', options: COMPANIES },
  play: async ({ canvas }) => {
    for (const radio of canvas.getAllByRole('radio')) {
      await expect(radio).not.toBeChecked();
    }
    await userEvent.tab();
    const first = canvas.getByRole('radio', { name: 'Глобал Фуд' });
    await expect(first).toHaveFocus();
    await userEvent.keyboard(' ');
    await expect(first).toBeChecked();
  },
});

/**
 * Клавиатура: Tab входит в группу один раз — на выбранный вариант; стрелки переключают выбор
 * по кругу и пропускают выключенный; Tab уходит из группы.
 */
export const Keyboard = meta.story({
  render: () => ({
    props: {
      changed: keyboardChanged,
      options: [
        { value: 'c1', label: 'Пункт 1' },
        { value: 'c2', label: 'Пункт 2', disabled: true },
        { value: 'c3', label: 'Пункт 3' },
        { value: 'c4', label: 'Пункт 4' },
      ] satisfies ChoiceOption[],
    },
    template: `
      <button type="button">До группы</button>
      <fb-choice-group label="Группа" [options]="options" value="c3" (valueChange)="changed($event)" />
      <button type="button">После группы</button>
    `,
  }),
  play: async ({ canvas }) => {
    keyboardChanged.mockClear();
    const [one, , three, four] = canvas.getAllByRole('radio');
    canvas.getByRole('button', { name: 'До группы' }).focus();

    await userEvent.tab();
    await expect(three).toHaveFocus();

    await userEvent.keyboard('{ArrowRight}');
    await expect(four).toHaveFocus();
    await expect(four).toBeChecked();
    await expect(keyboardChanged).toHaveBeenLastCalledWith('c4');

    // С последнего — на первый (по кругу).
    await userEvent.keyboard('{ArrowDown}');
    await expect(one).toBeChecked();

    // Выключенный «Пункт 2» пропускается.
    await userEvent.keyboard('{ArrowRight}');
    await expect(three).toBeChecked();
    await userEvent.keyboard('{ArrowLeft}');
    await expect(one).toBeChecked();
    await expect(keyboardChanged).toHaveBeenLastCalledWith('c1');

    // С первого — на последний (по кругу), обеими стрелками назад.
    await userEvent.keyboard('{ArrowLeft}');
    await expect(four).toBeChecked();
    await expect(four).toHaveFocus();
    await userEvent.keyboard('{ArrowDown}');
    await expect(one).toBeChecked();
    await userEvent.keyboard('{ArrowUp}');
    await expect(four).toBeChecked();
    await userEvent.keyboard('{ArrowRight}');
    await expect(one).toBeChecked();

    await userEvent.tab();
    await expect(canvas.getByRole('button', { name: 'После группы' })).toHaveFocus();

    // Обратно в группу — снова на выбранный.
    await userEvent.tab({ shift: true });
    await expect(one).toHaveFocus();
  },
});

/**
 * Пробел выбирает вариант под фокусом. Повторный выбор того же варианта `valueChange` не вызывает,
 * а `optionActivate` приходит на каждое нажатие.
 */
export const SpaceKey = meta.story({
  args: { value: null, label: 'Группа', appearance: 'pill', options: COMPANIES },
  render: (args) => ({
    props: { ...args, changed: keyboardChanged, activated },
    template: `<fb-choice-group [label]="label" appearance="pill" [options]="options" [(value)]="value"
      (valueChange)="changed($event)" (optionActivate)="activated($event)" />`,
  }),
  play: async ({ canvas }) => {
    keyboardChanged.mockClear();
    activated.mockClear();
    await userEvent.tab();
    const first = canvas.getByRole('radio', { name: 'Глобал Фуд' });
    await expect(first).toHaveFocus();
    await userEvent.keyboard(' ');
    await expect(first).toBeChecked();
    await expect(keyboardChanged).toHaveBeenCalledOnce();
    await expect(keyboardChanged).toHaveBeenCalledWith('c1');
    await userEvent.keyboard(' ');
    await userEvent.click(first);
    await expect(keyboardChanged).toHaveBeenCalledOnce();
    await expect(activated).toHaveBeenCalledTimes(3);
    await expect(activated).toHaveBeenLastCalledWith('c1');
  },
});

/**
 * Работа с Reactive Forms: значение из поля, выбор пишет в поле, запись поля не вызывает
 * `valueChange`, `disable()` выключает группу. Если поле сразу вернуло прежнее значение,
 * отмеченным остаётся оно.
 */
export const WithFormControl = meta.story({
  decorators: [moduleMetadata({ imports: [ReactiveFormsModule] })],
  render: () => {
    formControl = new FormControl<string | null>('urgent');
    return {
      props: { control: formControl, options: TERMS, changed: keyboardChanged },
      template: `<fb-choice-group label="Срок изготовления" appearance="tile" [options]="options"
        [formControl]="control" (valueChange)="changed($event)" />`,
    };
  },
  play: async ({ canvas }) => {
    const control = formControl;
    keyboardChanged.mockClear();
    await waitFor(() => expect(canvas.getByRole('radio', { name: 'Срочный' })).toBeChecked());

    await userEvent.click(canvas.getByRole('radio', { name: 'Экстренный' }));
    await expect(control.value).toBe('emergency');
    await expect(control.dirty).toBe(true);
    await expect(keyboardChanged).toHaveBeenCalledOnce();
    await expect(keyboardChanged).toHaveBeenCalledWith('emergency');

    await userEvent.tab();
    await expect(control.touched).toBe(true);

    control.setValue('standard');
    await waitFor(() => expect(canvas.getByRole('radio', { name: 'Стандартный' })).toBeChecked());
    await expect(keyboardChanged).toHaveBeenCalledOnce();

    // Поле отказывается от «Срочный» и тут же возвращает прежнее значение.
    const sub = control.valueChanges.subscribe((v) => {
      if (v === 'urgent') {
        control.setValue('standard');
      }
    });
    await userEvent.click(canvas.getByRole('radio', { name: 'Срочный' }));
    await waitFor(() => expect(canvas.getByRole('radio', { name: 'Стандартный' })).toBeChecked());
    await expect(canvas.getByRole('radio', { name: 'Срочный' })).not.toBeChecked();
    sub.unsubscribe();

    control.disable();
    await waitFor(() => expect(canvas.getByRole('radio', { name: 'Срочный' })).toBeDisabled());
  },
});

/** Работа с `[(ngModel)]`. */
export const WithNgModel = meta.story({
  decorators: [moduleMetadata({ imports: [FormsModule] })],
  render: () => ({
    props: { picked: 'c2', options: COMPANIES },
    template: `
      <fb-choice-group label="Компания-заказчик" appearance="pill" [options]="options" [(ngModel)]="picked" />
      <p>Выбрано: <output>{{ picked }}</output></p>
    `,
  }),
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('radio', { name: 'Компания 2' })).toBeChecked();
    await userEvent.click(canvas.getByRole('radio', { name: 'Компания 3' }));
    await expect(canvas.getByRole('status')).toHaveTextContent('c3');
  },
});

/** Свой шаблон варианта (`ng-template fbChoiceOption`): рамку, фон и клавиатуру даёт группа. */
export const CustomTemplate = meta.story({
  decorators: [moduleMetadata({ imports: [ChoiceOptionTemplate] })],
  render: () => ({
    props: { options: TERMS },
    template: `
      <fb-choice-group label="Срок изготовления" appearance="tile" [options]="options" value="urgent">
        <ng-template fbChoiceOption let-option let-checked="checked">
          <strong>{{ option.label }}</strong>
          <small>{{ checked ? 'выбран' : 'не выбран' }}</small>
        </ng-template>
      </fb-choice-group>
    `,
  }),
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('radio', { name: 'Срочный выбран' })).toBeChecked();
    await expect(canvas.getByRole('radio', { name: 'Стандартный не выбран' })).not.toBeChecked();
  },
});

/** Длинный текст переносится внутри пилюли и плитки, а не распирает ряд. */
export const LongText = meta.story({
  render: () => ({
    props: {
      long: [
        { value: 'a', label: 'Очень длинное название варианта, которое не влезает в строку' },
        { value: 'b', label: 'Коротко' },
      ] satisfies ChoiceOption[],
    },
    template: `
      <div style="display:grid;gap:var(--space-6);width:280px;padding:var(--space-3);border:1px dashed var(--line-strong)">
        <fb-choice-group label="Пилюли" appearance="pill" [options]="long" value="a" />
        <fb-choice-group label="Плитки" appearance="tile" [options]="long" value="b" />
      </div>
    `,
  }),
  play: async ({ canvasElement }) => {
    for (const option of Array.from(
      canvasElement.querySelectorAll<HTMLElement>('.fb-choice-group__option'),
    )) {
      await expect(option.getBoundingClientRect().width).toBeLessThanOrEqual(256);
    }
  },
});

/** Телефон, 375 px: плитки столбиком на всю ширину (URG-13), пилюли в одну колонку (COMP-12). */
export const Phone = meta.story({
  globals: { viewport: { value: 'phone' } },
  render: () => ({
    props: { terms: TERMS, companies: COMPANIES },
    template: `
      <div style="display:grid;gap:var(--space-6)">
        <fb-choice-group label="Срок изготовления" appearance="tile" [options]="terms" value="standard" />
        <fb-choice-group label="Компания-заказчик" appearance="pill" [options]="companies" value="c1" />
      </div>
    `,
  }),
  play: async ({ canvasElement }) => {
    await expect(isPhone()).toBe(true);
    const [tiles, pills] = Array.from(
      canvasElement.querySelectorAll<HTMLElement>('fb-choice-group'),
    );
    for (const group of [tiles, pills]) {
      const width = group.getBoundingClientRect().width;
      const options = Array.from(group.querySelectorAll('.fb-choice-group__option')).map((o) =>
        o.getBoundingClientRect(),
      );
      await expect(options[1].top).toBeGreaterThan(options[0].top);
      await expect(Math.round(options[0].width)).toBe(Math.round(width));
    }
    for (const radio of radios(canvasElement)) {
      await expect(radio.getBoundingClientRect().height).toBeGreaterThanOrEqual(44);
    }
  },
});

/**
 * Широкий телефон, 600 px (COMP-11): пилюли — две равные колонки, нечётная последняя на всю
 * строку. Плитки — столбиком.
 */
export const PhoneWide = meta.story({
  globals: { viewport: { value: 'phoneWide' } },
  render: () => ({
    props: { companies: COMPANIES },
    template: `<fb-choice-group label="Компания-заказчик" appearance="pill" [options]="companies" value="c1" />`,
  }),
  play: async ({ canvasElement }) => {
    await expect(isPhone()).toBe(true);
    await expect(window.matchMedia('(max-width: 420px)').matches).toBe(false);
    const group = canvasElement.querySelector('fb-choice-group') as HTMLElement;
    const width = group.getBoundingClientRect().width;
    const [a, b, c] = Array.from(group.querySelectorAll('.fb-choice-group__option')).map((o) =>
      o.getBoundingClientRect(),
    );
    await expect(a.top).toBe(b.top);
    await expect(Math.round(a.width)).toBe(Math.round(b.width));
    await expect(a.width).toBeLessThan(width / 2);
    await expect(c.top).toBeGreaterThan(a.top);
    await expect(Math.round(c.width)).toBe(Math.round(width));
  },
});

/**
 * Компактная плотность (`compact`, как `.article-company-option`): промежуток 8 px, выбранный
 * выключенный вариант не бледнеет, остальные выключенные — бледные.
 */
export const Compact = meta.story({
  globals: { viewport: { value: 'desktop' } },
  render: () => ({
    props: { companies: COMPANIES },
    template: `
      <div style="display:grid;gap:var(--space-6)">
        <fb-choice-group label="Обычная" appearance="pill" [options]="companies" value="c1" />
        <fb-choice-group label="Компактная, выключена" appearance="pill" density="compact"
          [options]="companies" value="c1" disabled />
      </div>
    `,
  }),
  play: async ({ canvasElement }) => {
    const [normal, compact] = Array.from(
      canvasElement.querySelectorAll<HTMLElement>('.fb-choice-group__options'),
    );
    await expect(getComputedStyle(normal).columnGap).toBe('12px');
    await expect(getComputedStyle(compact).columnGap).toBe('8px');
    const faces = Array.from(compact.querySelectorAll<HTMLElement>('.fb-choice-group__face'));
    await expect(getComputedStyle(faces[0]).opacity).toBe('1');
    await expect(getComputedStyle(faces[1]).opacity).toBe('0.45');
  },
});

/** Компактная плотность на телефоне: пилюли не встают в колонки, а переносятся по ширине текста. */
export const CompactPhone = meta.story({
  globals: { viewport: { value: 'phone' } },
  render: () => ({
    props: {
      options: [
        { value: 'a', label: 'Пункт 1' },
        { value: 'b', label: 'Пункт 2' },
        { value: 'c', label: 'Пункт 3' },
      ] satisfies ChoiceOption[],
    },
    template: `<fb-choice-group label="Группа" appearance="pill" density="compact" [options]="options" value="a" />`,
  }),
  play: async ({ canvasElement }) => {
    await expect(isPhone()).toBe(true);
    const group = canvasElement.querySelector('fb-choice-group') as HTMLElement;
    const [a, b] = Array.from(group.querySelectorAll('.fb-choice-group__option')).map((o) =>
      o.getBoundingClientRect(),
    );
    await expect(a.top).toBe(b.top);
    await expect(a.width).toBeLessThan(group.getBoundingClientRect().width / 2);
  },
});
