import { Directive } from '@angular/core';
import { FB_FIELD_CONTROL } from '../form-field/field-control';
import { NativeFieldControl } from '../form-field/native-field-control';

/**
 * Текстовое поле на родном `<input>`. Ставится внутрь `fb-form-field`, вид даёт обёртка:
 *
 * ```html
 * <fb-form-field label="Название" hint="Как на этикетке">
 *   <input fbInput formControlName="name" autocomplete="off" />
 * </fb-form-field>
 * ```
 *
 * Работает с Reactive Forms и `[(ngModel)]` через родной `DefaultValueAccessor`.
 * Сам ставит `id`, `disabled`, `readonly`, `required`, `aria-required`, `aria-describedby`
 * и `aria-invalid` (нет атрибута или `"true"`). Поэтому на странице пишите входы —
 * `[disabled]`, `[readonly]`, `[required]`, `aria-describedby="…"` / `[aria-describedby]`, —
 * а не `[attr.disabled]`, `[attr.required]`, `[attr.aria-describedby]`: такую привязку
 * перетрёт поле. Свои `id` из `aria-describedby` сохраняются рядом с подсказкой и ошибкой.
 *
 * `type`, `name`, `placeholder`, `inputmode`, `maxlength`, `autocomplete` — родные атрибуты
 * (FIELD-16, 17, 27, 28). Без видимой подписи нужен `aria-label` (FIELD-31).
 */
@Directive({
  selector: 'input[fbInput]',
  providers: [{ provide: FB_FIELD_CONTROL, useExisting: Input }],
})
export class Input extends NativeFieldControl {}
