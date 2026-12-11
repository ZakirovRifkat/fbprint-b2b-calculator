import {
  ChangeDetectionStrategy,
  Component,
  Directive,
  booleanAttribute,
  computed,
  contentChild,
  contentChildren,
  input,
} from '@angular/core';

/**
 * Смысл пустого состояния:
 *
 * - `empty` — «пока пусто»: в списке ещё ничего нет. Обычно с рисунком и кнопкой первого действия;
 * - `not-found` — «ничего не найдено»: данные есть, но поиск или фильтры не оставили ни одной
 *   строки. Обычно с текстовой кнопкой сброса фильтров. Вертикальный отступ меньше.
 */
export type EmptyStateVariant = 'empty' | 'not-found';

/**
 * Плотность:
 *
 * - `comfortable` — просторно, заголовок Unbounded `--text-lg` (отдельная страница со списком);
 * - `compact` — внутри панели или таблицы, заголовок жирным основным шрифтом обычного кегля;
 *   у `empty` текст `--text-sm`, отступы `--space-5` `--space-3` `--space-2`;
 * - `inline` — строка в выпадающем списке: отступ `--space-4`.
 */
export type EmptyStateDensity = 'comfortable' | 'compact' | 'inline';

/** Выравнивание: `start` — по левому краю (по умолчанию), `center` — по центру. */
export type EmptyStateAlign = 'start' | 'center';

/** Уровень заголовка. `null` — заголовок не входит в оглавление страницы (`<p>`), как на сайте. */
export type EmptyStateHeadingLevel = 2 | 3 | 4 | null;

/**
 * Слот рисунка: `<fb-empty-label fbEmptyStateImage />` или своя картинка с этим атрибутом.
 * Рисунок всегда скрыт от диктора (EMPTY-14). Работает, только если директива
 * `EmptyStateImage` импортирована; элемент должен быть прямым ребёнком `<fb-empty-state>`.
 */
@Directive({ selector: '[fbEmptyStateImage]' })
export class EmptyStateImage {}

/**
 * Слот действия: `<button fbButton fbEmptyStateAction>…</button>`. Можно несколько.
 * Работает, только если директива `EmptyStateAction` импортирована; элемент должен быть
 * прямым ребёнком `<fb-empty-state>`.
 */
@Directive({ selector: '[fbEmptyStateAction]' })
export class EmptyStateAction {}

/**
 * Рисунок пустой этикетки с сайта: пунктирный прямоугольник 88 × 58 px, повёрнут на −5°,
 * кружок в углу (EMPTY-01). Ставится в слот рисунка: `<fb-empty-label fbEmptyStateImage />`.
 */
@Component({
  selector: 'fb-empty-label',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'fb-empty-label', 'aria-hidden': 'true' },
  template: '',
  styleUrl: './empty-label.scss',
})
export class EmptyLabel {}

/**
 * Пустое состояние: необязательный рисунок, заголовок, текст и необязательная кнопка.
 * Каждая часть необязательна.
 *
 * ```html
 * <fb-empty-state variant="not-found" density="compact" text="Ничего не подходит.">
 *   <button fbButton variant="text" fbEmptyStateAction (click)="reset()">Сбросить фильтры</button>
 * </fb-empty-state>
 * ```
 *
 * Что и когда показывать, решает страница. Пока данные грузятся, пустое состояние
 * не показывают (EMPTY-07). Дополнительный текст можно положить внутрь без атрибута —
 * он встанет под текстом.
 *
 * Решения UI-кита, которых нет на сайте: строка текста не длиннее ~60 знаков (`60ch`),
 * чтобы на широком экране она не растягивалась на всю ширину.
 *
 * Требования: `requirements/components/ui-empty-state.md`.
 */
@Component({
  selector: 'fb-empty-state',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    '[class]': 'classes()',
    '[attr.role]': 'announce() ? "status" : null',
  },
  templateUrl: './empty-state.html',
  styleUrl: './empty-state.scss',
})
export class EmptyState {
  /** Смысл: `empty` — «пока пусто», `not-found` — «ничего не найдено». */
  readonly variant = input<EmptyStateVariant>('empty');
  /** Плотность: `comfortable`, `compact`, `inline`. */
  readonly density = input<EmptyStateDensity>('comfortable');
  /** Заголовок. Пусто — заголовка нет. */
  readonly heading = input<string>('');
  /** Текст под заголовком, приглушённым цветом. Пусто — текста нет. */
  readonly text = input<string>('');
  /** Уровень заголовка: 2, 3, 4 или `null` (по умолчанию — абзац, вне оглавления). */
  readonly headingLevel = input<EmptyStateHeadingLevel>(null);
  /** Выравнивание. По умолчанию по левому краю. */
  readonly align = input<EmptyStateAlign>('start');
  /** Мелкий текст `--text-sm` — для короткой приглушённой строки-пояснения (EMPTY-11). */
  readonly small = input(false, { transform: booleanAttribute });
  /** В рамке: белая карточка с рамкой и радиусом 24 px. Без рамки блок встаёт в чужую панель. */
  readonly framed = input(false, { transform: booleanAttribute });
  /**
   * Объявить диктору (`role="status"`). По умолчанию выключено: блоки появляются молча,
   * объявляется только «ничего не найдено» в выпадающем списке (EMPTY-15).
   */
  readonly announce = input(false, { transform: booleanAttribute });

  protected readonly image = contentChild(EmptyStateImage, { descendants: false });
  protected readonly actions = contentChildren(EmptyStateAction, { descendants: false });

  protected readonly classes = computed(() =>
    [
      'fb-empty-state',
      `fb-empty-state--${this.variant()}`,
      `fb-empty-state--${this.density()}`,
      `fb-empty-state--align-${this.align()}`,
      this.small() ? 'fb-empty-state--small' : '',
      this.framed() ? 'fb-empty-state--framed' : '',
    ]
      .filter(Boolean)
      .join(' '),
  );
}
