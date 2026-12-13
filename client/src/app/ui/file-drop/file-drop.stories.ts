import { signal } from '@angular/core';
import { FormControl, ReactiveFormsModule, Validators } from '@angular/forms';
import { expect, fn, userEvent, waitFor } from 'storybook/test';
import preview from '../../../../.storybook/preview';
import { FormField } from '../form-field/form-field';
import { FileDrop } from './file-drop';

const XLSX_ACCEPT = '.xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

function file(name: string, content = 'данные', type = ''): File {
  return new File(content ? [content] : [], name, { type });
}

function transfer(files: File[]): DataTransfer {
  const dt = new DataTransfer();
  for (const f of files) dt.items.add(f);
  return dt;
}

/** Выбрать файлы так, будто их отдало системное окно выбора. */
function chooseFiles(zone: Element, files: File[]): void {
  const input = zone.querySelector('input[type="file"]') as HTMLInputElement;
  input.files = transfer(files).files;
  input.dispatchEvent(new Event('change', { bubbles: true }));
}

/** Событие перетаскивания с файлами (или текстом) над элементом. */
function drag(
  target: Element,
  type: string,
  data: DataTransfer,
  relatedTarget: EventTarget | null = null,
): void {
  target.dispatchEvent(
    new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer: data, relatedTarget }),
  );
}

/** Селекторы правил `(pointer: coarse)`, которые прячут элемент (`display: none`). */
function touchHiddenSelectors(): string[] {
  const found: string[] = [];
  for (const sheet of Array.from(document.styleSheets)) {
    let rules: CSSRuleList;
    try {
      rules = sheet.cssRules;
    } catch {
      continue;
    }
    for (const rule of Array.from(rules)) {
      if (!(rule instanceof CSSMediaRule)) continue;
      if (!rule.conditionText.includes('pointer: coarse')) continue;
      for (const inner of Array.from(rule.cssRules)) {
        if (inner instanceof CSSStyleRule && inner.style.display === 'none') {
          found.push(inner.selectorText);
        }
      }
    }
  }
  return found;
}

/** Окно действительно узкое (история с телефоном): иначе история должна упасть. */
async function expectPhoneViewport(): Promise<void> {
  await expect(document.documentElement.clientWidth).toBeLessThanOrEqual(375);
}

type Spy = ReturnType<typeof fn>;
const spies = (args: unknown) => args as { filesSelected: Spy; filesRejected: Spy };

const meta = preview.meta({
  title: 'UI/Зона файла',
  component: FileDrop,
  args: {
    variant: 'large',
    accept: XLSX_ACCEPT,
    multiple: false,
    disabled: false,
    loading: false,
    label: 'Заявка из Excel',
    dropHint: 'перетащите файл сюда',
    orText: 'или',
    pickText: undefined,
    repickText: undefined,
    chosenLabel: 'Файл выбран:',
    fileName: null,
    autoChosen: true,
    loadingText: 'Загрузка…',
    typeErrorText: 'Нужен файл Excel в формате .xlsx.',
    emptyErrorText: 'Файл пустой',
    error: '',
    ariaLabel: '',
    ariaLabelledby: '',
  } as never,
  argTypes: {
    variant: { control: 'inline-radio', options: ['large', 'compact'] },
  },
  render: (args) => ({
    props: { filesSelected: fn(), filesRejected: fn(), ...args },
    template: `
      <div style="max-width:640px">
        <fb-file-drop [variant]="variant" [accept]="accept" [multiple]="multiple"
          [disabled]="disabled" [loading]="loading" [label]="label" [dropHint]="dropHint"
          [orText]="orText" [pickText]="pickText" [repickText]="repickText"
          [chosenLabel]="chosenLabel" [fileName]="fileName" [autoChosen]="autoChosen"
          [loadingText]="loadingText" [typeErrorText]="typeErrorText"
          [emptyErrorText]="emptyErrorText" [error]="error" [ariaLabel]="ariaLabel"
          [ariaLabelledby]="ariaLabelledby"
          (filesSelected)="filesSelected($event)" (filesRejected)="filesRejected($event)" />
      </div>
    `,
  }),
});

