import {
  ChangeDetectionStrategy,
  Component,
  Directive,
  HostAttributeToken,
  booleanAttribute,
  computed,
  contentChild,
  inject,
  input,
  output,
} from '@angular/core';

/** Уровень заголовка карточки: `h2`, `h3` или `h4` — по месту карточки в структуре страницы. */
export type CardHeadingLevel = 2 | 3 | 4;

/**
 * Отступы карточки:
 *
 * - `default` — `--space-8` сверху, `--pad-card` по бокам, `--space-9` снизу, радиус `--radius-lg`
 *   (большая панель сайта);
 * - `compact` — `--space-4` со всех сторон, на телефоне `--space-3` `--space-4`, промежуток
 *   `--space-2`, радиус `--radius` (карточка в сетке);
 * - `none` — без отступов, содержимое обрезается по радиусу `--radius`: картинка-превью встаёт
 *   вровень с краем. Отступы внутри задаёт содержимое.
 */
export type CardPadding = 'default' | 'compact' | 'none';

/**
 * Слот шапки карточки: `<div fbCardHeader>…</div>`.
 * Стоит в одной строке с заголовком, прижат вправо (счётчик, кнопка-иконка, метка).
 * Без входа `heading` занимает всю шапку — так собирают свою шапку целиком.
 */
@Directive({ selector: '[fbCardHeader]' })
export class CardHeader {}

/**
 * Слот подвала карточки: `<div fbCardFooter>…</div>`. Прижат к низу карточки (действия, ссылки).
 */
@Directive({ selector: '[fbCardFooter]' })
export class CardFooter {}

/** Что внутри карточки считается своим элементом управления: клик по нему — не клик по карточке. */
const NESTED_INTERACTIVE =
  'a[href], button, input, select, textarea, summary, [tabindex], [contenteditable="true"]';

let nextId = 0;

/**
 * Карточка сайта: белая, рамка `--border`, радиус `--radius-lg`, отступы `--pad-card`.
 *
 * ```html
 * <fb-card heading="Заголовок" subheading="Подзаголовок">
 *   <div fbCardHeader><button fbIconButton aria-label="Удалить">…</button></div>
 *   Содержимое
 *   <div fbCardFooter><button fbButton variant="text">Изменить</button></div>
 * </fb-card>
 * ```
 *
 * Слоты. Работают, только если в компонент страницы импортированы директивы `CardHeader`
 * и `CardFooter`. Элементы с `fbCardHeader` и `fbCardFooter` должны быть прямыми детьми
 * `<fb-card>` (можно внутри `@if`), вложенные глубже не находятся.
 *
 * Подпись. У заголовка свой `id`, на карточке — `aria-labelledby` на него. Атрибут ставится,
 * только когда на самом теге задана роль (`<fb-card role="region">`): без роли подпись
 * у обычного блока запрещена ARIA. У кликабельной карточки подписи нет: имя кнопки — весь
 * видимый текст, иначе axe находит расхождение видимого текста и имени.
 *
 * Кликабельная (`interactive`) карточка целиком становится кнопкой: Tab, Enter, Space,
 * событие `activate`. Заголовок тогда выводится не тегом `h2`–`h4`, а `span`: внутри
 * `role="button"` заголовки всё равно теряются для диктора. Клик и клавиши на вложенной
 * кнопке, ссылке или поле карточку не нажимают, но лучше вложенных элементов управления
 * не ставить вовсе: axe считает их нарушением. Тёмная рамка при наведении — решение UI-кита,
 * на сайте кликабельных карточек нет.
 *
 * Требования: вид — `requirements/components/article-card.md`, `order-panel.md`.
 */
@Component({
  selector: 'fb-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    '[class]': 'classes()',
    '[attr.role]': 'role()',
    '[attr.tabindex]': 'interactive() ? "0" : null',
    '[attr.aria-labelledby]': 'labelledBy()',
    '(click)': 'onClick($event)',
    '(keydown)': 'onKeydown($event)',
    '(keyup)': 'onKeyup($event)',
  },
  templateUrl: './card.html',
  styleUrl: './card.scss',
})
export class Card {
  /** Заголовок карточки. Пусто — заголовка нет. */
  readonly heading = input<string>('');
  /** Подзаголовок под заголовком, приглушённым цветом. Пусто — нет. */
  readonly subheading = input<string>('');
  /** Уровень заголовка: 2, 3 или 4. По умолчанию 2. При `interactive` не действует. */
  readonly headingLevel = input<CardHeadingLevel>(2);
  /** Отступы и радиус: `default`, `compact`, `none`. */
  readonly padding = input<CardPadding>('default');
  /** Тонкая линия над подвалом. По умолчанию выключена. */
  readonly footerDivider = input(false, { transform: booleanAttribute });
  /**
   * Кликабельная: вся карточка — кнопка. Наведение — тёмная рамка, фокус по Tab,
   * Enter, Space или клик — событие `activate`.
   */
  readonly interactive = input(false, { transform: booleanAttribute });

  /** Нажатие на кликабельную карточку: клик, Enter или Space. Только при `interactive`. */
  readonly activate = output<void>();

  /** Уникальный `id` заголовка для `aria-labelledby`. */
  protected readonly headingId = `fb-card-heading-${nextId++}`;

  private readonly ownRole = inject(new HostAttributeToken('role'), { optional: true });

  protected readonly headerSlot = contentChild(CardHeader, { descendants: false });
  protected readonly footerSlot = contentChild(CardFooter, { descendants: false });

  protected readonly role = computed(() => (this.interactive() ? 'button' : this.ownRole));

  protected readonly labelledBy = computed(() =>
    !this.interactive() && this.ownRole && this.heading() ? this.headingId : null,
  );

  protected readonly hasHeader = computed(
    () => !!this.heading() || !!this.subheading() || !!this.headerSlot(),
  );

  protected readonly classes = computed(() =>
    [
      'fb-card',
      `fb-card--padding-${this.padding()}`,
      this.interactive() ? 'fb-card--interactive' : '',
      this.footerDivider() ? 'fb-card--footer-divider' : '',
    ]
      .filter(Boolean)
      .join(' '),
  );

  protected onClick(event: MouseEvent): void {
    if (!this.interactive()) return;
    const host = event.currentTarget as HTMLElement;
    const target = event.target as HTMLElement | null;
    // Клик по своей кнопке или полю внутри карточки — не клик по карточке.
    const nested = target?.closest(NESTED_INTERACTIVE);
    if (nested && nested !== host) return;
    this.activate.emit();
  }

  protected onKeydown(event: KeyboardEvent): void {
    // Клавиши слушаем только на самой карточке: Enter в поле внутри не должен её нажимать.
    if (!this.interactive() || event.target !== event.currentTarget) return;
    if (event.key === 'Enter') {
      event.preventDefault();
      // Зажатый Enter не повторяет нажатие.
      if (!event.repeat) this.activate.emit();
    } else if (event.key === ' ') {
      // Space у кнопки не прокручивает страницу, а срабатывает при отпускании.
      event.preventDefault();
    }
  }

  protected onKeyup(event: KeyboardEvent): void {
    if (!this.interactive() || event.target !== event.currentTarget) return;
    if (event.key === ' ') this.activate.emit();
  }
}
