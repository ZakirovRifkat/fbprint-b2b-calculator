import {
  ChangeDetectionStrategy,
  Component,
  afterEveryRender,
  afterRenderEffect,
  computed,
  input,
  signal,
  viewChild,
} from '@angular/core';
import { ReactiveFormsModule } from '@angular/forms';
import { TUI_MONTHS, TUI_SHORT_WEEK_DAYS, TUI_SPIN_TEXTS, TuiTextfield } from '@taiga-ui/core';
import { TuiDropdownDirective, TuiDropdownOpen } from '@taiga-ui/core/portals/dropdown';
import { TUI_RUSSIAN_LANGUAGE } from '@taiga-ui/i18n/languages/russian';
import { TUI_LANGUAGE } from '@taiga-ui/i18n/tokens';
import { tuiExtractI18n } from '@taiga-ui/i18n/utils';
import { TUI_DATE_TEXTS, TuiInputDate, tuiInputDateOptionsProvider } from '@taiga-ui/kit';
import { FB_FIELD_CONTROL } from '../form-field/field-control';
import { TaigaFieldControl } from '../form-field/taiga-field-control';
import { DateLike, IsoDateTransformer, toDay } from './date-value';

export type { DateLike } from './date-value';
export { isoDateRange, todayIso } from './date-value';

/**
 * Поле даты: ввод с клавиатуры по маске `ДД.ММ.ГГГГ` и календарь под полем.
 * Ставится внутрь `fb-form-field`:
 *
 * ```html
 * <fb-form-field label="Плановая дата отгрузки" [errorMessages]="{ required: 'Укажите дату' }">
 *   <fb-date-input formControlName="date" [min]="today" />
 * </fb-form-field>
 * ```
 *
 * **Значение** контрола — строка ISO `'YYYY-MM-DD'` или `null` (пусто или дата введена
 * не до конца). Без часового пояса: `'2026-12-11'` — это 11 декабря везде.
 *
 * **Границы** `min` / `max`: дату вне них нельзя выбрать в календаре, маска не даёт её
 * ввести. Проверку значения, записанного страницей, даёт `isoDateRange(min, max)` у контрола.
 *
 * **Телефон.** На телефонах и планшетах (Taiga определяет по браузеру, не по ширине окна)
 * поверх кнопки-календаря лежит родной выбор даты, ввод с клавиатуры остаётся.
 *
 * Тексты Taiga в поле и календаре (заглушка «ДД.ММ.ГГГГ», месяцы, дни недели) — русские:
 * язык подключён в самом поле, общих настроек не требует.
 *
 * Требования: `requirements/components/customer-email-dialog.md` — CEMAIL-02 (пусто при
 * открытии), CEMAIL-10 (обязательность — проверка контрола).
 */
@Component({
  selector: 'fb-date-input',
  imports: [TuiTextfield, TuiInputDate, ReactiveFormsModule],
  providers: [
    { provide: FB_FIELD_CONTROL, useExisting: DateInput },
    tuiInputDateOptionsProvider({ valueTransformer: new IsoDateTransformer() }),
    // Русский язык Taiga только для этого поля. Токены текстов Taiga создаются в корне
    // приложения и читают язык корня, поэтому каждый нужный токен переопределён здесь же:
    // так он читает язык из провайдера ниже.
    { provide: TUI_LANGUAGE, useValue: signal(TUI_RUSSIAN_LANGUAGE) },
    { provide: TUI_DATE_TEXTS, useFactory: tuiExtractI18n('dateTexts') },
    { provide: TUI_MONTHS, useFactory: tuiExtractI18n('months') },
    { provide: TUI_SHORT_WEEK_DAYS, useFactory: tuiExtractI18n('shortWeekDays') },
    { provide: TUI_SPIN_TEXTS, useFactory: tuiExtractI18n('spinTexts') },
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './date-input.html',
  styleUrl: './date-input.scss',
})
export class DateInput extends TaigaFieldControl {
  /**
   * Самая ранняя дата: строка ISO `'YYYY-MM-DD'` или `Date`. «Не раньше сегодня» — `todayIso()`.
   * `null` — без границы.
   */
  readonly min = input<DateLike>(null);
  /** Самая поздняя дата: строка ISO `'YYYY-MM-DD'` или `Date`. `null` — без границы. */
  readonly max = input<DateLike>(null);
  /** Название родного выбора даты на телефоне — для экранного диктора. */
  readonly pickerLabel = input('Выбрать дату в календаре');

  protected readonly minDay = computed(() => toDay(this.min()));
  protected readonly maxDay = computed(() => toDay(this.max()));
  private readonly dropdown = viewChild('textfield', { read: TuiDropdownDirective });
  private readonly dropdownOpen = viewChild('textfield', { read: TuiDropdownOpen });

  constructor() {
    super();
    // На телефоне Taiga кладёт поверх иконки свой input type="date" без подписи — нарушение
    // доступности (axe: label). Шаблон этого input у Taiga, поэтому подпись ставим после отрисовки.
    afterEveryRender(() => {
      const picker = this.host.querySelector<HTMLInputElement>('.t-content input[type="date"]');
      if (picker && picker.getAttribute('aria-label') !== this.pickerLabel()) {
        picker.setAttribute('aria-label', this.pickerLabel());
      }
    });
    afterRenderEffect(() => {
      // Календарь содержит кнопки навигации и сетку дней, поэтому это диалог выбора даты.
      const popup = this.dropdown()?.ref()?.location.nativeElement as HTMLElement | undefined;
      if (popup) {
        popup.setAttribute('role', 'dialog');
        popup.setAttribute('aria-label', this.pickerLabel());
      }
      this.focusTarget()?.setAttribute('aria-haspopup', 'dialog');
    });
  }

  protected closeOnEscape(event: Event, field: HTMLInputElement): void {
    const dropdown = this.dropdownOpen();
    if (dropdown?.open()) {
      event.preventDefault();
      event.stopPropagation();
      field.focus();
      dropdown.toggle(false);
    }
  }
}
