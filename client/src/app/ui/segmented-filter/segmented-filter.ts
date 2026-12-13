import { ChangeDetectionStrategy, Component, computed, input, model, output } from '@angular/core';

/**
 * Кнопка фильтра.
 *
 * - `value` — значение кнопки;
 * - `label` — подпись;
 * - `count` — число после подписи; не задано — числа нет. Ноль показывается как «0» (SEG-05);
 * - `disabled` — кнопка выключена.
 */
export interface SegmentedFilterOption<T = string> {
  readonly value: T;
  readonly label: string;
  readonly count?: number | null;
  readonly disabled?: boolean;
}

/**
 * Режим:
 * - `single` — «одна из»: нажатие выбирает кнопку и снимает выбор с остальных, повторное нажатие
 *   на выбранную ничего не меняет (SEG-03). Значение — `value`, вход `selected` не действует;
 * - `toggle` — каждая кнопка включается и выключается сама по себе (SEG-04). Значение —
 *   `selected`, массив включённых; вход `value` не действует.
 */
export type SegmentedFilterMode = 'single' | 'toggle';

/**
 * Размер (SEG-12): `md` — отступы 12 × 16 px, обычный кегль; `sm` — отступы 8 × 16 px,
 * мелкий кегль.
 */
export type SegmentedFilterSize = 'md' | 'sm';

/** Что нажали: значение кнопки и её новое состояние. */
export interface SegmentedFilterChange<T = string> {
  readonly value: T;
  readonly pressed: boolean;
}

/** Сравнение значений: та же ли это кнопка. */
export type SegmentedFilterCompare<T> = (a: T, b: T) => boolean;

/** Колонок на телефоне по умолчанию: как на сайте — три у `md`, две у `sm` (SEG-17–19). */
const PHONE_COLUMNS: Record<SegmentedFilterSize, number> = { md: 3, sm: 2 };

const SAME: SegmentedFilterCompare<unknown> = (a, b) => a === b;

/** Целое число колонок от 1; всё прочее (пусто, не число, ноль) — `undefined`, то есть по умолчанию. */
function toColumns(value: unknown): number | undefined {
  const n = typeof value === 'number' ? value : Number.parseFloat(String(value));
  return Number.isFinite(n) && n >= 1 ? Math.floor(n) : undefined;
}

/**
 * Ряд кнопок-пилюль, которые сужают список: подпись и число на каждой, нажатая — тёмная.
 *
 * ```html
 * <fb-segmented-filter label="Показать" [options]="filters" [(value)]="current" />
 * <fb-segmented-filter mode="toggle" [options]="flags" [(selected)]="enabled" />
 * ```
 *
 * Кнопки — обычные `<button aria-pressed>`: каждая — отдельная остановка Tab, Enter и пробел
 * нажимают, стрелки не используются (SEG-14, SEG-15). Так и в режиме `single`: это фильтр
 * списка, а не поле формы; для выбора значения в форме — `fb-choice-group`.
 * Кнопки не пересоздаются при нажатии, поэтому фокус остаётся на нажатой (SEG-10).
 *
 * На одно нажатие приходят два события: `valueChange` (или `selectedChange`) с новым значением
 * и `changed` с тем, какую кнопку нажали и включилась ли она. Для хранения состояния берите
 * `[(value)]` / `[(selected)]`; `changed` — когда важна сама кнопка (например, в `toggle`
 * узнать, что включили, не сравнивая массивы).
 *
 * Требования: `requirements/components/ui-segmented-filter.md` (SEG-01–04, 10–19),
 * вид на месте — `orders-toolbar.md` (OTBAR-11, 12), `articles-toolbar.md` (ATBAR-04–06).
 */
@Component({
  selector: 'fb-segmented-filter',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    '[class]': 'classes()',
    '[attr.role]': 'label() ? "group" : null',
    '[attr.aria-label]': 'label() || null',
    '[style.--fb-segmented-filter-columns]': 'columns()',
  },
  template: `
    @for (option of options(); track option.value) {
      <button
        class="fb-segmented-filter__button"
        type="button"
        [attr.aria-pressed]="isPressed(option)"
        [disabled]="option.disabled"
        (click)="press(option)"
      >
        {{ option.label }}
        @if (option.count !== undefined && option.count !== null) {
          <span class="fb-segmented-filter__count">{{ option.count }}</span>
        }
      </button>
    }
  `,
  styleUrl: './segmented-filter.scss',
})
export class SegmentedFilter<T = string> {
  /** Кнопки в порядке показа. */
  readonly options = input<readonly SegmentedFilterOption<T>[]>([]);
  /** Режим: «одна из» или переключатели. */
  readonly mode = input<SegmentedFilterMode>('single');
  /** Размер кнопок. */
  readonly size = input<SegmentedFilterSize>('md');
  /**
   * Подпись группы для экранного диктора (SEG-13). Если задана, ряд получает `role="group"`;
   * если нет — ряд без роли (одиночный переключатель).
   */
  readonly label = input<string>('');
  /**
   * Режим `single`: значение нажатой кнопки; `null` — ни одна. Привязка `[(value)]`:
   * `valueChange` приходит только на нажатие пользователя. В `toggle` не действует.
   */
  readonly value = model<T | null>(null);
  /**
   * Режим `toggle`: значения включённых кнопок. Привязка `[(selected)]`: `selectedChange`
   * приходит только на нажатие пользователя. В `single` не действует.
   */
  readonly selected = model<readonly T[]>([]);
  /**
   * Сколько колонок на телефоне (до 720 px): кнопки встают сеткой равной ширины, подписи
   * по центру. Не задано или не число — три у `md`, две у `sm`; если кнопок меньше —
   * по числу кнопок, так одиночный переключатель встаёт на всю ширину (SEG-17–19).
   */
  readonly phoneColumns = input<number | undefined, unknown>(undefined, { transform: toColumns });
  /** Как сравнивать значения кнопок с выбранными. По умолчанию — `===`. */
  readonly compareWith = input<SegmentedFilterCompare<T>>(SAME);

  /**
   * Нажатие, после которого состояние изменилось: какая кнопка и включилась ли она.
   * Повторное нажатие на выбранную в `single` — не изменение, события нет.
   */
  readonly changed = output<SegmentedFilterChange<T>>();

  protected readonly columns = computed(() => {
    const wanted = this.phoneColumns() ?? PHONE_COLUMNS[this.size()];
    return Math.max(1, Math.min(wanted, this.options().length));
  });

  protected readonly classes = computed(
    () =>
      `fb-segmented-filter fb-segmented-filter--${this.size()} fb-segmented-filter--${this.mode()}`,
  );

  private same(a: T, b: T | null): boolean {
    return b !== null && this.compareWith()(a, b);
  }

  protected isPressed(option: SegmentedFilterOption<T>): boolean {
    return this.mode() === 'single'
      ? this.same(option.value, this.value())
      : this.selected().some((v) => this.same(option.value, v));
  }

  protected press(option: SegmentedFilterOption<T>): void {
    if (this.mode() === 'single') {
      if (this.same(option.value, this.value())) {
        return; // SEG-03
      }
      this.value.set(option.value);
      this.changed.emit({ value: option.value, pressed: true });
      return;
    }
    const pressed = !this.isPressed(option);
    this.selected.update((list) =>
      pressed ? [...list, option.value] : list.filter((v) => !this.same(option.value, v)),
    );
    this.changed.emit({ value: option.value, pressed });
  }
}
