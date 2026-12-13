import {
  ChangeDetectionStrategy,
  Component,
  ViewEncapsulation,
  booleanAttribute,
  computed,
  contentChild,
  effect,
  input,
  isDevMode,
  untracked,
} from '@angular/core';
import { FB_FIELD_CONTROL } from './field-control';
import { FormFieldErrorMessages, resolveErrorMessage } from './form-field-errors';

export type { FormFieldErrorMessages } from './form-field-errors';
export { FB_FIELD_CONTROL, FIELD_TEXTFIELD_CLASS } from './field-control';
export type { FieldControl, FieldCounter } from './field-control';
export { FieldControlBase } from './field-control-base';
export { TaigaFieldControl } from './taiga-field-control';

/**
 * Высота поля:
 * - `md` — не меньше 48 px (`--control-lg`), поля окон (FIELD-05). Фокус — синяя рамка (FIELD-11);
 * - `lg` — 62 px (`--field-lg`), крупное поле. Фокус — тёмная рамка с тенью (FIELD-12).
 */
export type FormFieldSize = 'md' | 'lg';

/** `undefined` — не задано (решает поле), иначе обычное булево из атрибута. */
function optionalBoolean(value: unknown): boolean | undefined {
  return value === undefined || value === null ? undefined : booleanAttribute(value);
}

let nextId = 0;

/**
 * Обёртка поля формы: подпись над полем, звёздочка обязательности, рамка поля,
 * подсказка, ошибка и счётчик под полем. Схема — как `MatFormField`.
 *
 * ```html
 * <fb-form-field label="Название" hint="Как на этикетке" [errorMessages]="{ required: 'Укажите название' }">
 *   <input fbInput formControlName="name" autocomplete="off" />
 * </fb-form-field>
 * ```
 *
 * **Поле внутри** — любой элемент, который предоставляет `FB_FIELD_CONTROL`
 * (контракт `FieldControl`): `input[fbInput]`, `textarea[fbTextarea]` или компонент поля
 * на Taiga со своим `tui-textfield` (пример — в JSDoc `FieldControl`). Обёртка находит поле
 * через `contentChild`, читает его сигналы и передаёт ему `id` подсказки и ошибки.
 * Атрибуты доступности на элемент ставит само поле. Подпись связана с полем через `for`.
 *
 * **Ошибки**
 * - С контролом: текст первой ошибки тронутого (`touched`) контрола. Тексты — из
 *   `errorMessages`, иначе общие. При отправке формы страница зовёт `form.markAllAsTouched()`
 *   и ставит фокус на первое поле с ошибкой.
 * - Ошибка сервера при контроле — `control.setErrors({ server: 'Текст' })` и
 *   `markAsTouched()`: строковое значение ошибки показывается как есть.
 * - Без контрола: строка во входе `error`. При контроле вход `error` не используется.
 * - Ошибка объявляется диктору вежливо (`aria-live="polite"`) и читается при фокусе
 *   через `aria-describedby`.
 *
 * **Обязательность.** Звёздочка, если поле обязательное (`required` у элемента,
 * `Validators.required` или `Validators.requiredTrue` у контрола), кроме выключенного
 * и только для чтения (FIELD-35). Вход `required` обёртки перекрывает только звёздочку
 * и `aria-required`: родной атрибут `required` он не ставит и не снимает, проверку контрола
 * не меняет — их согласует форма.
 *
 * Требования: `requirements/components/ui-form-field.md` (FIELD-01, 05, 11, 12, 15, 31, 35).
 */
