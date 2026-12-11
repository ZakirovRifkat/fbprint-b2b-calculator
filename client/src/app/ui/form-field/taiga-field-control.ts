import { Directive, effect, untracked } from '@angular/core';
import { ControlValueAccessor, FormControl } from '@angular/forms';
import { FieldControlBase } from './field-control-base';

/**
 * База поля на Taiga (число, дата, поиск, пароль, список). Автор поля пишет только
 * `@Component` с шаблоном и, при нужде, свои входы:
 *
 * ```ts
 * @Component({
 *   selector: 'fb-number-field',
 *   imports: [TuiTextfield, TuiInput, ReactiveFormsModule],
 *   providers: [{ provide: FB_FIELD_CONTROL, useExisting: NumberField }],
 *   template: `
 *     <tui-textfield class="fb-field-textfield" [invalid]="invalid()">
 *       <input tuiInput [formControl]="innerControl" [id]="id()" [readonly]="readonly()"
 *         [attr.aria-describedby]="describedBy()" [attr.aria-required]="ariaRequired()" />
 *     </tui-textfield>`,
 * })
 * export class NumberField extends TaigaFieldControl {}
 * ```
 *
 * Что делает база:
 * - пустой `ControlValueAccessor` на хосте (`ngControl.valueAccessor = this`): значение ведёт
 *   внутренний `[formControl]="innerControl"` — тот же контрол, что на хосте. Так
 *   `TuiNativeValidator` у `tuiInput` пишет `aria-invalid` по тому же правилу `touched && invalid`;
 * - без контрола на хосте `innerControl` — свой запасной контрол: вход `disabled` выключает его,
 *   строка `error` обёртки переводит его в ошибку (`{ external: true }`) и в `touched`, чтобы
 *   Taiga поставила `aria-invalid="true"`;
 * - фокус по `focusin` / `focusout` всего хоста, клик по рамке — фокус на внутренний `input`;
 * - класс хоста `fb-field-taiga`: обёртка растягивает поле на всю рамку.
 *
 * `aria-invalid` у полей на Taiga — `"true"` или `"false"` (так пишет Taiga), а не
 * «нет атрибута». Taiga ещё зовёт `setCustomValidity('Invalid')`: формы страниц должны быть
 * с `novalidate` — Angular ставит его сам, если импортирован `ReactiveFormsModule` или `FormsModule`.
 */
@Directive({
  host: {
    class: 'fb-field-taiga',
    // id и aria-describedby со страницы получает внутренний input. На хосте их снимаем,
    // иначе статический id="x" остался бы и на хосте: два элемента с одним id, и <label for>
    // подписал бы хост вместо поля.
    '[attr.id]': 'null',
    '[attr.aria-describedby]': 'null',
    '(focusin)': 'setFocused(true)',
    '(focusout)': 'onFocusOut($event)',
  },
})
export abstract class TaigaFieldControl extends FieldControlBase implements ControlValueAccessor {
  /** Контрол, когда на хосте нет своего. Ошибка из строки `error` обёртки — через его проверку. */
  private readonly fallback = new FormControl<unknown>(null, {
    validators: () => (this.externalError() ? { external: true } : null),
  });

  constructor() {
    super();
    if (this.ngControl) {
      this.ngControl.valueAccessor = this;
    }
    // Без контрола вход disabled выключает запасной контрол, а с ним и поле Taiga.
    effect(() => {
      const disabled = this.disabledInput();
      if (!this.ngControl) {
        untracked(() => (disabled ? this.fallback.disable() : this.fallback.enable()));
      }
    });
  }

  /** Контрол для внутреннего `[formControl]`: контрол хоста или запасной. */
  protected get innerControl(): FormControl {
    return (this.ngControl?.control as FormControl | null | undefined) ?? this.fallback;
  }

  override setExternalError(invalid: boolean): void {
    super.setExternalError(invalid);
    if (!this.ngControl) {
      this.fallback.updateValueAndValidity();
      if (invalid) {
        this.fallback.markAsTouched();
      }
    }
  }

  protected focusTarget(): HTMLElement | null {
    return this.host.querySelector<HTMLElement>('input:not([aria-hidden="true"]), textarea');
  }

  protected onFocusOut(event: FocusEvent): void {
    // Переход фокуса внутри поля (например, на кнопку очистки) — не уход из поля.
    if (!(event.relatedTarget instanceof Node && this.host.contains(event.relatedTarget))) {
      this.setFocused(false);
    }
  }

  // Значение ведёт внутренний [formControl] тем же контролом — хосту писать нечего.
  writeValue(): void {
    /* пусто */
  }
  registerOnChange(): void {
    /* пусто */
  }
  registerOnTouched(): void {
    /* пусто */
  }
}
