import {
  ChangeDetectionStrategy,
  Component,
  booleanAttribute,
  computed,
  input,
} from '@angular/core';

/**
 * Тон метки — только цвет. В виде `soft` — бледный фон и тёмный текст того же цвета,
 * в виде `outline` — только цвет текста.
 *
 * - `neutral` — серая: фон `--tint`, текст `--muted`;
 * - `dark` — тёмная: фон `--ink`, белый текст (в `outline` — текст `--ink`);
 * - `accent` — розовая: фон `--pink-bg`, текст `--pink-dark`;
 * - `good` — зелёная: фон `--good-bg`, текст `--good`;
 * - `warn` — жёлтая: фон `--warn-bg`, текст `--warn`;
 * - `danger` — красная: фон `--danger-bg`, текст `--danger`.
 *
 * У счётчика тон не действует: он всегда розовый (`--pink`, белый текст), как на сайте.
 */
export type BadgeTone = 'neutral' | 'dark' | 'accent' | 'good' | 'warn' | 'danger';

/**
 * Вид метки:
 * - `label` — пилюля с текстом;
 * - `count` — круглый розовый счётчик с числом: не меньше 22 px, на телефоне 18 px,
 *   цифры табличные (TABS-08, TABS-12, TABS-19).
 */
export type BadgeKind = 'label' | 'count';

/** Отступы пилюли: `sm` — 2 × 8 px, `md` — 4 × 8 px, `lg` — 4 × 12 px. */
export type BadgeSize = 'sm' | 'md' | 'lg';

/** Оформление пилюли: `soft` — с фоном, `outline` — без фона, тонкая рамка `--field-line`. */
export type BadgeAppearance = 'soft' | 'outline';

/** `undefined` оставляет значение по умолчанию, остальное — как у булева атрибута. */
function optionalBoolean(value: unknown): boolean | undefined {
  return value === undefined ? undefined : booleanAttribute(value);
}

/**
 * Метка: короткий текст-пилюля или счётчик. Только показывает, нажать нельзя (ABADGE-07).
 * Текст — внутри: `<fb-badge tone="good">Готово</fb-badge>`.
 *
 * Если смысл не ясен из одного числа, добавьте пояснение для диктора внутрь:
 * `<fb-badge kind="count">12<span class="visually-hidden"> всего</span></fb-badge>`.
 *
 * Требования: `view-tabs.md` (TABS-08, 12, 19), `admin-badge.md` (вид), `sent-order-card.md`
 * (SORDER-03, только вид).
 */
@Component({
  selector: 'fb-badge',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    '[class]': 'classes()',
  },
  template: `
    @if (dot() && kind() === 'label') {
      <span class="fb-badge__dot" aria-hidden="true"></span>
    }
    <span class="fb-badge__text"><ng-content /></span>
  `,
  styleUrl: './badge.scss',
})
export class Badge {
  /** Тон пилюли. У счётчика не действует. */
  readonly tone = input<BadgeTone>('neutral');
  /** Вид: пилюля с текстом или круглый счётчик. */
  readonly kind = input<BadgeKind>('label');
  /** Отступы пилюли. У счётчика не действует. */
  readonly size = input<BadgeSize>('lg');
  /** Оформление пилюли: с фоном или с рамкой без фона. У счётчика не действует. */
  readonly appearance = input<BadgeAppearance>('soft');
  /**
   * Жирный шрифт. Если не задан: жирный у тона `dark` и у счётчика, у остальных — средний.
   */
  readonly strong = input<boolean | undefined, unknown>(undefined, { transform: optionalBoolean });
  /** Точка 6 px цвета текста перед подписью. У счётчика не действует. */
  readonly dot = input(false, { transform: booleanAttribute });
  /**
   * Разрешить перенос длинного текста на новые строки. По умолчанию текст в одну строку,
   * а если не влезает в контейнер — обрезается многоточием.
   */
  readonly wrap = input(false, { transform: booleanAttribute });

  protected readonly classes = computed(() => {
    const kind = this.kind();
    if (kind === 'count') {
      return 'fb-badge fb-badge--count';
    }
    const strong = this.strong() ?? this.tone() === 'dark';
    return [
      'fb-badge',
      'fb-badge--label',
      `fb-badge--${this.tone()}`,
      `fb-badge--${this.appearance()}`,
      `fb-badge--size-${this.size()}`,
      strong ? 'fb-badge--strong' : '',
      this.wrap() ? 'fb-badge--wrap' : '',
    ]
      .filter(Boolean)
      .join(' ');
  });
}