@Component({
  selector: 'fb-form-field',
  changeDetection: ChangeDetectionStrategy.OnPush,
  // Без инкапсуляции: стили должны доставать до поля из слота и до tui-textfield
  // внутри компонентов полей. Все селекторы начинаются с .fb-form-field.
  encapsulation: ViewEncapsulation.None,
  host: {
    class: 'fb-form-field',
    '[class.fb-form-field--lg]': 'size() === "lg"',
    '[class.fb-form-field--invalid]': 'invalid()',
    '[class.fb-form-field--focused]': '!!control()?.focused()',
    '[class.fb-form-field--disabled]': '!!control()?.disabled()',
    '[class.fb-form-field--readonly]': '!!control()?.readonly() && !control()?.disabled()',
  },
  templateUrl: './form-field.html',
  styleUrl: './form-field.scss',
})
export class FormField {
  /** Подпись над полем. Пустая — подписи нет, тогда у поля нужен свой `aria-label` (FIELD-31). */
  readonly label = input('');
  /** Подсказка под полем, мелким приглушённым текстом (FIELD-15). Пустая — подсказки нет. */
  readonly hint = input('');
  /**
   * Текст ошибки для поля без контрола. Показывается сразу. Для поля с контролом —
   * `control.setErrors({ server: 'Текст' })`. `null` или пустая строка — ошибки нет.
   */
  readonly error = input<string | null | undefined>(null);
  /**
   * Тексты ошибок контрола по ключам проверок: `{ required: 'Укажите название' }`.
   * Если текста нет — строка из самой ошибки или общий текст («Заполните поле»).
   */
  readonly errorMessages = input<FormFieldErrorMessages>({});
  /**
   * Обязательность. Не задано — решает поле. `true`/`false` перекрывает звёздочку
   * и `aria-required` поля; родной `required` и проверки контрола не трогает.
   */
  readonly required = input<boolean | undefined, unknown>(undefined, {
    transform: optionalBoolean,
  });
  /** Высота поля. */
  readonly size = input<FormFieldSize>('md');

  /** Поле внутри обёртки. */
  protected readonly control = contentChild(FB_FIELD_CONTROL, { descendants: true });

  private readonly baseId = `fb-form-field-${nextId++}`;
  protected readonly labelId = `${this.baseId}-label`;
  protected readonly hintId = `${this.baseId}-hint`;
  protected readonly errorId = `${this.baseId}-error`;

  private readonly stringError = computed(() =>
    this.control()?.ngControl ? '' : (this.error()?.trim() ?? ''),
  );

  /** Текст ошибки, видимый сейчас. */
  protected readonly shownError = computed(() => {
    const control = this.control();
    if (control?.ngControl) {
      return resolveErrorMessage(control.errors(), this.errorMessages());
    }
    return this.stringError() || null;
  });

  protected readonly invalid = computed(() => !!this.shownError() || !!this.control()?.invalid());

  protected readonly showRequired = computed(() => {
    const control = this.control();
    return !!control?.required() && !control.disabled() && !control.readonly();
  });

  protected readonly counter = computed(() => this.control()?.counter?.() ?? null);

  constructor() {
    // Передаём полю id подсказки и ошибки, строку ошибки и перекрытие обязательности.
    // При смене поля в слоте прежнее очищается (onCleanup).
    effect((onCleanup) => {
      const control = this.control();
      if (!control) {
        return;
      }
      const ids = [
        ...(this.hint() ? [this.hintId] : []),
        ...(this.shownError() ? [this.errorId] : []),
      ];
      const hasError = !!this.stringError();
      const required = this.required();
      untracked(() => {
        control.setDescribedByIds(ids);
        control.setExternalError(hasError);
        control.setRequiredOverride(required);
      });
      onCleanup(() => {
        control.setDescribedByIds([]);
        control.setExternalError(false);
        control.setRequiredOverride(undefined);
      });
    });

    if (isDevMode()) {
      effect(() => {
        if (this.control()?.ngControl && this.error()?.trim()) {
          console.warn(
            'fb-form-field: вход error не используется у поля с контролом. ' +
              'Ошибку сервера ставьте через control.setErrors({ server: "…" }).',
          );
        }
      });
    }
  }

  protected onBoxClick(event: MouseEvent): void {
    this.control()?.onContainerClick?.(event);
  }
}
