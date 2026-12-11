import {
  Directive,
  DoCheck,
  ElementRef,
  booleanAttribute,
  computed,
  effect,
  inject,
  input,
  signal,
  untracked,
} from '@angular/core';
import { NgControl } from '@angular/forms';
import { createControlState } from './control-state';
import { FieldControl } from './field-control';

let nextId = 0;

/**
 * Общая часть всех полей `fb-form-field`: и родных (`NativeFieldControl`), и на Taiga
 * (`TaigaFieldControl`). Реализует `FieldControl` целиком, кроме того, куда ставить фокус.
 *
 * Входы `id`, `disabled`, `readonly`, `required`, `aria-describedby` — пишите их на странице
 * входами, а не `[attr.…]`: атрибуты элемента ставит само поле, второй писатель их перетрёт.
 */
@Directive()
export abstract class FieldControlBase implements FieldControl, DoCheck {
  // Псевдонимы: имена id/disabled/readonly/required заняты сигналами контракта FieldControl.
  /** `id` элемента ввода. Не задан — свой, вида `fb-field-N`. */
  // eslint-disable-next-line @angular-eslint/no-input-rename
  readonly idInput = input<string | null | undefined>(undefined, { alias: 'id' });
  /** Выключено. С контролом не используется: решает `control.disabled`. */
  // eslint-disable-next-line @angular-eslint/no-input-rename
  readonly disabledInput = input(false, { alias: 'disabled', transform: booleanAttribute });
  /** Только чтение. */
  // eslint-disable-next-line @angular-eslint/no-input-rename
  readonly readonlyInput = input(false, { alias: 'readonly', transform: booleanAttribute });
  /**
   * Обязательное: ставит родной `required` (у родных полей) и `aria-required`.
   * Ещё обязательным поле делает `Validators.required` / `requiredTrue` у контрола.
   */
  // eslint-disable-next-line @angular-eslint/no-input-rename
  readonly requiredInput = input(false, { alias: 'required', transform: booleanAttribute });
  /** Свои `id` описаний поля; к ним добавятся подсказка и ошибка обёртки. */
  readonly ownDescribedBy = input<string | null | undefined>(undefined, {
    // Псевдоним: атрибут aria-describedby — не имя свойства в JS.
    // eslint-disable-next-line @angular-eslint/no-input-rename
    alias: 'aria-describedby',
  });

  /** Контрол Angular Forms на хосте поля. */
  readonly ngControl = inject(NgControl, { self: true, optional: true });
  protected readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  protected readonly state = createControlState(this.ngControl);

  private readonly autoId = `fb-field-${nextId++}`;
  private readonly wrapperIds = signal<readonly string[]>([]);
  protected readonly externalError = signal(false);
  private readonly requiredOverride = signal<boolean | undefined>(undefined);
  private readonly hasFocus = signal(false);

  readonly id = computed(() => this.idInput() || this.autoId);
  readonly disabled = computed(() => this.state.disabled() ?? this.disabledInput());
  readonly readonly = computed(() => this.readonlyInput());
  /** С учётом входа `required` обёртки: от него — звёздочка и `aria-required`. */
  readonly required = computed(
    () => this.requiredOverride() ?? (this.requiredInput() || this.state.required()),
  );
  readonly focused = this.hasFocus.asReadonly();
  readonly errors = this.state.errors;
  readonly invalid = computed(() => this.externalError() || this.errors() !== null);

  /** Значение для `[attr.aria-required]`. */
  readonly ariaRequired = computed(() => (this.required() ? 'true' : null));
  /** Значение для `[attr.aria-describedby]`: свои `id` + подсказка и ошибка обёртки. */
  readonly describedBy = computed(() => {
    const own = (this.ownDescribedBy() ?? '').split(/\s+/).filter(Boolean);
    const ids = [...own, ...this.wrapperIds().filter((id) => !own.includes(id))];
    return ids.length ? ids.join(' ') : null;
  });

  constructor() {
    // Выключенное в фокусе поле теряет фокус без события blur — сбрасываем сами.
    effect(() => {
      if (this.disabled()) {
        untracked(() => this.hasFocus.set(false));
      }
    });
  }

  /** Куда ставить фокус по клику по рамке. */
  protected abstract focusTarget(): HTMLElement | null;

  protected setFocused(focused: boolean): void {
    this.hasFocus.set(focused && !this.disabled());
  }

  ngDoCheck(): void {
    this.state.check();
  }

  setDescribedByIds(ids: readonly string[]): void {
    this.wrapperIds.set(ids);
  }

  setExternalError(invalid: boolean): void {
    this.externalError.set(invalid);
  }

  setRequiredOverride(required: boolean | undefined): void {
    this.requiredOverride.set(required);
  }

  onContainerClick(event: MouseEvent): void {
    const target = this.focusTarget();
    if (target && event.target !== target && !this.disabled()) {
      target.focus();
    }
  }
}
