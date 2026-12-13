import { DestroyRef, Signal, afterNextRender, computed, inject, signal } from '@angular/core';
import { AbstractControl, NgControl, ValidationErrors, Validators } from '@angular/forms';
import { Subscription } from 'rxjs';

/** Состояние контрола Angular Forms в виде сигналов. */
export interface ControlState {
  /** `control.disabled`; `null`, если контрола нет. */
  readonly disabled: Signal<boolean | null>;
  /** Ошибки тронутого (`touched`) контрола, иначе `null`. Правило совпадает с Taiga. */
  readonly errors: Signal<ValidationErrors | null>;
  /** У контрола есть `Validators.required` или `Validators.requiredTrue`. */
  readonly required: Signal<boolean>;
  /** Растёт при каждом событии контрола (значение, статус, touched, сброс). */
  readonly version: Signal<number>;
  /** Сверить, тот ли контрол, и переподписаться. Вызывать из `ngDoCheck`. */
  check(): void;
}

/**
 * Сигналы состояния контрола для поля. Вызывается в конструкторе поля.
 *
 * Состояние формы — не сигналы, поэтому поле подписано на `control.events`
 * (touched, статус, значение, сброс) и пересчитывает сигналы по каждому событию.
 * Контрол `formControlName` появляется только в его `ngOnChanges`, а `[formControl]`
 * может смениться — поэтому `check()` из `ngDoCheck` и один раз после первой отрисовки.
 *
 * Ограничение: `addValidators()` / `setValidators()` событий не шлют. После смены
 * проверок вызовите `updateValueAndValidity()` — тогда обновится и звёздочка.
 */
export function createControlState(ngControl: NgControl | null): ControlState {
  const tick = signal(0);
  let current: AbstractControl | null = null;
  let sub: Subscription | null = null;

  const check = (): void => {
    const control = ngControl?.control ?? null;
    if (control === current) {
      return;
    }
    sub?.unsubscribe();
    current = control;
    sub = control?.events.subscribe(() => tick.update((n) => n + 1)) ?? null;
    tick.update((n) => n + 1);
  };

  // Читаем живой контрол при каждом пересчёте: computed впервые вычисляется в привязках
  // хоста, когда контрол уже создан.
  const live = (): AbstractControl | null => {
    tick();
    return ngControl?.control ?? null;
  };

  inject(DestroyRef).onDestroy(() => sub?.unsubscribe());
  afterNextRender(check);

  return {
    disabled: computed(() => live()?.disabled ?? null),
    errors: computed(() => {
      const control = live();
      return control?.touched && control.invalid ? control.errors : null;
    }),
    required: computed(() => {
      const control = live();
      return (
        !!control &&
        (control.hasValidator(Validators.required) || control.hasValidator(Validators.requiredTrue))
      );
    }),
    version: tick.asReadonly(),
    check,
  };
}
