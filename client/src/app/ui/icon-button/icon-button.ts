import {
  ChangeDetectionStrategy,
  Component,
  booleanAttribute,
  computed,
  input,
} from '@angular/core';

/**
 * Вид кнопки-иконки. Названия — по виду, не по месту на сайте.
 *
 * - `outline` — белый круг с рамкой `--line`, при наведении рамка тёмная (BTN-14);
 * - `outline-danger` — красная иконка, рамка `--danger-line`, при наведении рамка `--danger`
 *   и фон `--danger-bg` (BTN-15);
 * - `ghost-danger` — без рамки, красная иконка, при наведении и фокусе фон `--danger-bg`
 *   и иконка `--danger-dark` (BTN-16, BTN-17);
 * - `ghost` — без рамки, приглушённая иконка `--muted`, при наведении фон `--tint` и иконка `--ink`
 *   (крестик окна);
 * - `on-ink` — на тёмном фоне: иконка `--on-ink-soft`, при наведении фон `--ink-2` и белая иконка
 *   (BTN-22).
 *
 * Своё решение, не требование: на сайте крестик строки (`.line-remove`, BTN-16) и корзина
 * карточки (`.article-delete`, BTN-17) — разные классы. Здесь они один вид `ghost-danger`
 * (по «Расхождениям» в ui-button.md). Отличия от сайта у крестика строки: при наведении иконка
 * темнеет до `--danger-dark`, при фокусе с клавиатуры появляется фон `--danger-bg`.
 */
export type IconButtonVariant = 'outline' | 'outline-danger' | 'ghost-danger' | 'ghost' | 'on-ink';

/**
 * Размер квадрата: `sm` 30 px (на телефоне 44 px, BTN-31), `md` 40 px (`--control`),
 * `lg` 44 px (`--tap`).
 */
export type IconButtonSize = 'sm' | 'md' | 'lg';

/** Форма: `round` — круг, `square` — квадрат с радиусом 12 px (`--radius`). */
export type IconButtonShape = 'round' | 'square';

/** Размер иконки внутри: `sm` 18 px, `md` 21 px, `lg` 26 px (токены `--icon-*`). */
export type IconButtonIconSize = 'sm' | 'md' | 'lg';

interface VariantDefaults {
  readonly size: IconButtonSize;
  readonly shape: IconButtonShape;
  readonly iconSize: IconButtonIconSize;
}

// Значения по умолчанию повторяют сайт: .icon-button, .line-remove/.article-delete, .dialog-close, .toast-close.
const DEFAULTS: Record<IconButtonVariant, VariantDefaults> = {
  outline: { size: 'md', shape: 'round', iconSize: 'md' }, // BTN-14
  'outline-danger': { size: 'md', shape: 'round', iconSize: 'md' }, // BTN-15
  'ghost-danger': { size: 'lg', shape: 'square', iconSize: 'sm' }, // BTN-17
  // «×» на сайте — текст 24 px; крестик в иконке занимает половину поля, поэтому 26 px по виду ближе.
  ghost: { size: 'lg', shape: 'square', iconSize: 'lg' },
  'on-ink': { size: 'md', shape: 'square', iconSize: 'lg' }, // BTN-22
};

/**
 * Кнопка с одной иконкой без подписи. Ставится атрибутом на `<button>`:
 * `<button fbIconButton ariaLabel="Удалить пункт 1" hint="Удалить пункт"><fb-icon name="trash" /></button>`.
 *
 * Подпись для экранного диктора обязательна (`ariaLabel`, BTN-28). Размер иконки задаёт кнопка,
 * размер на самой `fb-icon` не важен.
 *
 * Требования: `requirements/components/ui-button.md` — BTN-01, 02, 14–17, 19, 22, 28, 30–32.
 * BTN-18/20/35 — вёрстка страницы, собирается из ghost-danger lg square.
 */
