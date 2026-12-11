import { ValidationErrors } from '@angular/forms';

/**
 * Тексты ошибок по ключам проверок (`required`, `maxlength`, свой ключ проверки).
 * Значение — строка или функция, которая получает значение ошибки из `control.errors`
 * и возвращает текст: `{ maxlength: (e) => 'Слишком длинно' }`.
 */
export type FormFieldErrorMessages = Readonly<
  Record<string, string | ((error: unknown) => string)>
>;

/** Число из значения ошибки (`{ requiredLength: 30 }` → 30) или `null`, если его нет. */
function errorNumber(error: unknown, key: string): number | null {
  if (typeof error !== 'object' || error === null) {
    return null;
  }
  const value = (error as Record<string, unknown>)[key];
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

/** Текст с числом, а без числа — запасной текст (без «Не больше  символов»). */
function withNumber(
  key: string,
  text: (n: number) => string,
  fallback: string,
): (error: unknown) => string {
  return (error) => {
    const n = errorNumber(error, key);
    return n === null ? fallback : text(n);
  };
}

/**
 * Общие тексты для встроенных проверок Angular. Без слов о предмете формы:
 * точный текст («Укажите название») задаёт форма через `errorMessages`.
 */
export const DEFAULT_ERROR_MESSAGES: FormFieldErrorMessages = {
  required: 'Заполните поле',
  minlength: withNumber('requiredLength', (n) => `Не меньше ${n} символов`, 'Слишком коротко'),
  maxlength: withNumber('requiredLength', (n) => `Не больше ${n} символов`, 'Слишком длинно'),
  min: withNumber('min', (n) => `Не меньше ${n}`, 'Слишком маленькое значение'),
  max: withNumber('max', (n) => `Не больше ${n}`, 'Слишком большое значение'),
  email: 'Проверьте адрес почты',
  pattern: 'Проверьте формат',
};

/** Текст, если для ключа ошибки нет ни своего, ни общего текста. */
export const FALLBACK_ERROR_MESSAGE = 'Проверьте значение';

/**
 * Текст первой ошибки из `control.errors`. Порядок поиска:
 * 1. текст формы из `messages`;
 * 2. значение ошибки, если это непустая строка — так показывается ошибка сервера
 *    `control.setErrors({ server: 'Текст' })` и своя проверка `{ code: 'Текст' }`;
 * 3. общий текст из `DEFAULT_ERROR_MESSAGES`;
 * 4. `FALLBACK_ERROR_MESSAGE`.
 */
export function resolveErrorMessage(
  errors: ValidationErrors | null | undefined,
  messages: FormFieldErrorMessages = {},
): string | null {
  if (!errors) {
    return null;
  }
  const key = Object.keys(errors)[0];
  if (key === undefined) {
    return null;
  }
  const value: unknown = errors[key];
  const message =
    messages[key] ??
    (typeof value === 'string' && value.trim() ? value : undefined) ??
    DEFAULT_ERROR_MESSAGES[key];
  if (message === undefined) {
    return FALLBACK_ERROR_MESSAGE;
  }
  return typeof message === 'function' ? message(value) : message;
}
