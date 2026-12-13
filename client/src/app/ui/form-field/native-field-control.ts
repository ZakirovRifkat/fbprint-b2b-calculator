import { Directive } from '@angular/core';
import { FieldControlBase } from './field-control-base';

/**
 * Общая часть полей на родных элементах (`input[fbInput]`, `textarea[fbTextarea]`).
 * Все атрибуты элемента ставит привязками хоста. Вид даёт `fb-form-field` по классу
 * `fb-field-native`.
 *
 * `aria-invalid`: атрибута нет или `"true"`.
 * Родной `required` — только от входа `required` поля. Обязательность от проверок контрола
 * и от входа `required` обёртки передаётся через `aria-required`.
 */
@Directive({
  host: {
    class: 'fb-field-native',
    '[id]': 'id()',
    // Атрибуты, а не свойства: у базового класса нет селектора, компилятор не знает тег.
    // Значения совпадают с состоянием контрола, поэтому не спорят с ControlValueAccessor.
    '[attr.disabled]': 'disabled() ? "" : null',
    '[attr.readonly]': 'readonly() ? "" : null',
    '[attr.required]': 'requiredInput() ? "" : null',
    '[attr.aria-required]': 'ariaRequired()',
    '[attr.aria-invalid]': 'invalid() ? "true" : null',
    '[attr.aria-describedby]': 'describedBy()',
    '(focus)': 'setFocused(true)',
    '(blur)': 'setFocused(false)',
  },
})
export abstract class NativeFieldControl extends FieldControlBase {
  protected focusTarget(): HTMLElement {
    return this.host;
  }
}