/** Зона с настройками на панели Controls. Выбор файла через поле — зона «файл выбран». */
export const Default = meta.story({
  args: { filesSelected: fn(), filesRejected: fn() } as never,
  play: async ({ canvas, canvasElement, args }) => {
    const zone = canvasElement.querySelector('fb-file-drop') as HTMLElement;
    await expect(zone).toHaveAttribute('role', 'group');
    await expect(zone).toHaveAttribute('aria-label', 'Заявка из Excel');
    await expect(canvas.getByRole('button', { name: 'Выбрать файл' })).toBeEnabled();

    const f = file('Заявка июнь.xlsx');
    chooseFiles(zone, [f]);
    await expect(spies(args).filesSelected).toHaveBeenCalledWith([f]);
    await waitFor(() => expect(zone).toHaveClass('fb-file-drop--chosen'));
    await expect(zone).toHaveTextContent('Файл выбран: Заявка июнь.xlsx');
    await expect(canvas.getByRole('button', { name: 'Выбрать другой файл' })).toBeVisible();
    // IMPZONE-03: поле очищено, тот же файл можно выбрать снова.
    await expect((zone.querySelector('input') as HTMLInputElement).value).toBe('');
  },
});

/** Оба вида: `large` (как «Заявка из Excel») и `compact` (как строка загрузки макета). */
export const Variants = meta.story({
  render: () => ({
    template: `
      <div style="display:grid;gap:var(--space-6);max-width:640px">
        <fb-file-drop variant="large" label="Заявка из Excel" accept=".xlsx" />
        <fb-file-drop variant="compact" label="Заменить" accept=".jpg,.jpeg,image/jpeg" />
        <fb-file-drop variant="compact" accept=".pdf,application/pdf" />
      </div>
    `,
  }),
  play: async ({ canvasElement }) => {
    const [large, compact] = Array.from(canvasElement.querySelectorAll('fb-file-drop'));
    await expect(compact.querySelector('p')?.textContent?.replace(/\s+/g, ' ').trim()).toBe(
      'Заменить: перетащите файл сюда или выберите',
    );
    // Кегль как на сайте: в large текст мелкий, кнопка обычная; compact — обычный, medium.
    const px = (el: Element | null) => getComputedStyle(el as Element).fontSize;
    await expect(px(large.querySelector('.fb-file-drop__text'))).toBe('14px');
    await expect(px(large.querySelector('button'))).toBe('16px');
    await expect(px(compact.querySelector('.fb-file-drop__text'))).toBe('16px');
    await expect(getComputedStyle(compact).fontWeight).toBe('500');
    // IMPZONE-24: на сенсорном экране подсказка скрыта только в large.
    const hidden = touchHiddenSelectors().filter((s) => s.includes('fb-file-drop__drag-hint'));
    await expect(hidden.length).toBeGreaterThan(0);
    await expect(hidden.every((s) => s.includes('fb-file-drop--large'))).toBe(true);
  },
});

