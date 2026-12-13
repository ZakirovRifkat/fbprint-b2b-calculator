import { ListKeyManager } from '@angular/cdk/a11y';
import { CdkConnectedOverlay, CdkOverlayOrigin, ConnectedPosition } from '@angular/cdk/overlay';
import { DOCUMENT, NgTemplateOutlet } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  Injector,
  TemplateRef,
  afterRenderEffect,
  booleanAttribute,
  computed,
  contentChild,
  effect,
  inject,
  input,
  linkedSignal,
  model,
  output,
  viewChild,
} from '@angular/core';
import { ControlValueAccessor } from '@angular/forms';
import { FB_FIELD_CONTROL } from '../form-field/field-control';
import { FieldControlBase } from '../form-field/field-control-base';
import { SearchField, SearchFieldSize } from '../search-field/search-field';
import { Spinner } from '../spinner/spinner';

/** Вариант в списке. Порядок, фильтрацию и пригодность вариантов определяет вызывающий. */
export interface AutocompleteItem {
  /** Уникальный стабильный ключ в данном списке. */
  readonly id: string;
  /** Название, используемое, если нет собственного шаблона строки. */
  readonly label: string;
  /** Пометка для отображения в правой колонке. */
  readonly detail?: string;
  /** Выключен: виден, пропускается стрелками и не выбирается. */
  readonly disabled?: boolean;
}

// Зазор соответствует --space-1. CDK задаёт смещение числом, а не CSS-переменной.
const POSITIONS: ConnectedPosition[] = [
  { originX: 'start', originY: 'bottom', overlayX: 'start', overlayY: 'top', offsetY: 4 },
  { originX: 'start', originY: 'top', overlayX: 'start', overlayY: 'bottom', offsetY: -4 },
];

let nextListId = 0;

/**
 * Поле поиска со списком подсказок (ASRCH-09, 11, 14–17, 19, 24–29 и изменения при переносе).
 * Фильтрацию, лимит строк и реакцию на выбор определяет страница.
 *
 * ```html
 * <fb-autocomplete ariaLabel="Найти" [(query)]="text" [items]="results"
 *   (selected)="pick($event)">
 *   <ng-template #fbOption let-item>{{ item.label }}</ng-template>
 *   <ng-template #fbEmpty>Ничего не найдено.</ng-template>
 *   <ng-template #fbLoading>Загружаем…</ng-template>
 *   <ng-template #fbFooter>Уточните запрос.</ng-template>
 * </fb-autocomplete>
 * ```
 *
 * `fbOption` рисует только содержимое строки. `fbEmpty` и `fbLoading` заменяют
 * содержимое сообщений статуса. `fbFooter` выводится под списком. В шаблонах следует
 * использовать подписи и оформительскую разметку: фокус остаётся в поле.
 *
 * Значение Reactive Forms и `ngModel` — строка поиска. Без формы используйте `[(query)]`.
 * После выбора поле очищается и список закрывается. Выбранный объект приходит через
 * `selected`, его можно отобразить рядом.
 *
 * Список открывается при фокусе, вводе и клике, в том числе с пустым запросом.
 * Стрелки двигают подсветку, Enter выбирает подсвеченное, Esc закрывает список и
 * сохраняет запрос. Tab уводит фокус и закрывает список. Варианты прокручиваются
 * в рамке списка, если их больше, чем помещается на экране.
 */
@Component({
  selector: 'fb-autocomplete',
  imports: [SearchField, Spinner, NgTemplateOutlet, CdkConnectedOverlay, CdkOverlayOrigin],
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [{ provide: FB_FIELD_CONTROL, useExisting: Autocomplete }],
  host: {
    '[attr.id]': 'null',
    '[attr.aria-describedby]': 'null',
    '(focusin)': 'onFocusIn()',
    '(focusout)': 'onFocusOut($event)',
  },
  templateUrl: './autocomplete.html',
  styleUrl: './autocomplete.scss',
})
export class Autocomplete extends FieldControlBase implements ControlValueAccessor {
  /** Строка поиска для двусторонней привязки без Angular Forms. */
  readonly query = model('');
  /** Варианты текущего запроса в порядке показа. */
  readonly items = input<readonly AutocompleteItem[]>([]);
  /** Подсказка пустого поля. */
  readonly placeholder = input('');
  /** Подпись поля для диктора, если нет связанного label или fb-form-field. */
  readonly ariaLabel = input<string>();
  /** Подпись списка вариантов. */
  readonly listLabel = input('Варианты');
  /** Размер поля поиска. */
  readonly size = input<SearchFieldSize>('lg');
  /** Загрузка: вместо вариантов выводится статус. */
  readonly loading = input(false, { transform: booleanAttribute });
  /** Сообщение после поиска без совпадений. */
  readonly emptyText = input('Ничего не найдено.');
  /** Сообщение во время загрузки. */
  readonly loadingText = input('Загружаем…');
  /** Выбранный вариант, отличный от текущего текста поиска. */
  readonly selected = output<AutocompleteItem>();

