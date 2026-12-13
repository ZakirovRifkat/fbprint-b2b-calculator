import { ChangeDetectionStrategy, Component, computed, input, viewChild } from '@angular/core';
import { ReactiveFormsModule } from '@angular/forms';
import { TuiDataList } from '@taiga-ui/core';
import { TuiDropdownOpen } from '@taiga-ui/core/portals/dropdown';
import { TuiSelect } from '@taiga-ui/kit';
import { FB_FIELD_CONTROL } from '../form-field/field-control';
import { TaigaFieldControl } from '../form-field/taiga-field-control';

/** Значение варианта. В форме `null` означает пустой выбор. */
export type SelectValue = string | number;

/** Вариант списка. Значение должно быть уникальным во всём поле. */
export interface SelectOption {
  readonly value: SelectValue;
  readonly label: string;
  readonly disabled?: boolean;
}

/** Группа с общей подписью над вариантами. */
export interface SelectGroup {
  readonly label: string;
  readonly options: readonly SelectOption[];
}

/**
 * Поле выбора одного варианта. Поддерживает плоский список и группы. В Reactive Forms и
 * `[(ngModel)]` значение поля — ключ варианта либо `null`.
 *
 * Ставится внутрь `fb-form-field` для подписи, подсказки и ошибки (FIELD-01, FIELD-31).
 * Вариант очистки явно задаётся через `emptyLabel` (CDLG-35, CDLG-36).
 */
@Component({
  selector: 'fb-select',
  imports: [ReactiveFormsModule, TuiDataList, TuiSelect],
  providers: [{ provide: FB_FIELD_CONTROL, useExisting: Select }],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './select.html',
  styleUrl: './select.scss',
})
export class Select extends TaigaFieldControl {
  /** Варианты без группы, в порядке показа после пустого варианта. */
  readonly options = input<readonly SelectOption[]>([]);

  /** Группы вариантов в порядке показа после вариантов без группы. */
  readonly groups = input<readonly SelectGroup[]>([]);

  /** Подсказка, пока выбранного значения нет. */
  readonly placeholder = input('Выберите вариант');

  /** Подпись варианта, сбрасывающего поле в `null`. По умолчанию такого варианта нет. */
  readonly emptyLabel = input<string | null>(null);

  /** Подсказка вместо обычной, когда доступный список пуст. */
  readonly noOptionsLabel = input('Нет вариантов');

  /** Название поля для диктора, когда поле используется без подписи обёртки. */
  readonly ariaLabel = input<string | null>(null);

  protected readonly visibleGroups = computed(() =>
    this.groups().filter((group) => group.options.length > 0),
  );

  private readonly labels = computed(() => {
    const all = [...this.options(), ...this.visibleGroups().flatMap((group) => group.options)];
    return new Map(all.map((option) => [option.value, option.label]));
  });

  protected readonly hasOptions = computed(() => this.labels().size > 0 || !!this.emptyLabel());
  private readonly dropdown = viewChild('textfield', { read: TuiDropdownOpen });

  protected closeOnEscape(event: Event, field: HTMLInputElement): void {
    const dropdown = this.dropdown();
    if (dropdown?.open()) {
      event.preventDefault();
      event.stopPropagation();
      field.focus();
      dropdown.toggle(false);
    }
  }

  // Если список изменился, не теряем ранее сохранённый ключ (CDLG-36).
  protected readonly stringify = (value: SelectValue) => this.labels().get(value) ?? String(value);
}