/** Над зоной тащат файл: рамка и фон розовые. Не мигает над текстом и кнопкой (IMPZONE-05). */
export const DragOver = meta.story({
  args: { filesSelected: fn(), filesRejected: fn() } as never,
  play: async ({ canvasElement, args }) => {
    const zone = canvasElement.querySelector('fb-file-drop') as HTMLElement;
    const text = zone.querySelector('p') as HTMLElement;
    const files = transfer([file('a.xlsx')]);

    // Текст, а не файл, состояние не включает (IMPZONE-04).
    const plain = new DataTransfer();
    plain.setData('text/plain', 'строка');
    drag(zone, 'dragenter', plain);
    await expect(zone).not.toHaveClass('fb-file-drop--over');

    drag(zone, 'dragenter', files);
    await waitFor(() => expect(zone).toHaveClass('fb-file-drop--over'));
    // Цвет меняется плавно за --duration-fast: ждём конца перехода.
    await waitFor(() => expect(getComputedStyle(zone).borderTopColor).toBe('rgb(228, 0, 124)'));
    await waitFor(() => expect(getComputedStyle(zone).backgroundColor).toBe('rgb(253, 238, 246)'));

    drag(text, 'dragenter', files);
    drag(zone, 'dragleave', files, text);
    await expect(zone).toHaveClass('fb-file-drop--over');
    drag(text, 'dragleave', files, document.body);
    await waitFor(() => expect(zone).not.toHaveClass('fb-file-drop--over'));

    // Esc над вложенным элементом: dragleave без relatedTarget снимает подсветку.
    drag(zone, 'dragenter', files);
    drag(text, 'dragenter', files);
    drag(text, 'dragleave', files, null);
    await waitFor(() => expect(zone).not.toHaveClass('fb-file-drop--over'));

    // Бросили два файла без multiple: берётся первый (IMPZONE-06).
    const first = file('первый.xlsx');
    drag(zone, 'dragenter', transfer([first, file('второй.xlsx')]));
    drag(zone, 'drop', transfer([first, file('второй.xlsx')]));
    await expect(spies(args).filesSelected).toHaveBeenCalledWith([first]);
    await waitFor(() => expect(zone).not.toHaveClass('fb-file-drop--over'));
    await waitFor(() => expect(zone).toHaveTextContent('первый.xlsx'));
  },
});

/** Пустой файл и чужой тип: ошибка видна в зоне, файл уходит в `filesRejected`. */
export const Rejected = meta.story({
  args: { filesSelected: fn(), filesRejected: fn() } as never,
  play: async ({ canvas, canvasElement, args }) => {
    const zone = canvasElement.querySelector('fb-file-drop') as HTMLElement;
    const { filesSelected, filesRejected } = spies(args);

    const csv = file('таблица.csv', 'a;b', 'text/csv');
    drag(zone, 'drop', transfer([csv]));
    await expect(filesRejected).toHaveBeenCalledWith([{ file: csv, reason: 'type' }]);
    const alert = await canvas.findByRole('alert');
    await expect(alert).toHaveTextContent('Нужен файл Excel в формате .xlsx.');
    await expect(zone).toHaveClass('fb-file-drop--error');
    // Кнопка выбора связана с текстом ошибки.
    const describedBy = canvas.getByRole('button').getAttribute('aria-describedby') ?? '';
    await expect(describedBy).toContain(alert.id);

    // Та же ошибка ещё раз — абзац создаётся заново, диктор объявит её снова.
    drag(zone, 'drop', transfer([csv]));
    await waitFor(() => expect(canvas.getByRole('alert')).not.toBe(alert));

    // Пустой файл с чужим расширением — сначала проверяется пустота.
    const empty = file('пустой.csv', '');
    chooseFiles(zone, [empty]);
    await expect(filesRejected).toHaveBeenLastCalledWith([{ file: empty, reason: 'empty' }]);
    await waitFor(() => expect(canvas.getByRole('alert')).toHaveTextContent('Файл пустой'));
    await expect(filesSelected).not.toHaveBeenCalled();
  },
});

/**
 * Отказ после выбранного файла: значение не меняется, но вид однозначный — ошибка.
 * Зелёной надписи и имени прежнего файла нет, кнопка «Выбрать другой файл».
 */
export const ErrorAfterChosen = meta.story({
  args: { filesSelected: fn(), filesRejected: fn() } as never,
  play: async ({ canvas, canvasElement, args }) => {
    const zone = canvasElement.querySelector('fb-file-drop') as HTMLElement;
    const good = file('прежний.xlsx');
    chooseFiles(zone, [good]);
    await waitFor(() => expect(zone).toHaveClass('fb-file-drop--chosen'));

    chooseFiles(zone, [file('чужой.pdf', 'x', 'application/pdf')]);
    await waitFor(() => expect(zone).toHaveClass('fb-file-drop--error'));
    await expect(zone).not.toHaveClass('fb-file-drop--chosen');
    await expect(zone).not.toHaveTextContent('прежний.xlsx');
    await expect(zone).not.toHaveTextContent('Файл выбран');
    await expect(canvas.getByRole('alert')).toHaveTextContent('Нужен файл Excel');
    await expect(canvas.getByRole('button', { name: 'Выбрать другой файл' })).toBeVisible();
    await expect(spies(args).filesSelected).toHaveBeenCalledTimes(1);
  },
});

