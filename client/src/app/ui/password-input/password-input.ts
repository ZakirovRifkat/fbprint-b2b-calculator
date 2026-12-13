import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  Injector,
  afterNextRender,
  computed,
  inject,
  input,
  model,
  viewChild,
} from '@angular/core';
import { ReactiveFormsModule } from '@angular/forms';
import { TuiInput, TuiTextfield } from '@taiga-ui/core';
import { FB_FIELD_CONTROL } from '../form-field/field-control';
import { TaigaFieldControl } from '../form-field/taiga-field-control';
import { Icon } from '../icon/icon';
import { IconButton } from '../icon-button/icon-button';

/**
 * Подсказка менеджеру паролей браузера:
 * - `current-password` — вход, браузер предложит сохранённый пароль (LOGINDLG-17);
 * - `new-password` — новый пароль, браузер предложит придумать.
 */
export type PasswordAutocomplete = 'current-password' | 'new-password';

/**
 * Поле пароля с кнопкой-глазом «Показать пароль» справа внутри поля. Ставится внутрь
 * `fb-form-field`:
 *
 * ```html
 * <fb-form-field label="Пароль" [errorMessages]="{ required: 'Введите пароль' }">
 *   <fb-password-input formControlName="password" autocomplete="current-password" />
 * </fb-form-field>
 * ```
 *
 * Значение — строка в контроле Angular Forms (Reactive Forms или `[(ngModel)]`).
 * Минимальная длина и другие правила — проверки контрола (`Validators.minLength(8)`), не поля.
 *
 * Кнопка-глаз — переключатель: `aria-pressed`, название меняется (LOGINDLG-06, 20). Нажатие
 * мышью не уводит фокус из поля ввода, после нажатия с клавиатуры фокус возвращается в поле
 * (LOGINDLG-07). Курсор и выделение в поле сохраняются.
 *
 * Требования: `requirements/components/login-dialog.md` — LOGINDLG-02, 05–08, 17, 20.
 */
@Component({
  selector: 'fb-password-input',
  imports: [TuiTextfield, TuiInput, ReactiveFormsModule, IconButton, Icon],
  providers: [{ provide: FB_FIELD_CONTROL, useExisting: PasswordInput }],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './password-input.html',
  styleUrl: './password-input.scss',
})
export class PasswordInput extends TaigaFieldControl {
  /** Подсказка менеджеру паролей (`autocomplete`). По умолчанию — вход: `current-password`. */
  readonly autocomplete = input<PasswordAutocomplete>('current-password');
  /** Имя поля для HTML-формы и менеджера паролей. */
  readonly name = input('password');
  /**
   * Пароль виден текстом. Двусторонняя привязка `[(visible)]`: страница скрывает пароль
   * при каждом новом открытии окна (LOGINDLG-02, 08). По умолчанию скрыт.
   */
  readonly visible = model(false);
  /** Название кнопки, когда пароль скрыт (LOGINDLG-06). */
  readonly showLabel = input('Показать пароль');
  /** Название кнопки, когда пароль виден (LOGINDLG-06). */
  readonly hideLabel = input('Скрыть пароль');

  private readonly injector = inject(Injector);
  private readonly field = viewChild.required<ElementRef<HTMLInputElement>>('field');

  protected readonly toggleLabel = computed(() =>
    this.visible() ? this.hideLabel() : this.showLabel(),
  );

  /** Поставить фокус в поле. `select: true` — выделить введённое целиком (LOGINDLG-03). */
  focus(options?: { select?: boolean }): void {
    const el = this.field().nativeElement;
    el.focus();
    if (options?.select) {
      el.select();
    }
  }

  protected toggle(): void {
    const el = this.field().nativeElement;
    const start = el.selectionStart;
    const end = el.selectionEnd;
    const direction = el.selectionDirection ?? undefined;
    this.visible.update((v) => !v);
    // LOGINDLG-07: фокус — в поле. После смены type браузер может сбросить курсор — возвращаем.
    afterNextRender(
      () => {
        el.focus();
        if (start !== null && end !== null) {
          el.setSelectionRange(start, end, direction);
        }
      },
      { injector: this.injector },
    );
  }

  /** Клик по кнопке-глазу всплывает до рамки обёртки: его не трактуем как клик мимо поля. */
  override onContainerClick(event: MouseEvent): void {
    if (event.target instanceof Element && event.target.closest('button')) {
      return;
    }
    super.onContainerClick(event);
  }
}
