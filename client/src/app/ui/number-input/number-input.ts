import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  numberAttribute,
  viewChild,
} from '@angular/core';
import { ReactiveFormsModule } from '@angular/forms';
import { CHAR_NO_BREAK_SPACE } from '@taiga-ui/cdk/constants';
import { TUI_NUMBER_FORMAT, TuiNumberFormatSettings, TuiTextfield } from '@taiga-ui/core';
import { TuiInputNumber, TuiInputNumberDirective } from '@taiga-ui/kit';
import { FB_FIELD_CONTROL } from '../form-field/field-control';
import { TaigaFieldControl } from '../form-field/taiga-field-control';
import { Icon } from '../icon/icon';

/** Число из входа: пустое значение — `null` (нет границы). */
function optionalNumber(value: unknown): number | null {
  return value === null || value === undefined || value === '' ? null : numberAttribute(value);
}

/** Сколько знаков после точки в записи числа. */
function fractionDigits(value: number): number {
  const text = String(value);
  if (text.includes('e')) {
    // Очень малые и очень большие числа JS пишет через e — берём запас точности.
    return 10;
  }
  const dot = text.indexOf('.');
  return dot < 0 ? 0 : text.length - dot - 1;
}

/**
 * Сумма без хвостов двоичной дроби: `0,1 + 0,2` даёт `0,3`, а не `0,30000000000000004`.
 * Знаков после запятой — столько, сколько у слагаемых.
 */
export function addStep(value: number, delta: number): number {
  const digits = Math.min(Math.max(fractionDigits(value), fractionDigits(delta)), 20);
  return Number((value + delta).toFixed(digits));
}

/** Значение в пределах `[min, max]`; `null` — нет границы. */
export function clampNumber(value: number, min: number | null, max: number | null): number {
  return Math.min(Math.max(value, min ?? -Infinity), max ?? Infinity);
}

/**
 * Число со степпером: кнопки «−» и «+» по бокам поля, шаг, минимум и максимум,
 * разряды через пробел. Ставится внутрь `fb-form-field`, вид рамки даёт обёртка:
 *
 * ```html
 * <fb-form-field label="Количество, шт." size="lg">
 *   <fb-number-input formControlName="count" [step]="1000" [min]="1000" placeholder="от 1 000" />
 * </fb-form-field>
 * ```
 *
 * Значение контрола — число или `null` (пустое поле). Ввод и формат — Taiga `TuiInputNumber`:
 * разряды — неразрывным пробелом, вставка «1 000» даёт 1000. При `decimals = 0` маска
 * отбрасывает дробную часть при вставке: «4000,5» даёт 4000 (FIELD-18, QTY-02).
 * Стрелки ↑/↓ в поле меняют число на шаг.
 *
 * Кнопки «−» и «+» — свои, а не кнопки Taiga: у Taiga они столбиком справа, на сайте — по бокам
 * (`.quantity-control`). Кнопка выключается на границе: «−» на минимуме, «+» на максимуме.
 * Выключенная кнопка поле не бледнит: обёртка смотрит на состояние поля, а не на кнопки.
 *
 * Требования: `requirements/components/quantity-control.md` (QTY-01, 02, 04, 10, 15, 16, 18),
 * `ui-form-field.md` (FIELD-16, 17, 19, 27, 31).
 */
