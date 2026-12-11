import {
  ChangeDetectionStrategy,
  Component,
  DoCheck,
  booleanAttribute,
  computed,
  inject,
  input,
  model,
} from '@angular/core';
import { NgControl } from '@angular/forms';
import { createControlState } from '../form-field/control-state';

/** Размер квадрата: `md` — 18 px (обычный), `lg` — 20 px (крупный, отдельной строкой в окне). */
export type CheckboxSize = 'md' | 'lg';

/**
 * Адреса иконок набора Taiga UI (`@taiga-ui/icons`, раздаются по `assets/taiga-ui/icons`).
 * Ставятся привязкой к CSS-переменной (`style.setProperty`, работает и при строгом CSP), а не
 * в `checkbox.scss`: сборка не ищет файл рядом со стилями, а относительный адрес считается
 * от `<base href>` страницы.
 */
const CHECK_ICON = 'url(assets/taiga-ui/icons/check.svg)';
const MINUS_ICON = 'url(assets/taiga-ui/icons/minus.svg)';

/**
 * Флажок. Ставится атрибутом на родной `<input type="checkbox">`, подпись — обычный `<label>`
 * вокруг или рядом:
 *
 * ```html
 * <label><input type="checkbox" fbCheckbox [formControl]="agree" /> Согласен</label>
 * ```
 *
 * Своей логики значения нет: Reactive Forms и `[(ngModel)]` работают через родной
 * `CheckboxControlValueAccessor` Angular, без формы — родные `checked`, `disabled` и `(change)`.
 * `null` и `undefined` у элемента формы — флажок снят (`reset()` снимает его).
 *
 * Вид: квадрат 18 px (`lg` — 20 px), рамка `--field-line`, выбранный — фон `--ink` и белая галочка.
 * Галочка и минус — иконки Taiga маской в CSS (`::before`), а не `fb-icon`: у `<input>` нет
 * содержимого, вложить компонент в него нельзя.
 *
 * На сенсорном экране (`pointer: coarse`) область нажатия — не меньше `--tap` (44 px) даже без
 * подписи рядом. Она выходит за квадрат на 12–13 px с каждой стороны: в плотных строках и таблицах
 * оставляйте между флажками не меньше 26 px, иначе области перекроются и нажатие попадёт в соседа.
 *
 * В `fb-form-field` флажок обычно не кладут: подпись стоит рядом в `<label>`. Контракт поля
 * (`FB_FIELD_CONTROL`) флажок не реализует; `aria-invalid` он ставит сам (вход `invalid` и
 * состояние элемента формы — через общий `createControlState`).
 */
@Component({
  // Компонент-атрибут на родном флажке: так остаются name, form, checked, disabled и доступность.
  // eslint-disable-next-line @angular-eslint/component-selector
  selector: 'input[type="checkbox"][fbCheckbox]',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    class: 'fb-checkbox',
    '[style.--fb-checkbox-check]': 'checkIcon',
    '[style.--fb-checkbox-minus]': 'minusIcon',
    '[class.fb-checkbox--lg]': 'size() === "lg"',
    '[indeterminate]': 'mixed()',
    '[attr.aria-invalid]': 'showInvalid() ? "true" : null',
    '(change)': 'onChange()',
  },
  template: '',
  styleUrl: './checkbox.scss',
})
export class Checkbox implements DoCheck {
  /** Размер квадрата. */
  readonly size = input<CheckboxSize>('md');
  /**
   * Неопределённое состояние: «выбрано не всё» (знак «минус», для диктора — `mixed`).
   * Ставится только этим входом, значение формы на него не влияет. Пустой атрибут — `true`.
   *
   * Щелчок или пробел браузер снимает это состояние сам и меняет `checked`. Флажок тут же
   * пишет `false` во вход и отдаёт его в `indeterminateChange`. Поэтому привязывайте вход
   * в обе стороны — `[(indeterminate)]="mixed"`: тогда повторное `mixed = true` снова покажет
   * минус. При односторонней привязке `[indeterminate]="x"` повторная установка того же
   * значения `true` не дойдёт до флажка — Angular не передаёт неизменившееся значение.
   */
  readonly indeterminate = model<boolean | ''>(false);
  /**
   * Ошибка: красная рамка и `aria-invalid="true"`. С элементом формы ошибка ставится и сама —
   * когда поле тронуто и не прошло проверку (например, `Validators.requiredTrue`).
   * Без ошибки атрибута `aria-invalid` нет.
   */
  readonly invalid = input(false, { transform: booleanAttribute });

  protected readonly checkIcon = CHECK_ICON;
  protected readonly minusIcon = MINUS_ICON;

  // Не `control`: Storybook кладёт одноимённые свойства истории в экземпляр компонента.
  private readonly formState = createControlState(
    inject(NgControl, { self: true, optional: true }),
  );

  // model() не принимает transform: пустой атрибут `indeterminate` (`''`) считаем за true.
  protected readonly mixed = computed(() => {
    const value = this.indeterminate();
    return value === true || value === '';
  });

  protected readonly showInvalid = computed(() => this.invalid() || !!this.formState.errors());

  ngDoCheck(): void {
    // Контрол formControlName появляется позже конструктора, [formControl] может смениться.
    this.formState.check();
  }

  protected onChange(): void {
    // Браузер уже снял неопределённое состояние — приводим вход в соответствие с DOM.
    if (this.mixed()) {
      this.indeterminate.set(false);
    }
  }
}