/** Ошибка извне (например, файл не прочитался) — тот же вид. */
export const ExternalError = meta.story({
  args: {
    error: 'Не удалось прочитать файл. Сохраните таблицу в формате .xlsx и попробуйте снова.',
  } as never,
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('alert')).toHaveTextContent('Не удалось прочитать файл.');
  },
});

/** Файл выбран: галочка, зелёная сплошная рамка, «Выбрать другой файл» (IMPZONE-17). */
export const Chosen = meta.story({
  args: { chosenLabel: 'Файл загружен:', fileName: 'Заявка.xlsx · 12 строк' } as never,
  render: (args) => ({
    props: args,
    template: `
      <div style="display:grid;gap:var(--space-6);max-width:640px">
        <fb-file-drop variant="large" [label]="label" [chosenLabel]="chosenLabel" [fileName]="fileName" />
        <fb-file-drop variant="compact" label="Заменить" fileName="макет_80x120.jpg" />
      </div>
    `,
  }),
  play: async ({ canvas, canvasElement }) => {
    const [large] = Array.from(canvasElement.querySelectorAll('fb-file-drop')) as HTMLElement[];
    await expect(large).toHaveTextContent('Файл загружен: Заявка.xlsx · 12 строк');
    await expect(getComputedStyle(large).borderTopStyle).toBe('solid');
    await waitFor(() => expect(getComputedStyle(large).borderTopColor).toBe('rgb(183, 220, 205)'));
    await expect(canvas.getByRole('button', { name: 'Выбрать другой файл' })).toBeVisible();
    await expect(canvas.getByRole('button', { name: 'выбрать другой' })).toBeVisible();
  },
});

/** Выключена: бледная, кнопка не нажимается, брошенный файл не принимается. */
export const Disabled = meta.story({
  args: { disabled: true, filesSelected: fn(), filesRejected: fn() } as never,
  play: async ({ canvas, canvasElement, args }) => {
    const zone = canvasElement.querySelector('fb-file-drop') as HTMLElement;
    await expect(canvas.getByRole('button')).toBeDisabled();
    await expect(zone).toHaveAttribute('aria-disabled', 'true');
    await expect(getComputedStyle(zone).opacity).toBe('0.45');
    drag(zone, 'dragenter', transfer([file('a.xlsx')]));
    drag(zone, 'drop', transfer([file('a.xlsx')]));
    await expect(zone).not.toHaveClass('fb-file-drop--over');
    await expect(spies(args).filesSelected).not.toHaveBeenCalled();
  },
});

/** Загрузка: кружок вместо иконки, `aria-busy` у кнопки, кнопка не бледнеет. */
export const Loading = meta.story({
  args: { loading: true, loadingText: 'Читаем файл…' } as never,
  render: (args) => ({
    props: args,
    template: `
      <div style="display:grid;gap:var(--space-6);max-width:640px">
        <fb-file-drop variant="large" [label]="label" [loading]="loading" [loadingText]="loadingText" />
        <fb-file-drop variant="compact" [loading]="loading" loadingText="Загружаем макет…" />
      </div>
    `,
  }),
  play: async ({ canvasElement }) => {
    const [large] = Array.from(canvasElement.querySelectorAll('fb-file-drop')) as HTMLElement[];
    const button = large.querySelector('button') as HTMLButtonElement;
    await expect(large).not.toHaveAttribute('aria-busy');
    await expect(large.querySelector('fb-spinner')).not.toBeNull();
    await expect(large).toHaveTextContent('Читаем файл…');
    await expect(button).toHaveAttribute('aria-busy', 'true');
    await expect(getComputedStyle(button).opacity).toBe('1');
  },
});

