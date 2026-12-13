import { InjectionToken, Signal } from '@angular/core';
import { NgControl, ValidationErrors } from '@angular/forms';

/** Счётчик символов под полем: сколько введено и сколько можно. */
export interface FieldCounter {
  readonly length: number;
  readonly max: number;
}

/**
 * Контракт поля внутри `fb-form-field` (по образцу `MatFormFieldControl`).
 * Поле предоставляет его токеном `FB_FIELD_CONTROL`, обёртка находит поле через
 * `contentChild(FB_FIELD_CONTROL, { descendants: true })`.
 *
 * Поле само ставит на свой элемент ввода `id`, `aria-describedby` (свои `id` + от обёртки),
 * `aria-invalid` и `aria-required`. Обёртка в DOM поля не пишет: она только читает сигналы
 * и вызывает методы ниже.
 *
 * Готовые поля на родных элементах: `input[fbInput]`, `textarea[fbTextarea]`.
 *
 * Поле на Taiga (число, дата, поиск, пароль, список) — компонент `fb-…` со своим
 * `tui-textfield`, наследник `TaigaFieldControl`: автор пишет только шаблон (пример — в JSDoc
 * `TaigaFieldControl`). Правила для таких полей:
 * - на `tui-textfield` — класс `FIELD_TEXTFIELD_CLASS`: обёртка гасит вид Taiga на любой глубине;
 * - внутренний `input` привязан к `[formControl]="innerControl"` — тот же контрол, что на хосте;
 * - `invalid` отдаётся в `tui-textfield` (`[invalid]="invalid()"`), а не вторым `setAttribute`.
 *
 * **Правило `aria-invalid`** (тесты полей должны его учитывать):
 * - родные поля: атрибута нет или `"true"`;
 * - поля на Taiga: `"true"` или `"false"` — его пишет `TuiNativeValidator` по `touched && invalid`.
 */
export interface FieldControl {
  /** `id` элемента ввода: на него указывает `<label for>`. */
  readonly id: Signal<string>;
  /** Поле выключено (атрибут `disabled` или `control.disabled`). */
  readonly disabled: Signal<boolean>;
  /** Только чтение. */
  readonly readonly: Signal<boolean>;
  /** Обязательное: с учётом `setRequiredOverride`. Обёртка рисует звёздочку. */
  readonly required: Signal<boolean>;
  /** Фокус внутри поля. */
  readonly focused: Signal<boolean>;
  /** Поле с ошибкой: от этого же сигнала — `aria-invalid` и красная рамка. */
  readonly invalid: Signal<boolean>;
  /** Ошибки, которые пора показать (контрол тронут), иначе `null`. Из них — текст под полем. */
  readonly errors: Signal<ValidationErrors | null>;
  /** Контрол Angular Forms, если есть. */
  readonly ngControl: NgControl | null;
  /** Счётчик символов, если поле его показывает. */
  readonly counter?: Signal<FieldCounter | null>;
  /** `id` подсказки и ошибки обёртки — поле добавляет их к своему `aria-describedby`. */
  setDescribedByIds(ids: readonly string[]): void;
  /** Ошибка строкой из обёртки (вход `error`), для поля без контрола. */
  setExternalError(invalid: boolean): void;
  /** Вход `required` обёртки: `undefined` — решает поле, `true`/`false` — перекрывает. */
  setRequiredOverride(required: boolean | undefined): void;
  /** Клик по рамке мимо элемента ввода: обычно перевести фокус на поле. */
  onContainerClick?(event: MouseEvent): void;
}

/** Токен поля для `fb-form-field`. */
export const FB_FIELD_CONTROL = new InjectionToken<FieldControl>('FB_FIELD_CONTROL');

/** Класс на `tui-textfield` внутри поля: обёртка гасит вид Taiga. */
export const FIELD_TEXTFIELD_CLASS = 'fb-field-textfield';
