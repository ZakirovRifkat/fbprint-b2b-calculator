import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  afterNextRender,
  booleanAttribute,
  computed,
  inject,
  input,
  isDevMode,
  linkedSignal,
  model,
  output,
  viewChild,
} from '@angular/core';
import { ControlValueAccessor } from '@angular/forms';
import { FB_FIELD_CONTROL } from '../form-field/field-control';
import { FieldControlBase } from '../form-field/field-control-base';
import { FormField } from '../form-field/form-field';
import { Icon, IconSize } from '../icon/icon';
import { IconButton } from '../icon-button/icon-button';

/**
 * Размер поля поиска. Названия — по виду, не по месту на сайте (SEARCH-05):
 * - `sm` — 40 px (44 px до 720 px), рамка 1 px, радиус 12 px, лупа 18 px `--muted`,
 *   кегль `--text-sm` (как `.order-search`);
 * - `md` — около 50 px (отступы 12 px), рамка 1,5 px, пилюля, лупа 21 px, кегль `--text-md`
 *   (как `.articles-search`);
 * - `lg` — 62 px (`--field-lg`), рамка 1,5 px, радиус 12 px, лупа 21 px, кегль `--text-md`
 *   (как `.search-field`).
 *
 * Внутри `fb-form-field` размер задаёт только лупу и кегль: рамку и высоту рисует обёртка
 * по своему `size`.
 */
export type SearchFieldSize = 'sm' | 'md' | 'lg';

const ICON_SIZE: Record<SearchFieldSize, IconSize> = { sm: 'sm', md: 'md', lg: 'md' };

/**
 * Поле поиска: лупа слева, родной `input type="search"`, кнопка очистки справа.
 *
 * **Само по себе** — со своей рамкой. Видимой подписи у поиска обычно нет, поэтому нужен
 * `ariaLabel` (SEARCH-05):
 *
 * ```html
 * <fb-search-field size="sm" ariaLabel="Найти по названию" placeholder="Название"
 *   [formControl]="query" (submitted)="onEnter($event)" />
 * ```
 *
 * **Внутри `fb-form-field`** — с видимой подписью над полем. Рамку, фокус, ошибку и бледность
 * рисует обёртка (контракт `FieldControl`), своя рамка не рисуется:
 *
 * ```html
 * <fb-form-field label="Поиск" size="lg">
 *   <fb-search-field size="lg" placeholder="Название" formControlName="query" />
 * </fb-form-field>
 * ```
 *
 * Обёртка рисует рамку по своим правилам, и они отличаются от поиска на сайте: рамка 1 px
 * вместо 1,5 px, в `md` фокус — синее кольцо, а не тёмная рамка. Поэтому для крупного поиска
 * как на сайте (SEARCH-02, 05) берите `fb-search-field size="lg"` без обёртки: своя рамка
 * 1,5 px и тёмный фокус с тенью. Видимую подпись тогда ставьте `<label for>` со своим `id`
 * поля. Обёртка — когда нужны её подпись, подсказка или ошибка под полем.
 *
 * **Значение** — строка: через `[formControl]` / `formControlName` / `[(ngModel)]`
 * или через `[(value)]` без формы. `[(value)]` вместе с контролом формы не используйте:
 * значение от формы (`setValue`, `reset`) в `valueChange` не приходит, туда идёт только
 * ввод человеком. Меняется на каждый введённый символ, без задержки (SEARCH-03).
 * Совпадения и подсветку считает страница (`shared/format`), не поле (SEARCH-04, 06).
 *
 * **Клавиатура**
 * - Enter — выход `submitted` с текущим значением.
 * - Esc в непустом поле — очищает его. Поле только для чтения и выключенное Esc не чистит.
 *
 * Решения, которые расходятся с требованиями (не учтённые требования, а отход от них):
 * - SEARCH-12 говорит «своей обработки Esc нет, очищает браузер». Здесь очистка своя:
 *   Firefox по Esc поле не чистит, а поведение должно быть одно. Пока поле не пусто, Esc
 *   не всплывает (`stopPropagation`), чтобы окно вокруг не закрылось вместе с очисткой;
 *   в пустом поле Esc всплывает как обычно. При `[clearOnEscape]="false"` событие тоже
 *   всплывает, а очистка браузером отключена.
 * - SEARCH-05: у маленького поля на сайте виден крестик браузера, у двух других нет. Здесь
 *   крестик браузера скрыт везде, вместо него своя кнопка очистки — одна во всех размерах.
 * - Enter не отправляет форму (`preventDefault`): поиск — не отправка всей формы.
 *
 * **Кнопка очистки** видна, когда в поле есть текст и поле можно менять. Нажатие очищает
 * поле, фокус остаётся в поле. С клавиатуры очищает Esc — об этом
 * `aria-keyshortcuts="Escape"` на поле. Если очистка по Esc отключена, кнопка доступна по Tab.
 *
 * **Комбобокс позже** (выпадающий список, `fb-autocomplete`): входы `ariaExpanded`,
 * `ariaControls`, `ariaActiveDescendant` ставятся на `input`. Если `ariaExpanded` задан
 * (`true` или `false`), у `input` появляются `role="combobox"` и `aria-autocomplete="list"`
 * (SEARCH-07). Стрелки и Enter по списку обрабатывает список: слушайте `keydown` на хосте —
 * событие всплывает из `input`. Правила для списка:
 * - если Esc должен закрыть список, передайте `[clearOnEscape]="false"`. Событие всплывёт,
 *   но у непустого поля `event.defaultPrevented` будет `true`, чтобы браузер его не очистил;
 * - пропускайте Enter и Esc при `event.isComposing` (ввод через IME); поле их тоже пропускает.
 *
 * Метод `focus()` — например, для сочетания клавиш, которое ставит фокус в поиск (SEARCH-08).
 *
 * Требования: `requirements/components/ui-search-field.md` — SEARCH-01–03, 05 (кроме крестика
 * браузера), 07 (только ARIA), 14; вид — `.search-field`, `.order-search`, `.articles-search`
 * в `style.css`.
 */
