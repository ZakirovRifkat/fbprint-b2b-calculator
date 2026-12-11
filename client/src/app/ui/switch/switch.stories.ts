import { signal } from '@angular/core';
import { FormControl, FormsModule, ReactiveFormsModule, Validators } from '@angular/forms';
import { expect, fn, userEvent, waitFor } from 'storybook/test';
import preview from '../../../../.storybook/preview';
import { Switch } from './switch';

/** Раскладка подписи в историях: переключатель слева, текст справа. */
const LABEL =
  'display:flex;align-items:flex-start;gap:var(--space-3);cursor:pointer;max-width:360px';

/**
 * Значение свойства из правила «ошибка при наведении», которое применимо к элементу.
 * Настоящий `:hover` в тесте не включить: `userEvent.hover` шлёт события, а не двигает указатель.
 * Поэтому проверяем само правило: оно есть, подходит элементу с ошибкой и красит в `--danger`.
 * Его вес выше правила наведения (`:hover:not(:disabled)` + атрибут ошибки).
 */
function hoverErrorValue(el: Element, prop: string): string {
  for (const sheet of Array.from(document.styleSheets)) {
    for (const rule of Array.from(sheet.cssRules)) {
      if (
        rule instanceof CSSStyleRule &&
        rule.selectorText.includes('aria-invalid') &&
        rule.selectorText.includes(':hover') &&
        el.matches(rule.selectorText.replace(/:hover/g, ''))
      ) {
        return rule.style.getPropertyValue(prop);
      }
    }
  }
  return '';
}

const meta = preview.meta({
  title: 'UI/Переключатель',
  component: Switch,
  args: {
    checked: false,
    disabled: false,
    invalid: false,
    label: 'Уведомления',
    changed: fn(),
  } as never,
  argTypes: {
    checked: { control: 'boolean', description: 'Родное свойство `checked`.' },
    disabled: { control: 'boolean', description: 'Родное свойство `disabled`.' },
    label: { control: 'text', description: 'Текст подписи `<label>` (не вход компонента).' },
    changed: { description: 'Родное событие `(change)`: новое значение `checked`.' },
  } as never,
  render: (args) => ({
    props: { ...args },
    moduleMetadata: { imports: [Switch] },
    template: `
      <label style="${LABEL}">
        <input type="checkbox" fbSwitch [checked]="checked" [disabled]="disabled" [invalid]="invalid"
          (change)="changed($any($event.target).checked)" />
        <span>{{ label }}</span>
      </label>
    `,
  }),
});

/**
 * Переключатель с подписью. **Новый элемент — на старом сайте его нет.** Настройки — на панели
 * Controls. Щелчок переключает, `role="switch"`, состояние — родной `checked`.
 */
export const Default = meta.story({
  play: async ({ canvas, args }) => {
    const changed = (args as unknown as { changed: ReturnType<typeof fn> }).changed;
    const sw = canvas.getByRole('switch', { name: 'Уведомления' });
    await expect(sw).not.toBeChecked();
    await expect(sw).not.toHaveAttribute('aria-checked');
    await expect(sw).not.toHaveAttribute('aria-invalid');
    await userEvent.click(sw);
    await expect(sw).toBeChecked();
    await expect(changed).toHaveBeenLastCalledWith(true);
  },
});