@Component({
  selector: 'fb-number-input',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TuiTextfield, TuiInputNumber, ReactiveFormsModule, Icon],
  providers: [
    { provide: FB_FIELD_CONTROL, useExisting: NumberInput },
    // Формат чисел по-русски и число знаков после запятой из входа decimals.
    // Taiga берёт число знаков дроби только из TUI_NUMBER_FORMAT, поэтому — свой провайдер.
    {
      provide: TUI_NUMBER_FORMAT,
      useFactory: () => {
        const field = inject(NumberInput);
        const parent = inject(TUI_NUMBER_FORMAT, { skipSelf: true });
        return computed<TuiNumberFormatSettings>(() => ({
          ...parent(),
          decimalSeparator: ',',
          thousandSeparator: CHAR_NO_BREAK_SPACE,
          // Taiga 5 читает число знаков дроби из precision (maximumFractionDigits ещё не читает).
          precision: field.decimals(),
          maximumFractionDigits: field.decimals(),
          // «1,5», а не «1,50»: нули в конце дроби не дописываем.
          minimumFractionDigits: 0,
          rounding: 'truncate',
        }));
      },
    },
  ],
  host: {
    class: 'fb-number-input',
    '[class.fb-number-input--off]': 'disabled() || readonly()',
  },
  templateUrl: './number-input.html',
  styleUrl: './number-input.scss',
})
export class NumberInput extends TaigaFieldControl {
  /** Шаг кнопок «−» / «+» и стрелок ↑ / ↓. По умолчанию 1. */
  readonly step = input(1, { transform: numberAttribute });
  /** Вычислить следующий шаг по правилам страницы. По умолчанию прибавляется `step`. */
  readonly stepValue = input<((value: number, direction: 1 | -1) => number) | undefined>();
  /**
   * Наименьшее значение; на нём «−» выключена. `null` — без нижней границы (можно ввести минус).
   * По умолчанию 0: отрицательные числа выключены.
   */
  readonly min = input<number | null, unknown>(0, { transform: optionalNumber });
  /** Наибольшее значение; на нём «+» выключена. `null` — без верхней границы. */
  readonly max = input<number | null, unknown>(null, { transform: optionalNumber });
  /** Сколько знаков после запятой можно ввести. 0 — только целые (по умолчанию). */
  readonly decimals = input(0, { transform: numberAttribute });
  /** Пример значения в пустом поле, например «от 1 000» (FIELD-16). */
  readonly placeholder = input('');
  /** Имя поля для диктора, когда у обёртки нет подписи (FIELD-31). */
  readonly ariaLabel = input<string | null>(null);
  /** Подпись кнопки «−» для диктора (QTY-16): «Уменьшить тираж». */
  readonly decreaseLabel = input('Уменьшить');
  /** Подпись кнопки «+» для диктора (QTY-16): «Увеличить тираж». */
  readonly increaseLabel = input('Увеличить');

  private readonly numberInput = viewChild.required(TuiInputNumberDirective);

  /** Число в поле сейчас (по тексту, ещё до ухода из поля); пустое — `null`. */
  private readonly current = computed(() => {
    // При открытой границе Taiga возвращает целый ввод как bigint, даже если число малое.
    // Контрол поля хранит number, поэтому степпер работает с тем же представлением.
    const value = Number(this.numberInput().parsed());
    return Number.isFinite(value) ? value : null;
  });

  private readonly interactive = computed(() => this.numberInput().interactive());

  /** Перевести фокус в поле ввода, сохраняя прокрутку страницы. */
  focus(): void {
    this.focusTarget()?.focus({ preventScroll: true });
  }

  protected readonly decreaseDisabled = computed(() => {
    const value = this.current();
    const min = this.min();
    return !this.interactive() || (value !== null && min !== null && value <= min);
  });

  protected readonly increaseDisabled = computed(() => {
    const value = this.current();
    const max = this.max();
    return !this.interactive() || (value !== null && max !== null && value >= max);
  });

  /**
   * Шаг вверх или вниз. Пустое поле считается нулём (QTY-09), результат — в пределах
   * `[min, max]`. Текст сразу отформатирован (QTY-10), контрол получает число через Taiga.
   */
  stepBy(direction: 1 | -1): void {
    if (direction === 1 ? this.increaseDisabled() : this.decreaseDisabled()) {
      return;
    }
    const current = this.current() ?? 0;
    const value =
      this.stepValue()?.(current, direction) ?? addStep(current, direction * this.step());
    const next = clampNumber(value, this.min(), this.max());
    this.numberInput().setValue(next);
  }

  protected onArrow(event: Event, direction: 1 | -1): void {
    event.preventDefault();
    this.stepBy(direction);
  }

  /**
   * Нажатие на кнопку не забирает фокус у поля ввода: иначе Taiga на уходе из поля вернула бы
   * в него старое значение контрола поверх нового. В остальных случаях фокус уходит на кнопку
   * и остаётся на ней (QTY-10).
   */
  protected keepFocus(event: PointerEvent, field: HTMLInputElement): void {
    if (field.ownerDocument.activeElement === field) {
      event.preventDefault();
    }
  }

  // Клик по кнопке «−» / «+» — не клик по рамке: фокус не переводим в поле (QTY-10).
  override onContainerClick(event: MouseEvent): void {
    if (event.target instanceof Element && event.target.closest('button')) {
      return;
    }
    super.onContainerClick(event);
  }
}