@Component({
  selector: 'fb-search-field',
  imports: [Icon, IconButton],
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [{ provide: FB_FIELD_CONTROL, useExisting: SearchField }],
  host: {
    '[class]': 'classes()',
    // id из атрибута уходит на input (вход id базы); на хосте он дал бы второй такой же id.
    '[attr.id]': 'null',
    // Статический aria-describedby со страницы уходит на input (вход базы) — на хосте снимаем.
    '[attr.aria-describedby]': 'null',
    '(focusin)': 'setFocused(true)',
    '(focusout)': 'onFocusOut($event)',
  },
  templateUrl: './search-field.html',
  styleUrl: './search-field.scss',
})
export class SearchField extends FieldControlBase implements ControlValueAccessor {
  /**
   * Текст поиска для `[(value)]` без формы. `valueChange` — только ввод человеком
   * (символ, очистка кнопкой или Esc). С контролом формы не используйте.
   */
  readonly value = model('');
  /** Размер поля. */
  readonly size = input<SearchFieldSize>('md');
  /** Подсказка в пустом поле (`placeholder`). */
  readonly placeholder = input('');
  /**
   * Подпись для экранного диктора (`aria-label` на `input`). Нужна, если у поля нет
   * видимой подписи от `fb-form-field` или связанного `label` (SEARCH-05).
   */
  readonly ariaLabel = input<string | undefined>(undefined);
  /** Подпись кнопки очистки для диктора. */
  readonly clearLabel = input('Очистить поиск');
  /**
   * Esc в непустом поле очищает его и не всплывает. При `false` Esc всплывает без очистки,
   * а кнопка очистки доступна по Tab.
   */
  readonly clearOnEscape = input(true, { transform: booleanAttribute });
  /**
   * Список вариантов открыт (`aria-expanded`). `undefined` — поле не комбобокс: нет ни `role`,
   * ни `aria-expanded`. `true`/`false` — `role="combobox"`, `aria-autocomplete="list"`.
   */
  readonly ariaExpanded = input<boolean | undefined>(undefined);
  /** `id` списка вариантов (`aria-controls`), для комбобокса. */
  readonly ariaControls = input<string | undefined>(undefined);
  /** `id` выбранного варианта списка (`aria-activedescendant`), для комбобокса. */
  readonly ariaActiveDescendant = input<string | undefined>(undefined);

  /** Enter в поле: текущий текст поиска. */
  readonly submitted = output<string>();

  private readonly inputRef = viewChild.required<ElementRef<HTMLInputElement>>('input');
  /** Поле внутри `fb-form-field`: рамку рисует обёртка. */
  private readonly inField = inject(FormField, { optional: true }) !== null;

