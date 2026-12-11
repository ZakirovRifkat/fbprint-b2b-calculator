import {
  ChangeDetectionStrategy,
  Component,
  booleanAttribute,
  computed,
  input,
} from '@angular/core';

/**
 * Форма заготовки:
 *
 * - `line` — строка текста;
 * - `block` — прямоугольник (место картинки, превью);
 * - `circle` — круг (место аватара или значка), диаметр — `width`.
 */
export type SkeletonShape = 'line' | 'block' | 'circle';

/** Высота строки: `sm` — 12 px (обычная строка), `lg` — 16 px (заголовок, номер). */
export type SkeletonLineSize = 'sm' | 'lg';

/**
 * Скругление: `none` — без скругления, `md` — `--radius` (12 px), `pill` — концы-полукруги,
 * `round` — круг.
 */
export type SkeletonRadius = 'none' | 'md' | 'pill' | 'round';

/**
 * Цвет заготовки: `tint` — серо-лиловый `--tint` (полосы списков), `paper-soft` —
 * светлый `--paper-soft` (место превью в карточке, `.article-preview` на сайте).
 */
export type SkeletonTone = 'tint' | 'paper-soft';

/**
 * Длина CSS: число или строка из цифр — пиксели, иначе строка как есть
 * (`'40%'`, `'120px'`, `'var(--space-24)'`).
 */
export type SkeletonLength = number | string;

const DEFAULT_RADIUS: Record<SkeletonShape, SkeletonRadius> = {
  line: 'pill',
  block: 'none',
  circle: 'round',
};

const DEFAULT_WIDTH: Record<SkeletonShape, string> = {
  line: '100%',
  block: '100%',
  circle: '44px', // разовая геометрия: диаметр круга по умолчанию
};

const BLOCK_HEIGHT = '96px'; // разовая геометрия: высота блока по умолчанию

function toCss(value: SkeletonLength | null | undefined): string | null {
  if (value === null || value === undefined || value === '') return null;
  // Число и строка из одних цифр («120» из атрибута шаблона) — пиксели.
  return typeof value === 'number' || /^\d+(\.\d+)?$/.test(value) ? `${value}px` : value;
}

/**
 * Серая заготовка на месте данных, пока они грузятся. Плавно мерцает (SPIN-09),
 * при «уменьшить движение» стоит без мерцания (SPIN-14). Всегда скрыта от диктора:
 * о загрузке сообщает `aria-busy="true"` на блоке, который её содержит (SPIN-13).
 *
 * Требования: `requirements/components/ui-spinner.md`.
 */
@Component({
  selector: 'fb-skeleton',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    'aria-hidden': 'true',
    '[class]': 'classes()',
    '[style.width]': 'cssWidth()',
    '[style.height]': 'cssHeight()',
  },
  template: '',
  styleUrl: './skeleton.scss',
})
export class Skeleton {
  /** Форма: `line`, `block` или `circle`. */
  readonly shape = input<SkeletonShape>('line');
  /** Высота строки (только для `line`): `sm` 12 px или `lg` 16 px. */
  readonly lineSize = input<SkeletonLineSize>('sm');
  /**
   * Ширина. Число — пиксели, строка — любая длина CSS. По умолчанию строка и блок —
   * во всю ширину, круг — 44 px.
   */
  readonly width = input<SkeletonLength | null>(null);
  /**
   * Высота. Число — пиксели, строка — любая длина CSS. По умолчанию строка — по `lineSize`,
   * блок — 96 px. У круга не задаётся: он всегда круглый.
   */
  readonly height = input<SkeletonLength | null>(null);
  /** Скругление. Если не задано — по форме: строка `pill`, блок `none`, круг `round`. */
  readonly radius = input<SkeletonRadius | undefined>(undefined);
  /** Цвет: `tint` (по умолчанию) или `paper-soft`. */
  readonly tone = input<SkeletonTone>('tint');
  /** Мерцать (SPIN-09). `false` — стоит без мерцания, как место превью на сайте. */
  readonly pulse = input(true, { transform: booleanAttribute });

  protected readonly cssWidth = computed(() => toCss(this.width()) ?? DEFAULT_WIDTH[this.shape()]);

  protected readonly cssHeight = computed(() => {
    const shape = this.shape();
    if (shape === 'circle') return null;
    const height = toCss(this.height());
    if (height) return height;
    // У строки высота — из класса lineSize.
    return shape === 'block' ? BLOCK_HEIGHT : null;
  });

  protected readonly classes = computed(() =>
    [
      'fb-skeleton',
      `fb-skeleton--${this.shape()}`,
      this.shape() === 'line' ? `fb-skeleton--line-${this.lineSize()}` : '',
      `fb-skeleton--radius-${this.radius() ?? DEFAULT_RADIUS[this.shape()]}`,
      `fb-skeleton--${this.tone()}`,
      this.pulse() ? 'fb-skeleton--pulse' : '',
    ]
      .filter(Boolean)
      .join(' '),
  );
}
