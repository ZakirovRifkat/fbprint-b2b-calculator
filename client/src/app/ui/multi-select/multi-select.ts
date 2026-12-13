import { NgTemplateOutlet } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  TemplateRef,
  afterRenderEffect,
  computed,
  contentChild,
  inject,
  input,
  signal,
  viewChild,
} from '@angular/core';
import { ControlValueAccessor } from '@angular/forms';
import { TuiDropdown } from '@taiga-ui/core';
import { Checkbox } from '../checkbox/checkbox';
import { FB_FIELD_CONTROL } from '../form-field/field-control';
import { FieldControlBase } from '../form-field/field-control-base';
import { FormField } from '../form-field/form-field';
import { Icon } from '../icon/icon';

/** Вариант множественного выбора с уникальным ключом. */
export interface MultiSelectOption {
  readonly value: string;
  readonly label: string;
  readonly disabled?: boolean;
}

/** Выбранные и все доступные варианты для формирования подписи кнопки. */
export interface MultiSelectSummaryContext {
  readonly selected: readonly MultiSelectOption[];
  readonly options: readonly MultiSelectOption[];
}

/** Поле с флажками и выбором всех доступных вариантов. Значение формы — массив ключей. */
@Component({
  selector: 'fb-multi-select',
  imports: [NgTemplateOutlet, TuiDropdown, Checkbox, Icon],
  providers: [{ provide: FB_FIELD_CONTROL, useExisting: MultiSelect }],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './multi-select.html',
  styleUrl: './multi-select.scss',
  host: {
    class: 'fb-field-taiga',
    '[attr.id]': 'null',
    '[attr.aria-describedby]': 'null',
  },
})
export class MultiSelect extends FieldControlBase implements ControlValueAccessor {
  /** Список вариантов в порядке показа. */
  readonly options = input<readonly MultiSelectOption[]>([]);
  /** Подпись кнопки, когда ни один вариант не выбран. */
  readonly placeholder = input('Выберите варианты');
  /** Доступное имя кнопки. В обёртке можно оставить пустым и использовать подпись поля. */
  readonly ariaLabel = input<string>();
  /** Форматтер подписи кнопки. По умолчанию показывается число выбранных вариантов. */
  readonly formatSummary = input<(context: MultiSelectSummaryContext) => string>();
  /** Шаблон строки `#fbOption let-option` добавляет к названию подробности без интерактивных элементов. */
  protected readonly optionTemplate = contentChild('fbOption', { read: TemplateRef });

  protected readonly inField = inject(FormField, { optional: true }) !== null;
  protected readonly requirementId = computed(() => `${this.id()}-required`);
  protected readonly nativeDescription = computed(() => {
    const ids = [this.describedBy()];
    if (this.required() && !this.disabled() && !this.readonly()) {
      ids.push(this.requirementId());
    }
    return ids.filter(Boolean).join(' ') || null;
  });
  protected readonly selected = signal<readonly string[]>([]);
  protected readonly open = signal(false);
  protected readonly selectedSet = computed(() => new Set(this.selected()));
  protected readonly available = computed(() =>
    this.options().filter((option) => !option.disabled),
  );
  protected readonly allSelected = computed(
    () =>
      this.available().length > 0 &&
      this.available().every((option) => this.selectedSet().has(option.value)),
  );
  protected readonly partlySelected = computed(
    () =>
      !this.allSelected() &&
      this.available().some((option) => this.selectedSet().has(option.value)),
  );
  protected readonly summary = computed(() => {
    const options = this.options();
    const selected = options.filter((option) => this.selectedSet().has(option.value));
    return (
      this.formatSummary()?.({ selected, options }) ??
      (selected.length ? `Выбрано: ${selected.length}` : this.placeholder())
    );
  });
  protected readonly editable = computed(
    () => !this.disabled() && !this.readonly() && this.options().length > 0,
  );

  private change: (value: readonly string[]) => void = () => undefined;
  private touch: () => void = () => undefined;
  private readonly choices = viewChild<ElementRef<HTMLElement>>('choices');
  private readonly trigger = viewChild<ElementRef<HTMLButtonElement>>('trigger');

  constructor() {
    super();
    if (this.ngControl) {
      this.ngControl.valueAccessor = this;
    }
    afterRenderEffect(() => {
      this.open();
      // В портале группа флажков. aria-haspopup не поддерживает роль group.
      this.trigger()?.nativeElement.removeAttribute('aria-haspopup');
    });
  }

  writeValue(value: readonly string[] | null): void {
    this.selected.set(value ?? []);
  }

  registerOnChange(callback: (value: readonly string[]) => void): void {
    this.change = callback;
  }

  registerOnTouched(callback: () => void): void {
    this.touch = callback;
  }

  setDisabledState(disabled: boolean): void {
    if (disabled) {
      this.open.set(false);
    }
  }

  protected focusTarget(): HTMLElement | null {
    return this.host.querySelector('button');
  }

  protected toggle(option: MultiSelectOption, checked: boolean): void {
    if (this.editable() && !option.disabled) {
      this.commit(
        checked
          ? [...this.selected(), option.value]
          : this.selected().filter((value) => value !== option.value),
      );
    }
  }

  protected toggleAll(): void {
    const available = new Set(this.available().map((option) => option.value));
    const preserved = this.selected().filter((value) => !available.has(value));
    if (this.editable() && available.size) {
      this.commit(this.allSelected() ? preserved : [...preserved, ...available]);
    }
  }

  protected setOpen(open: boolean): void {
    this.open.set(open);
    if (!open) {
      this.touch();
    }
  }

  protected blur(): void {
    this.setFocused(false);
    if (!this.open()) {
      this.touch();
    }
  }

  protected focusTrigger(): void {
    this.setFocused(true);
  }

  protected closeOnEscape(event: Event): void {
    if (this.open()) {
      event.preventDefault();
      event.stopPropagation();
      this.focusTarget()?.focus();
      this.setOpen(false);
    }
  }

  protected enterOptions(event: Event): void {
    const key = event as KeyboardEvent;
    const first = this.choices()?.nativeElement.querySelector<HTMLInputElement>('input:enabled');
    if (this.open() && !key.shiftKey && first) {
      key.preventDefault();
      first.focus();
    }
  }

  protected moveInOptions(event: Event): void {
    const key = event as KeyboardEvent;
    const inputs = Array.from(
      this.choices()?.nativeElement.querySelectorAll<HTMLInputElement>('input:enabled') ?? [],
    );
    event.stopPropagation();
    if (key.shiftKey && key.target === inputs[0]) {
      key.preventDefault();
      this.focusTarget()?.focus();
    } else if (!key.shiftKey && key.target === inputs.at(-1)) {
      this.focusTarget()?.focus();
      this.setOpen(false);
    }
  }

  private commit(values: readonly string[]): void {
    this.selected.set(values);
    this.change(values);
  }
}
