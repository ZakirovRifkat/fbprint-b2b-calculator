import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  booleanAttribute,
  computed,
  inject,
  input,
} from '@angular/core';

/**
 * Вид кнопки. Названия — по виду, не по месту на сайте.
 *
 * - `accent` — розовая, главное действие экрана («Отправить», «Сохранить», «Войти»);
 * - `danger` — красная, опасное подтверждение («Удалить», «Очистить»);
 * - `dark` — тёмная `--ink` («Перейти к расчёту»);
 * - `light` — белая на тёмном фоне («Добавить в заявку» на билете цены);
 * - `secondary` — белая с рамкой `--line-strong` («Скачать Excel», «Отмена»);
 * - `outline` — белая с рамкой `--line`, по ширине текста («Выбрать файл»);
 * - `text` — подчёркнутый текст («Выйти», «Сбросить», «Изменить»);
 * - `text-danger` — красный подчёркнутый текст.
 */
export type ButtonVariant =
  'accent' | 'danger' | 'dark' | 'light' | 'secondary' | 'outline' | 'text' | 'text-danger';

/**
 * Высота: `lg` — не меньше 48 px (`--control-lg`), `md` — не меньше 44 px (`--tap`),
 * `sm` — без минимальной высоты, по строке текста.
 */
export type ButtonSize = 'lg' | 'md' | 'sm';

/** Форма: `default` — радиус 12 px, `pill` — пилюля («Добавить артикул»). */
export type ButtonShape = 'default' | 'pill';

const DEFAULT_SIZE: Record<ButtonVariant, ButtonSize> = {
  accent: 'lg',
  danger: 'lg',
  dark: 'lg',
  light: 'lg',
  secondary: 'lg',
  outline: 'md',
  text: 'sm',
  'text-danger': 'sm',
};

/**
 * Кнопка сайта. Ставится атрибутом на `<button>` или `<a>`:
 * `<button fbButton variant="accent">Отправить</button>`.
 *
 * Иконку кладут внутрь рядом с подписью: `<fb-icon name="plus" />`.
 * Требования: `requirements/components/ui-button.md` (BTN-01 — BTN-35).
 */
@Component({
  // Компонент-атрибут на родной кнопке или ссылке: так у кнопки остаются type, form, href и доступность.
  // eslint-disable-next-line @angular-eslint/component-selector
  selector: 'button[fbButton], a[fbButton]',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    class: 'fb-button',
    '[class]': 'classes()',
    '[attr.type]': 'isButton ? type() : null',
    '[attr.disabled]': 'isButton && inactive() ? "" : null',
    '[attr.aria-disabled]': '!isButton && inactive() ? "true" : null',
    '[attr.tabindex]': '!isButton && inactive() ? "-1" : null',
    '[attr.aria-busy]': 'loading() ? "true" : null',
  },
  template: `
    @if (loading()) {
      <span class="fb-button__spinner" aria-hidden="true"></span>
    }
    <ng-content />
  `,
  styleUrl: './button.scss',
})
export class Button {
  /** Вид кнопки. */
  readonly variant = input<ButtonVariant>('accent');
  /** Высота. Если не задана — своя для каждого вида: основные `lg`, рамочная `md`, текстовые `sm`. */
  readonly size = input<ButtonSize | undefined>(undefined);
  /** Форма. */
  readonly shape = input<ButtonShape>('default');
  /** Растянуть на всю ширину контейнера. */
  readonly block = input(false, { transform: booleanAttribute });
  /** Выключена: курсор обычный, прозрачность `--disabled-opacity` (BTN-01). */
  readonly disabled = input(false, { transform: booleanAttribute });
  /**
   * Ждём ответ сервера: кнопка выключена, но не бледнеет, слева от подписи крутится кружок,
   * `aria-busy="true"` (BTN-23, BTN-24). Подпись на время ожидания меняет вызывающий
   * («Сохраняем…»), если это нужно.
   */
  readonly loading = input(false, { transform: booleanAttribute });
  /** Тип для `<button>`. По умолчанию `button`, чтобы кнопка не отправляла форму случайно. */
  readonly type = input<'button' | 'submit' | 'reset'>('button');

  protected readonly isButton =
    inject<ElementRef<HTMLElement>>(ElementRef).nativeElement.tagName === 'BUTTON';

  protected readonly inactive = computed(() => this.disabled() || this.loading());

  protected readonly classes = computed(() => {
    const size = this.size() ?? DEFAULT_SIZE[this.variant()];
    return [
      'fb-button',
      `fb-button--${this.variant()}`,
      `fb-button--size-${size}`,
      this.shape() === 'pill' ? 'fb-button--pill' : '',
      this.block() ? 'fb-button--block' : '',
      this.loading() ? 'fb-button--loading' : '',
    ]
      .filter(Boolean)
      .join(' ');
  });
}
