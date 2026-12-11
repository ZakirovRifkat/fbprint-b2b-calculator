import {
  Directive,
  booleanAttribute,
  computed,
  effect,
  input,
  numberAttribute,
  signal,
  untracked,
} from '@angular/core';
import { FB_FIELD_CONTROL, FieldCounter } from '../form-field/field-control';
import { NativeFieldControl } from '../form-field/native-field-control';

function optionalNumber(value: unknown): number | null {
  return value === null || value === undefined || value === '' ? null : numberAttribute(value);
}

/**
 * Многострочное поле на родном `<textarea>`. Ставится внутрь `fb-form-field`, вид даёт обёртка.
 * Высота — по строкам (`rows`, по умолчанию 3), тянется только по высоте (FIELD-05).
 *
 * ```html
 * <fb-form-field label="Наименование">
 *   <textarea fbTextarea formControlName="title" maxlength="300" counter></textarea>
 * </fb-form-field>
 * ```
 *
 * С `counter` и `maxlength` под полем справа виден счётчик «12 / 300». Он только для глаз
 * (`aria-hidden`): диктор узнаёт предел из родного `maxlength`, но число введённых символов
 * по мере ввода не слышит.
 *
 * Значение — через контрол или `[value]`; счётчик следит за обоими и за вводом.
 * Остальное — как у `input[fbInput]`: `disabled`, `readonly`, `required`, `aria-describedby`
 * ставьте входами, а не `[attr.…]`.
 */
@Directive({
  selector: 'textarea[fbTextarea]',
  providers: [{ provide: FB_FIELD_CONTROL, useExisting: Textarea }],
  host: {
    class: 'fb-field-native--textarea',
    '[rows]': 'rows()',
    '[attr.maxlength]': 'maxlength()',
    '(input)': 'syncLength()',
  },
})
export class Textarea extends NativeFieldControl {
  /** Высота в строках. */
  readonly rows = input(3, { transform: numberAttribute });
  /** Наибольшая длина в символах; `null` — без ограничения. */
  readonly maxlength = input<number | null, unknown>(null, { transform: optionalNumber });
  /** Показать счётчик символов под полем. Работает вместе с `maxlength`. */
  // Псевдоним: имя counter занято сигналом контракта FieldControl.
  // eslint-disable-next-line @angular-eslint/no-input-rename
  readonly showCounter = input(false, { alias: 'counter', transform: booleanAttribute });
  /** Значение без контрола. С контролом не используйте: значение ведёт контрол. */
  readonly value = input<string | null | undefined>(undefined);

  private readonly el = this.host as HTMLTextAreaElement;
  private readonly length = signal(0);

  readonly counter = computed<FieldCounter | null>(() => {
    const max = this.maxlength();
    return this.showCounter() && max !== null ? { length: this.length(), max } : null;
  });

  constructor() {
    super();
    // [value] без контрола: пишем в элемент сами, чтобы пересчитать счётчик.
    effect(() => {
      const value = this.value();
      if (value !== undefined) {
        untracked(() => {
          this.el.value = value ?? '';
          this.syncLength();
        });
      }
    });
    // Контрол записывает значение в элемент раньше, чем шлёт событие, поэтому el.value свежий.
    effect(() => {
      this.state.version();
      untracked(() => this.syncLength());
    });
  }

  protected syncLength(): void {
    this.length.set(this.el.value.length);
  }
}
