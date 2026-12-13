import {
  ChangeDetectionStrategy,
  Component,
  DoCheck,
  booleanAttribute,
  computed,
  inject,
  input,
} from '@angular/core';
import { NgControl } from '@angular/forms';
import { createControlState } from '../form-field/control-state';

/**
 * Переключатель «вкл/выкл». **Новый элемент: на старом сайте переключателей нет**, вид придуман
 * в стиле сайта — дорожка-пилюля 40×24 px, выключен — `--tint-strong` с рамкой `--field-line`,
 * включён — `--ink`, белый круглый ползунок. При письме справа налево ползунок едет в другую сторону.
 *
 * Ставится атрибутом на родной `<input type="checkbox">`, подпись — `<label>` вокруг или рядом:
 *
 * ```html
 * <label><input type="checkbox" fbSwitch [formControl]="enabled" /> Уведомления</label>
 * ```
 *
 * `role="switch"`; состояние «включён» диктор берёт из родного `checked`, `aria-checked` не нужен.
 * Значение — через родной `CheckboxControlValueAccessor` Angular (Reactive Forms, `[(ngModel)]`)
 * или родные `checked`, `disabled`, `(change)`. `null` у элемента формы — выключен.
 *
 * Переключатель — для настройки, которая применяется сразу. Если изменение вступает в силу только
 * после «Сохранить», нужен флажок (`input[fbCheckbox]`).
 *
 * В `fb-form-field` переключатель обычно не кладут: подпись стоит рядом в `<label>`. Контракт поля
 * (`FB_FIELD_CONTROL`) он не реализует; `aria-invalid` ставит сам (через общий `createControlState`).
 *
 * На сенсорном экране (`pointer: coarse`) область нажатия — не меньше `--tap` (44 px): она выходит
 * за дорожку на 10 px сверху и снизу и на 2 px по бокам. В плотных списках оставляйте между
 * переключателями не меньше 20 px по вертикали, иначе области перекроются.
 */
@Component({
  // Компонент-атрибут на родном флажке: так остаются name, form, checked, disabled и доступность.
  // eslint-disable-next-line @angular-eslint/component-selector
  selector: 'input[type="checkbox"][fbSwitch]',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    class: 'fb-switch',
    role: 'switch',
    '[attr.aria-invalid]': 'showInvalid() ? "true" : null',
  },
  template: '',
  styleUrl: './switch.scss',
})
export class Switch implements DoCheck {
  /**
   * Ошибка: красная рамка дорожки и `aria-invalid="true"`. С элементом формы ставится и сама —
   * когда поле тронуто и не прошло проверку. Без ошибки атрибута `aria-invalid` нет.
   */
  readonly invalid = input(false, { transform: booleanAttribute });

  // Не `control`: Storybook кладёт одноимённые свойства истории в экземпляр компонента.
  private readonly formState = createControlState(
    inject(NgControl, { self: true, optional: true }),
  );

  protected readonly showInvalid = computed(() => this.invalid() || !!this.formState.errors());

  ngDoCheck(): void {
    // Контрол formControlName появляется позже конструктора, [formControl] может смениться.
    this.formState.check();
  }
}