/** Все состояния: выключен, включён, оба недоступные, ошибка. */
export const States = meta.story({
  render: () => ({
    moduleMetadata: { imports: [Switch] },
    template: `
      <div style="display:grid;gap:var(--space-3)">
        <label style="${LABEL}"><input type="checkbox" fbSwitch /> Выключен</label>
        <label style="${LABEL}"><input type="checkbox" fbSwitch checked /> Включён</label>
        <label style="${LABEL}"><input type="checkbox" fbSwitch disabled /> Недоступен, выключен</label>
        <label style="${LABEL}"><input type="checkbox" fbSwitch checked disabled /> Недоступен, включён</label>
        <label style="${LABEL}"><input type="checkbox" fbSwitch invalid /> Ошибка</label>
        <label style="${LABEL}"><input type="checkbox" fbSwitch checked invalid /> Ошибка, включён</label>
      </div>
    `,
  }),
  play: async ({ canvas }) => {
    const on = canvas.getByRole('switch', { name: 'Включён' });
    await expect(on).toBeChecked();
    // Включён — дорожка --ink; выключен — --tint-strong.
    await expect(getComputedStyle(on).backgroundColor).toBe('rgb(24, 17, 67)');
    const off = canvas.getByRole('switch', { name: 'Выключен' });
    await expect(getComputedStyle(off).backgroundColor).toBe('rgb(229, 225, 239)');
    await expect(canvas.getByRole('switch', { name: 'Недоступен, включён' })).toBeDisabled();
    await expect(canvas.getByRole('switch', { name: 'Ошибка' })).toHaveAttribute(
      'aria-invalid',
      'true',
    );
    const errorOn = canvas.getByRole('switch', { name: 'Ошибка, включён' });
    await expect(errorOn).toBeChecked();
    await expect(errorOn).toHaveAttribute('aria-invalid', 'true');
    await expect(getComputedStyle(errorOn).boxShadow).toContain('rgb(180, 35, 24)');
    // Наведение не перекрашивает кольцо ошибки — ни у выключенного, ни у включённого.
    for (const el of [canvas.getByRole('switch', { name: 'Ошибка' }), errorOn]) {
      await userEvent.hover(el);
      await expect(hoverErrorValue(el, '--fb-switch-ring')).toContain('--danger');
      await expect(getComputedStyle(el).boxShadow).toContain('rgb(180, 35, 24)');
    }
  },
});

/** Выключен: бледный, не нажимается. */
export const Disabled = meta.story({
  args: { disabled: true, checked: true } as never,
  play: async ({ canvas }) => {
    const sw = canvas.getByRole('switch');
    await expect(sw).toBeDisabled();
    await expect(getComputedStyle(sw).opacity).toBe('0.45');
  },
});

/** Клавиатура: Tab ставит фокус (синяя рамка), пробел переключает. */
export const Keyboard = meta.story({
  play: async ({ canvas }) => {
    const sw = canvas.getByRole('switch');
    await userEvent.tab();
    await expect(sw).toHaveFocus();
    await expect(getComputedStyle(sw).outlineStyle).toBe('solid');
    await expect(getComputedStyle(sw).outlineColor).toBe('rgb(0, 114, 163)');
    await userEvent.keyboard(' ');
    await expect(sw).toBeChecked();
    await userEvent.keyboard(' ');
    await expect(sw).not.toBeChecked();
  },
});

/**
 * Reactive Forms: значение в обе стороны, `null` и `reset()` — выключен, выключение из формы,
 * ошибка тронутого поля.
 */
export const ReactiveForm = meta.story({
  render: () => {
    const control = new FormControl<boolean | null>(null, Validators.requiredTrue);
    const value = signal(control.value);
    control.valueChanges.subscribe((v) => value.set(v));
    const locked = new FormControl({ value: false, disabled: true });
    return {
      props: { control, locked, value, reset: () => control.reset() },
      moduleMetadata: { imports: [Switch, ReactiveFormsModule] },
      template: `
        <div style="display:grid;gap:var(--space-3);justify-items:start">
          <label style="${LABEL}"><input type="checkbox" fbSwitch [formControl]="control" /> Показывать подсказки</label>
          <label style="${LABEL}"><input type="checkbox" fbSwitch [formControl]="locked" /> Выключен формой</label>
          <output data-testid="value">{{ value() }}</output>
          <button type="button" (click)="reset()">Сбросить</button>
        </div>
      `,
    };
  },
  play: async ({ canvas }) => {
    const sw = canvas.getByRole('switch', { name: 'Показывать подсказки' });
    const value = canvas.getByTestId('value');
    // null — выключен.
    await expect(sw).not.toBeChecked();
    await expect(sw).not.toHaveAttribute('aria-invalid');

    await userEvent.click(sw);
    await expect(sw).toBeChecked();
    await waitFor(() => expect(value).toHaveTextContent('true'));
    await userEvent.keyboard(' ');
    await waitFor(() => expect(value).toHaveTextContent('false'));
    await userEvent.tab();
    await waitFor(() => expect(sw).toHaveAttribute('aria-invalid', 'true'));

    await userEvent.click(canvas.getByRole('button', { name: 'Сбросить' }));
    await waitFor(() => expect(sw).not.toHaveAttribute('aria-invalid'));
    await expect(sw).not.toBeChecked();

    await expect(canvas.getByRole('switch', { name: 'Выключен формой' })).toBeDisabled();
  },
});