@Component({
  // Компонент-атрибут на родной кнопке: так у неё остаются type, form, disabled и доступность.
  // eslint-disable-next-line @angular-eslint/component-selector
  selector: 'button[fbIconButton]',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    '[class]': 'classes()',
    '[attr.type]': 'type()',
    '[attr.aria-label]': 'ariaLabel()',
    '[attr.title]': 'hint() || null',
    '[attr.disabled]': 'inactive() ? "" : null',
    '[attr.aria-busy]': 'loading() ? "true" : null',
  },
  template: `
    <span class="fb-icon-button__icon" aria-hidden="true"><ng-content /></span>
    @if (loading()) {
      <span class="fb-icon-button__spinner" aria-hidden="true"></span>
    }
  `,
  styleUrl: './icon-button.scss',
})
export class IconButton {
  /**
   * Подпись для экранного диктора, ставится в `aria-label`. Обязательна: у кнопки нет текста (BTN-28).
   * У удаления — с номером объекта: «Удалить пункт 1» (BTN-19).
   */
  readonly ariaLabel = input.required<string>();
  /** Всплывающая подсказка, ставится в `title`. У удаления — без номера: «Удалить пункт» (BTN-19). */
  readonly hint = input<string | undefined>(undefined);
  /** Вид кнопки. */
  readonly variant = input<IconButtonVariant>('outline');
  /**
   * Размер. Если не задан — свой для каждого вида: рамочные и `on-ink` — `md` (40 px),
   * `ghost` и `ghost-danger` — `lg` (44 px).
   */
  readonly size = input<IconButtonSize | undefined>(undefined);
  /** Форма. Если не задана — рамочные круглые, остальные квадратные. */
  readonly shape = input<IconButtonShape | undefined>(undefined);
  /**
   * Размер иконки. Если не задан — рамочные `md` (21 px), `ghost-danger` `sm` (18 px),
   * `ghost` и `on-ink` `lg` (26 px).
   */
  readonly iconSize = input<IconButtonIconSize | undefined>(undefined);
  /**
   * На телефоне (до 720 px) кнопка не меньше `--tap` (44 px), например «Очистить» 40 → 44 px (BTN-32).
   * Без флага `md` на телефоне остаётся 40 px. `sm` растёт до 44 px всегда (BTN-31).
   */
  readonly growOnPhone = input(false, { transform: booleanAttribute });
  /** Выключена: курсор обычный, прозрачность `--disabled-opacity`, наведения нет (BTN-01). */
  readonly disabled = input(false, { transform: booleanAttribute });
  /**
   * Ждём ответ сервера: кнопка выключена, но не бледнеет, вместо иконки крутится кружок,
   * `aria-busy="true"` (BTN-23, BTN-24). Подпись и подсказку на время ожидания меняет вызывающий
   * («Удаляем пункт N»).
   *
   * Своё решение, не требование: в ui-button.md вид ожидания — открытый вопрос; здесь выбран кружок.
   */
  readonly loading = input(false, { transform: booleanAttribute });
  /** Тип кнопки. По умолчанию `button`, чтобы кнопка не отправляла форму случайно. */
  readonly type = input<'button' | 'submit' | 'reset'>('button');

  protected readonly inactive = computed(() => this.disabled() || this.loading());

  protected readonly classes = computed(() => {
    const variant = this.variant();
    const defaults = DEFAULTS[variant];
    return [
      'fb-icon-button',
      `fb-icon-button--${variant}`,
      `fb-icon-button--size-${this.size() ?? defaults.size}`,
      `fb-icon-button--${this.shape() ?? defaults.shape}`,
      `fb-icon-button--icon-${this.iconSize() ?? defaults.iconSize}`,
      this.growOnPhone() ? 'fb-icon-button--grow' : '',
      this.loading() ? 'fb-icon-button--loading' : '',
    ]
      .filter(Boolean)
      .join(' ');
  });
}