/**
 * Клавиатура: Tab ставит фокус на кнопку выбора, Enter и пробел открывают окно (IMPZONE-21).
 * После выбора и во время загрузки фокус остаётся на той же кнопке.
 */
export const Keyboard = meta.story({
  render: () => {
    const loading = signal(false);
    return {
      props: { loading, onSelected: () => loading.set(true) },
      template: `
        <div style="max-width:640px">
          <fb-file-drop label="Документы" accept=".pdf" [loading]="loading()"
            (filesSelected)="onSelected()" />
        </div>
      `,
    };
  },
  play: async ({ canvas, canvasElement }) => {
    const zone = canvasElement.querySelector('fb-file-drop') as HTMLElement;
    const input = zone.querySelector('input[type="file"]') as HTMLInputElement;
    let opened = 0;
    // Системное окно в тесте не нужно: считаем запросы на его открытие.
    input.addEventListener('click', (e) => {
      e.preventDefault();
      opened++;
    });
    await userEvent.tab();
    const button = canvas.getByRole('button', { name: 'Выбрать файл' });
    await expect(button).toHaveFocus();
    await userEvent.keyboard('{Enter}');
    await expect(opened).toBe(1);
    await userEvent.keyboard(' ');
    await expect(opened).toBe(2);

    // Окно «вернуло» файл: зона «выбран», потом загрузка — фокус на той же кнопке.
    chooseFiles(zone, [file('отчёт.pdf')]);
    await waitFor(() => expect(button).toHaveAttribute('aria-busy', 'true'));
    await expect(zone.querySelector('button')).toBe(button);
    await expect(document.activeElement).toBe(button);
    await expect(getComputedStyle(button).opacity).toBe('1');
  },
});

/** Несколько файлов: принятые — в `filesSelected`, чужие — в `filesRejected`. */
export const Multiple = meta.story({
  args: {
    variant: 'compact',
    label: '',
    multiple: true,
    accept: 'image/*',
    typeErrorText: 'Нужна картинка',
    filesSelected: fn(),
    filesRejected: fn(),
  } as never,
  play: async ({ canvasElement, args }) => {
    const zone = canvasElement.querySelector('fb-file-drop') as HTMLElement;
    const a = file('a.png', 'x', 'image/png');
    const b = file('b.jpg', 'x', 'image/jpeg');
    const doc = file('c.pdf', 'x', 'application/pdf');
    drag(zone, 'drop', transfer([a, doc, b]));
    await expect(spies(args).filesSelected).toHaveBeenCalledWith([a, b]);
    await expect(spies(args).filesRejected).toHaveBeenCalledWith([{ file: doc, reason: 'type' }]);
    // Отказ есть — ошибка побеждает, имена принятых видны снова после успешного выбора.
    await waitFor(() => expect(zone).toHaveClass('fb-file-drop--error'));
    drag(zone, 'drop', transfer([a, b]));
    await waitFor(() => expect(zone).toHaveTextContent('a.png, b.jpg'));
  },
});

const LONG_NAME =
  'Очень_длинное_имя_файла_без_пробелов_которое_не_помещается_в_одну_строку_2026.xlsx';

/** Длинное имя файла переносится в любом месте и не раздвигает зону (IMPZONE-27). */
export const LongName = meta.story({
  args: { fileName: LONG_NAME } as never,
  play: async ({ canvasElement }) => {
    const zone = canvasElement.querySelector('fb-file-drop') as HTMLElement;
    await expect(zone.scrollWidth).toBeLessThanOrEqual(zone.clientWidth + 1);
  },
});

/** Длинное имя в compact тоже переносится. */
export const CompactLongName = meta.story({
  args: { variant: 'compact', label: 'Заменить', fileName: LONG_NAME } as never,
  play: async ({ canvasElement }) => {
    const zone = canvasElement.querySelector('fb-file-drop') as HTMLElement;
    await expect(zone).toHaveTextContent(LONG_NAME);
    await expect(zone.scrollWidth).toBeLessThanOrEqual(zone.clientWidth + 1);
  },
});

