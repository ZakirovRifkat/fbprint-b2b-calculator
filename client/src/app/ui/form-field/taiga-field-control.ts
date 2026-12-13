import { Directive, effect, untracked } from '@angular/core';
import { ControlValueAccessor, FormControl } from '@angular/forms';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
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
 *       <input tuiInput [formControl]="innerControl"
 *         [id]="id()" [readonly]="readonly()"
 *         [attr.aria-describedby]="describedBy()" [attr.aria-required]="ariaRequired()" />
 *     </tui-textfield>`,
 * })
 * export class NumberField extends TaigaFieldControl {}
 * ```
 *
 * Что делает база:
 * - отдельный внутренний контрол служит интерфейсом Taiga; внешний контрол отвечает
 *   за значение, режим обновления и валидацию формы;
 * - изменения Taiga идут во внешний CVA, а программная запись в поле не посылает событие обратно;
 * - ошибки внешней формы и обёртки передаются Taiga для индикации и aria-invalid;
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
  protected readonly innerControl = new FormControl<unknown>(null, {
    validators: () => (this.invalid() ? { external: true } : null),
  });
  private onChange: (value: unknown) => void = () => undefined;
  private onTouched: () => void = () => undefined;

  constructor() {
    super();
    if (this.ngControl) {
      this.ngControl.valueAccessor = this;
    }
    this.innerControl.valueChanges
      .pipe(takeUntilDestroyed())
      .subscribe((value) => this.onChange(value));

    effect(() => {
      const disabled = this.disabled();
      const invalid = this.invalid();
      untracked(() => {
        this.setDisabledState(disabled);
        if (invalid) {
          this.innerControl.markAsTouched();
        }
        // Taiga слушает события контрола. После программного сброса значение
        // могло уже очистить ошибку без события, поэтому публикуем и валидный статус.
        this.innerControl.setErrors(invalid ? { external: true } : null);
      });
    });
  }

  protected focusTarget(): HTMLElement | null {
    return this.host.querySelector<HTMLElement>('input:not([aria-hidden="true"]), textarea');
  }

  protected onFocusOut(event: FocusEvent): void {
    const leftField =
      !(event.relatedTarget instanceof Node) || !this.host.contains(event.relatedTarget);
    if (leftField) {
      this.setFocused(false);
    }
    // Angular Forms фиксирует уход из самого ввода и при переходе на кнопку степпера.
    if (leftField || event.target === this.focusTarget()) {
      this.onTouched();
    }
  }

  writeValue(value: unknown): void {
    this.innerControl.setValue(value, { emitEvent: false });
  }

  registerOnChange(callback: (value: unknown) => void): void {
    this.onChange = callback;
  }

  registerOnTouched(callback: () => void): void {
    this.onTouched = callback;
  }

  setDisabledState(disabled: boolean): void {
    if (disabled !== this.innerControl.disabled) {
      if (disabled) {
        this.innerControl.disable({ emitEvent: false });
      } else {
        this.innerControl.enable({ emitEvent: false });
      }
    }
  }
}