  protected readonly optionTemplate = contentChild('fbOption', { read: TemplateRef });
  protected readonly emptyTemplate = contentChild('fbEmpty', { read: TemplateRef });
  protected readonly loadingTemplate = contentChild('fbLoading', { read: TemplateRef });
  protected readonly footerTemplate = contentChild('fbFooter', { read: TemplateRef });
  protected readonly positions = POSITIONS;
  protected readonly listId = `fb-autocomplete-list-${nextListId++}`;
  protected readonly text = linkedSignal(() => this.query());

  private readonly doc = inject(DOCUMENT);
  private readonly search = viewChild(SearchField);
  private readonly keyManager = new ListKeyManager(this.items, inject(Injector)).withWrap();
  private readonly canEdit = computed(() => !this.disabled() && !this.readonly());
  protected readonly open = linkedSignal({
    source: this.canEdit,
    computation: () => false,
  });
  protected readonly listOpen = computed(
    () => this.open() && !this.loading() && this.items().length > 0,
  );
  private readonly activeIndex = linkedSignal({
    source: () => ({ items: this.items(), text: this.text(), listOpen: this.listOpen() }),
    computation: (): number | null => null,
  });
  protected readonly activeOptionId = computed(() => {
    const index = this.activeIndex();
    return index === null ? undefined : this.optionId(index);
  });

  private onChange: (value: string) => void = () => undefined;
  private onTouched: () => void = () => undefined;

  constructor() {
    super();
    if (this.ngControl) {
      this.ngControl.valueAccessor = this;
    }
    effect(() => this.search()?.setExternalError(this.invalid()));
    afterRenderEffect(() => {
      const activeId = this.activeOptionId();
      if (activeId) {
        this.doc.getElementById(activeId)?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      }
    });
    inject(DestroyRef).onDestroy(() => this.keyManager.destroy());
  }

  /** Фокусирует поле, например из клавиатурного сочетания страницы (ASRCH-23). */
  focus(): void {
    this.search()?.focus();
  }

  protected focusTarget(): HTMLElement | null {
    return this.host.querySelector('input');
  }

  protected optionId(index: number): string {
    return `${this.listId}-option-${index}`;
  }

  protected onFocusIn(): void {
    this.setFocused(true);
    this.openPopup();
  }

  protected onFocusOut(event: FocusEvent): void {
    if (!this.host.contains(event.relatedTarget as Node | null)) {
      this.setFocused(false);
      this.open.set(false);
      this.onTouched();
    }
  }

  protected openPopup(): void {
    if (this.canEdit()) {
      this.open.set(true);
    }
  }

  protected close(): void {
    this.open.set(false);
  }

  protected onTextChange(value: string): void {
    this.updateText(value);
    this.openPopup();
  }

  protected onKeydown(event: KeyboardEvent): void {
    if (event.isComposing || !this.canEdit()) {
      return;
    }
    if (event.key === 'Escape' && this.open()) {
      event.preventDefault();
      event.stopPropagation();
      this.close();
    }
    if (event.target !== this.focusTarget()) {
      return;
    }
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      this.openPopup();
      if (this.listOpen()) {
        event.preventDefault();
        this.keyManager.updateActiveItem(this.activeIndex() ?? -1);
        if (event.key === 'ArrowDown') {
          this.keyManager.setNextItemActive();
        } else {
          this.keyManager.setPreviousItemActive();
        }
        this.activeIndex.set(this.keyManager.activeItem ? this.keyManager.activeItemIndex : null);
      }
    } else if (event.key === 'Enter' && this.listOpen()) {
      const index = this.activeIndex();
      if (index !== null) {
        event.preventDefault();
        this.choose(this.items()[index]);
      }
    }
  }

  protected choose(item: AutocompleteItem): void {
    if (!this.listOpen() || item.disabled) {
      return;
    }
    this.updateText('');
    this.close();
    this.selected.emit(item);
  }

  private updateText(value: string): void {
    this.text.set(value);
    this.query.set(value);
    this.onChange(value);
  }

  writeValue(value: unknown): void {
    this.text.set(typeof value === 'string' ? value : '');
  }

  registerOnChange(fn: (value: string) => void): void {
    this.onChange = fn;
  }

  registerOnTouched(fn: () => void): void {
    this.onTouched = fn;
  }

  setDisabledState(): void {
    // Поле получает состояние disabled от FieldControlBase.
  }
}