/** Телефон: кнопка отдельной строкой под текстом, прижата влево (IMPZONE-25). */
export const Phone = meta.story({
  globals: { viewport: { value: 'phone' } },
  play: async ({ canvas, canvasElement }) => {
    await expectPhoneViewport();
    const zone = canvasElement.querySelector('fb-file-drop') as HTMLElement;
    const text = zone.querySelector('p') as HTMLElement;
    const button = canvas.getByRole('button', { name: 'Выбрать файл' });
    await expect(button.getBoundingClientRect().top).toBeGreaterThan(
      text.getBoundingClientRect().bottom - 1,
    );
    await expect(button.getBoundingClientRect().left).toBeLessThan(
      text.getBoundingClientRect().left,
    );
    await expect(button.getBoundingClientRect().height).toBeGreaterThanOrEqual(44);
  },
});

/** Телефон, compact: строка переносится, зона не шире экрана. */
export const CompactPhone = meta.story({
  args: { variant: 'compact', label: 'Заменить', accept: '.jpg,.jpeg,image/jpeg' } as never,
  globals: { viewport: { value: 'phone' } },
  play: async ({ canvas, canvasElement }) => {
    await expectPhoneViewport();
    const zone = canvasElement.querySelector('fb-file-drop') as HTMLElement;
    await expect(zone.scrollWidth).toBeLessThanOrEqual(zone.clientWidth + 1);
    await expect(zone.getBoundingClientRect().right).toBeLessThanOrEqual(375);
    await expect(canvas.getByRole('button', { name: 'выберите' })).toBeVisible();
    await expect(zone).toHaveTextContent('Заменить: перетащите файл сюда или выберите');
  },
});

/**
 * Зона внутри `fb-form-field`: подпись обёртки связана с кнопкой выбора (`for` → `id`),
 * подсказка и ошибка — в `aria-describedby` кнопки. Ошибка формы видна после `touched`.
 */
export const InFormField = meta.story({
  render: () => ({
    moduleMetadata: { imports: [FormField, ReactiveFormsModule] },
    props: { control: new FormControl<File[] | null>(null, Validators.required) },
    template: `
      <div style="max-width:640px">
        <fb-form-field label="Документ" hint="PDF до 10 МБ"
          [errorMessages]="{ required: 'Выберите файл' }">
          <fb-file-drop variant="compact" accept=".pdf,application/pdf" [formControl]="control" />
        </fb-form-field>
      </div>
    `,
  }),
  play: async ({ canvas, canvasElement }) => {
    const label = canvasElement.querySelector('.fb-form-field__label') as HTMLLabelElement;
    const button = canvasElement.querySelector('fb-file-drop button') as HTMLButtonElement;
    const hint = canvasElement.querySelector('.fb-form-field__hint') as HTMLElement;
    const error = canvasElement.querySelector('.fb-form-field__error') as HTMLElement;

    await waitFor(() => expect(label.htmlFor).toBe(button.id));
    await expect(button.id).not.toBe('');
    // Подпись обёртки — имя кнопки.
    await expect(canvas.getByRole('button', { name: /Документ/ })).toBe(button);
    await expect(button.getAttribute('aria-describedby') ?? '').toContain(hint.id);
    await expect(error).toHaveTextContent('');

    // Фокус ушёл с кнопки — контрол тронут, видна ошибка формы.
    await userEvent.tab();
    await expect(button).toHaveFocus();
    await userEvent.tab();
    await waitFor(() => expect(error).toHaveTextContent('Выберите файл'));
    await expect(button).toHaveAttribute('aria-invalid', 'true');
    await expect(button.getAttribute('aria-describedby') ?? '').toContain(error.id);

    // Выбрали подходящий файл — ошибка ушла.
    chooseFiles(canvasElement.querySelector('fb-file-drop') as Element, [file('отчёт.pdf')]);
    await waitFor(() => expect(error).toHaveTextContent(''));
    await expect(button).not.toHaveAttribute('aria-invalid');
  },
});
