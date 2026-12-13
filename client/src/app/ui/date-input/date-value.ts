import { AbstractControl, ValidationErrors, ValidatorFn } from '@angular/forms';
import { TuiDay, TuiValueTransformer } from '@taiga-ui/cdk';

/**
 * Дата для входов `min` / `max` поля даты: строка ISO `'YYYY-MM-DD'`, `Date` (берётся
 * местная дата, время отбрасывается) или `null` — без границы.
 */
export type DateLike = string | Date | null | undefined;

const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

/** Строка ISO `'YYYY-MM-DD'` → `TuiDay`. Не дата или несуществующий день — `null`. */
export function parseIsoDay(value: string | null | undefined): TuiDay | null {
  const match = value ? ISO_DATE.exec(value) : null;
  if (!match) {
    return null;
  }
  const [year, month, day] = [Number(match[1]), Number(match[2]) - 1, Number(match[3])];
  return TuiDay.isValidDay(year, month, day) ? new TuiDay(year, month, day) : null;
}

/** `DateLike` → `TuiDay` или `null`. */
export function toDay(value: DateLike): TuiDay | null {
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? null : TuiDay.fromLocalNativeDate(value);
  }
  return parseIsoDay(value);
}

/** Сегодня строкой ISO `'YYYY-MM-DD'` — для `min` «не раньше сегодня». */
export function todayIso(): string {
  return TuiDay.currentLocal().toJSON();
}

/**
 * Значение контрола — строка ISO `'YYYY-MM-DD'` или `null`, а Taiga внутри работает с `TuiDay`.
 * Неполный ввод с клавиатуры Taiga отдаёт как `null`.
 */
export class IsoDateTransformer extends TuiValueTransformer<TuiDay | null, string | null> {
  fromControlValue(value: string | null): TuiDay | null {
    return parseIsoDay(value);
  }

  toControlValue(day: TuiDay | null): string | null {
    return day ? day.toJSON() : null;
  }
}

/** Дата `ДД.ММ.ГГГГ` для текста ошибки. */
function formatDay(day: TuiDay): string {
  return day.toString('dd/mm/yyyy', '.');
}

/**
 * Проверка контрола: значение — дата не раньше `min` и не позже `max`. Поле само не даёт ввести
 * дату вне границ с клавиатуры и в календаре, но значение, записанное страницей,
 * и родной выбор даты на некоторых телефонах границы не соблюдают.
 *
 * Ошибки — `{ minDate: 'Не раньше 11.12.2026' }` и `{ maxDate: 'Не позже 31.12.2026' }`:
 * строковое значение `fb-form-field` показывает как есть, своё — через `errorMessages`.
 * Границы — функции, если они меняются (например, «сегодня»): `isoDateRange(todayIso)`.
 */
export function isoDateRange(
  min?: DateLike | (() => DateLike),
  max?: DateLike | (() => DateLike),
): ValidatorFn {
  const read = (bound: DateLike | (() => DateLike)) =>
    toDay(typeof bound === 'function' ? bound() : bound);
  return (control: AbstractControl<string | null>): ValidationErrors | null => {
    if (control.value === null || control.value === undefined || control.value === '') {
      return null;
    }
    const value = parseIsoDay(control.value);
    if (!value) {
      return { invalidDate: 'Введите дату в формате ДД.ММ.ГГГГ' };
    }
    const from = read(min);
    const to = read(max);
    if (from && value.dayBefore(from)) {
      return { minDate: `Не раньше ${formatDay(from)}` };
    }
    if (to && value.dayAfter(to)) {
      return { maxDate: `Не позже ${formatDay(to)}` };
    }
    return null;
  };
}