  /** Текущий текст в поле: от формы (`writeValue`), от `[(value)]` и от ввода. */
  protected readonly text = linkedSignal(() => this.value());

  private onChange: (value: string) => void = () => undefined;
  private onTouched: () => void = () => undefined;

  protected readonly iconSize = computed(() => ICON_SIZE[this.size()]);
  protected readonly isCombobox = computed(() => this.ariaExpanded() !== undefined);
  protected readonly showClear = computed(() => this.text() !== '' && this.editable());
  private readonly editable = computed(() => !this.disabled() && !this.readonly());
  /** Esc сейчас очистит поле: подсказка для диктора `aria-keyshortcuts`. */
  protected readonly escClears = computed(
    () => this.clearOnEscape() && this.text() !== '' && this.editable(),
  );
  protected readonly classes = computed(() =>
    [
      'fb-search-field',
      `fb-search-field--${this.size()}`,
      // Внутри обёртки состояния рисует она: свои классы состояний не ставим,
      // иначе вторая рамка ошибки и тень фокуса легли бы внутрь рамки обёртки.
      ...(this.inField
        ? ['fb-search-field--in-field']
        : [
            this.focused() ? 'fb-search-field--focused' : '',
            this.disabled() ? 'fb-search-field--disabled' : '',
            this.invalid() ? 'fb-search-field--invalid' : '',
          ]),
    ]
      .filter(Boolean)
      .join(' '),
  );

  constructor() {
    super();
    if (this.ngControl) {
      this.ngControl.valueAccessor = this;
    }
    if (isDevMode()) {
      afterNextRender(() => {
        if (!this.inField && !this.ariaLabel() && !this.inputRef().nativeElement.labels?.length) {
          console.warn('fb-search-field: добавьте связанную подпись или ariaLabel.');
        }
      });
    }
  }

  /** Поставить фокус в поле (например, по сочетанию клавиш, SEARCH-08). */
  focus(): void {
    this.inputRef().nativeElement.focus();
  }

  protected focusTarget(): HTMLElement {
    return this.inputRef().nativeElement;
  }

  protected onInput(event: Event): void {
    this.update((event.target as HTMLInputElement).value);
  }

  protected onKeydown(event: KeyboardEvent): void {
    // Enter и Esc во время ввода через IME подтверждают или отменяют набор, а не поиск.
    if (event.isComposing) {
      return;
    }
    if (event.key === 'Enter') {
      // Поиск — не отправка формы: Enter в поле поиска не должен отправлять всю форму.
      event.preventDefault();
      this.submitted.emit(this.text());
    } else if (event.key === 'Escape' && this.showClear()) {
      // Отключаем нативную очистку type="search" и оставляем Esc списку, если он его обрабатывает.
      event.preventDefault();
      if (this.clearOnEscape()) {
        // При очистке Esc не должен одновременно закрывать окно вокруг поля.
        event.stopPropagation();
        this.update('');
      }
    }
  }

  protected clear(): void {
    this.update('');
    this.focus();
  }

  // Кнопка исчезает после очистки; без этого фокус ушёл бы на неё и пропал вместе с ней.
  protected keepFocus(event: MouseEvent): void {
    event.preventDefault();
  }

  // Клик по рамке мимо поля (лупа, отступ) — фокус в поле. В fb-form-field это делает обёртка.
  protected onFrameClick(event: MouseEvent): void {
    if (!this.inField) {
      this.onContainerClick(event);
    }
  }

  protected onFocusOut(event: FocusEvent): void {
    // Переход фокуса внутри поля — не уход из него.
    if (event.relatedTarget instanceof Node && this.host.contains(event.relatedTarget)) {
      return;
    }
    this.setFocused(false);
    this.onTouched();
  }

  // Ввод человеком: текст, valueChange для [(value)] и значение формы.
  private update(value: string): void {
    this.text.set(value);
    this.value.set(value);
    this.onChange(value);
  }

  // Значение от формы — только во внутренний текст: valueChange на него не шлём.
  writeValue(value: unknown): void {
    this.text.set(typeof value === 'string' ? value : value == null ? '' : String(value));
  }

  registerOnChange(fn: (value: string) => void): void {
    this.onChange = fn;
  }

  registerOnTouched(fn: () => void): void {
    this.onTouched = fn;
  }

  // Выключенность берётся из состояния контрола (сигнал disabled базы).
  setDisabledState(): void {
    /* пусто */
  }
}