/** `[(ngModel)]`. */
export const NgModel = meta.story({
  render: () => ({
    props: { state: { on: false } },
    moduleMetadata: { imports: [Switch, FormsModule] },
    template: `
      <div style="display:grid;gap:var(--space-3)">
        <label style="${LABEL}"><input type="checkbox" fbSwitch [(ngModel)]="state.on" /> Пункт 1</label>
        <output data-testid="value">{{ state.on ? 'Включено' : 'Выключено' }}</output>
      </div>
    `,
  }),
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getByRole('switch', { name: 'Пункт 1' }));
    await waitFor(() => expect(canvas.getByTestId('value')).toHaveTextContent('Включено'));
  },
});

/** Письмо справа налево: включённый ползунок стоит слева. */
export const RightToLeft = meta.story({
  render: () => ({
    moduleMetadata: { imports: [Switch] },
    template: `
      <div style="display:grid;gap:var(--space-3)">
        <label style="${LABEL}"><input type="checkbox" fbSwitch checked /> Слева направо</label>
        <div dir="rtl" lang="ar">
          <label style="${LABEL}"><input type="checkbox" fbSwitch checked aria-label="Справа налево" /> تشغيل</label>
        </div>
      </div>
    `,
  }),
  play: async ({ canvas }) => {
    const ltr = canvas.getByRole('switch', { name: 'Слева направо' });
    const rtl = canvas.getByRole('switch', { name: 'Справа налево' });
    // Ползунок 18 px, отступ 3 px: включён слева направо — left 19 px, справа налево — 3 px.
    await expect(getComputedStyle(ltr, '::after').left).toBe('19px');
    await expect(getComputedStyle(rtl, '::after').left).toBe('3px');
  },
});

/** Длинная подпись переносится, переключатель стоит по первой строке. */
export const LongText = meta.story({
  args: {
    label:
      'Очень длинная подпись переключателя, которая не помещается в одну строку и переносится под текстом',
  } as never,
});

/**
 * Телефон: область нажатия не меньше 44 px (`--tap`) по высоте и ширине.
 * Щелчок над дорожкой, но внутри области, попадает в переключатель.
 */
export const Phone = meta.story({
  globals: { viewport: { value: 'phone' } },
  render: () => ({
    moduleMetadata: { imports: [Switch] },
    template: `
      <div style="padding:var(--space-8)">
        <input type="checkbox" fbSwitch aria-label="Пункт без подписи" />
      </div>
    `,
  }),
  play: async ({ canvas }) => {
    const sw = canvas.getByRole('switch', { name: 'Пункт без подписи' });
    const area = getComputedStyle(sw, '::before');
    await expect(parseFloat(area.width)).toBeGreaterThanOrEqual(44);
    await expect(parseFloat(area.height)).toBeGreaterThanOrEqual(44);

    // Точка в 8 px над дорожкой — вне дорожки, внутри области нажатия.
    const rect = sw.getBoundingClientRect();
    const hit = document.elementFromPoint(rect.left + rect.width / 2, rect.top - 8);
    await expect(hit).toBe(sw);
    (hit as HTMLElement).click();
    await expect(sw).toBeChecked();
  },
});
