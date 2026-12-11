import { NgTemplateOutlet } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  Directive,
  ElementRef,
  TemplateRef,
  booleanAttribute,
  computed,
  contentChild,
  forwardRef,
  inject,
  input,
  linkedSignal,
  model,
  output,
  signal,
} from '@angular/core';
import { ControlValueAccessor, NG_VALUE_ACCESSOR } from '@angular/forms';

/**
 * Вариант выбора.
 *
 * - `value` — значение, которое уходит в форму и в `value`;
 * - `label` — подпись на пилюле или плитке;
 * - `description` — вторая строка мелким шрифтом под подписью (необязательно);
 * - `disabled` — вариант бледный, выбрать нельзя, стрелки его пропускают.
 */
export interface ChoiceOption<T = string> {
  readonly value: T;
  readonly label: string;
  readonly description?: string;
  readonly disabled?: boolean;
}

/**
 * Вид вариантов. Названия — по виду, не по месту на сайте.
 *
 * - `tile` — плитки равной ширины в один ряд, радиус 12 px, мелкий кегль, текст по центру
 *   (на сайте — `.urgency`). До 720 px — столбиком на всю ширину;
 * - `pill` — пилюли по ширине текста с переносом, полужирная подпись (на сайте —
 *   `.company-switch`). До 720 px — две равные колонки, нечётная последняя на всю строку;
 *   до 420 px — одна колонка.
 */
export type ChoiceGroupAppearance = 'tile' | 'pill';

/**
 * Плотность ряда:
 * - `default` — промежуток 12 px у пилюль и 8 px у плиток; на телефоне — колонки (см. вид).
 *   На сайте — `.company-switch` и `.urgency`;
 * - `compact` — промежуток 8 px; на телефоне ряд просто переносится, без колонок; выбранный
 *   выключенный вариант не бледнеет, чтобы зафиксированный выбор читался. На сайте —
 *   `.article-company-option` (style.css, строки 406 и 414).
 */
export type ChoiceGroupDensity = 'default' | 'compact';

/** Сравнение значений: совпадает ли значение варианта с выбранным. */
export type ChoiceCompare<T> = (a: T, b: T) => boolean;

/** Что получает свой шаблон варианта: сам вариант, выбран ли он и выключен ли. */
export interface ChoiceOptionContext<T = string> {
  readonly $implicit: ChoiceOption<T>;
  readonly checked: boolean;
  readonly disabled: boolean;
}

/**
 * Свой шаблон содержимого варианта вместо подписи и второй строки:
 *
 * ```html
 * <fb-choice-group label="Группа" [options]="options">
 *   <ng-template fbChoiceOption let-option let-checked="checked">…</ng-template>
 * </fb-choice-group>
 * ```
 *
 * Рамку, фон, выбор и клавиатуру по-прежнему даёт группа.
 */
@Directive({ selector: 'ng-template[fbChoiceOption]' })
export class ChoiceOptionTemplate<T = string> {
  readonly template = inject<TemplateRef<ChoiceOptionContext<T>>>(TemplateRef);

  /** Типы `let-option` и `let-checked` в шаблоне. Параметры нужны Angular только по сигнатуре. */
  /* eslint-disable @typescript-eslint/no-unused-vars */
  static ngTemplateContextGuard<T>(
    _dir: ChoiceOptionTemplate<T>,
    ctx: unknown,
  ): ctx is ChoiceOptionContext<T> {
    return true;
  }
  /* eslint-enable @typescript-eslint/no-unused-vars */
}

let nextId = 0;

const SAME: ChoiceCompare<unknown> = (a, b) => a === b;

/**
 * Выбор одного варианта из нескольких: ряд пилюль или плиток-радиокнопок.
 *
 * ```html
 * <fb-choice-group label="Группа" [options]="options" [formControl]="control" />
 * ```
 *
 * Внутри — родные `input type="radio"` с общим `name`, кружки скрыты, видна только пилюля.
 * Поэтому доступность и клавиатура — как у обычных радиокнопок: Tab входит в группу один раз
 * (на выбранный вариант, а если выбора нет — на первый), стрелки переключают выбор по кругу
 * и пропускают выключенные, пробел выбирает. Enter не выбирает, а отправляет форму —
 * как у родных радиокнопок.
 *
 * Значение — через Reactive Forms, `[(ngModel)]` или `[(value)]`. Значение, записанное формой,
 * в `valueChange` не уходит. Если форма сразу вернула прежнее значение, отмеченным остаётся оно.
 *
 * Требования: `urgency-picker.md` (URG-01, 10–13 — вид и выбор), `company-switch.md`
 * (COMP-02, 05, 08, 10–12 — вид и выбор).
 */
@Component({
  selector: 'fb-choice-group',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [NgTemplateOutlet],
  providers: [
    { provide: NG_VALUE_ACCESSOR, useExisting: forwardRef(() => ChoiceGroup), multi: true },
  ],
  host: {
    '[class]': 'classes()',
  },
  templateUrl: './choice-group.html',
  styleUrl: './choice-group.scss',
})
export class ChoiceGroup<T = string> implements ControlValueAccessor {
  /** Варианты в порядке показа. Пустой массив — ни одного варианта и нет роли `radiogroup`. */
  readonly options = input<readonly ChoiceOption<T>[]>([]);
  /**
   * Выбранное значение; `null` — ничего не выбрано. Двусторонняя привязка `[(value)]`:
   * `valueChange` приходит только на выбор пользователя.
   */
  readonly value = model<T | null>(null);
  /**
   * Подпись группы. Её читает экранный диктор при входе в группу
   * (`role="radiogroup"` + `aria-labelledby`). Обязательна.
   */
  readonly label = input.required<string>();
  /** Спрятать подпись с экрана, оставив её для диктора: когда рядом уже есть такой заголовок. */
  readonly labelHidden = input(false, { transform: booleanAttribute });
  /** Вид вариантов: плитки или пилюли. */
  readonly appearance = input<ChoiceGroupAppearance>('pill');
  /** Плотность ряда: обычная или компактная. */
  readonly density = input<ChoiceGroupDensity>('default');
  /** Выключить всю группу: все варианты бледные, в порядок Tab не входят (URG-04, URG-12). */
  readonly disabled = input(false, { transform: booleanAttribute });
  /**
   * Имя радиокнопок (`name`). Если не задано — уникальное для каждой группы.
   * Задавайте, только если группа отправляется родной HTML-формой.
   */
  readonly name = input<string | undefined>(undefined);
  /**
   * `id` пояснения под группой (например, почему часть вариантов выключена). Попадает
   * в `aria-describedby` группы, чтобы диктор прочёл пояснение.
   */
  readonly describedBy = input<string | undefined>(undefined);
  /**
   * Как сравнивать значение варианта с выбранным. По умолчанию — `===`. Нужно, когда значения —
   * объекты, которые приходят заново (например, сравнивать по `id`).
   */
  readonly compareWith = input<ChoiceCompare<T>>(SAME);

  /**
   * Вариант нажат или выбран: клик, касание, пробел, стрелка. Приходит и при повторном нажатии
   * на уже выбранный вариант — тогда `valueChange` нет. Нужен, когда само нажатие что-то
   * значит (COMP-05: страница решает, что делать). Для значения используйте `value` или форму.
   */
  readonly optionActivate = output<T>();

  protected readonly optionTemplate = contentChild(ChoiceOptionTemplate<T>);

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly id = `fb-choice-group-${nextId++}`;
  protected readonly labelId = `${this.id}-label`;
  protected readonly groupName = computed(() => this.name() || this.id);

  /**
   * Значение на экране. Следует за `value`, а форма пишет сюда напрямую (writeValue),
   * чтобы её запись не уходила наружу через `valueChange`.
   */
  private readonly current = linkedSignal<T | null>(() => this.value());

  /** Выключено формой (`FormControl.disable()`). */
  private readonly formDisabled = signal(false);
  protected readonly isDisabled = computed(() => this.disabled() || this.formDisabled());

  protected readonly classes = computed(
    () =>
      `fb-choice-group fb-choice-group--${this.appearance()} fb-choice-group--${this.density()}`,
  );

  private onChange: (value: T | null) => void = () => undefined;
  private onTouched: () => void = () => undefined;

  protected isChecked(option: ChoiceOption<T>): boolean {
    const current = this.current();
    return current !== null && this.compareWith()(option.value, current);
  }

  protected isOptionDisabled(option: ChoiceOption<T>): boolean {
    return this.isDisabled() || !!option.disabled;
  }

  /**
   * Клик по радиокнопке. У уже отмеченной браузер не шлёт `change`, поэтому повторное нажатие
   * ловим здесь: `click` приходит раньше `change`, и выбор в этот момент ещё прежний.
   */
  protected onClick(option: ChoiceOption<T>): void {
    if (this.isChecked(option) && !this.isOptionDisabled(option)) {
      this.optionActivate.emit(option.value);
    }
  }

  /** Выбор от пользователя: событие `change` радиокнопки (клик, пробел, стрелка). */
  protected select(option: ChoiceOption<T>): void {
    if (this.isOptionDisabled(option)) {
      return;
    }
    if (!this.isChecked(option)) {
      this.current.set(option.value);
      this.value.set(option.value);
      this.onChange(option.value);
    }
    this.optionActivate.emit(option.value);
    this.syncInputs();
  }

  /**
   * Форма могла тут же вернуть прежнее значение (writeValue внутри onChange). Привязка
   * `[checked]` тогда не изменилась и не перерисуется, а браузер уже отметил новый вариант —
   * сверяем отметки с значением вручную.
   */
  private syncInputs(): void {
    const inputs = this.host.querySelectorAll<HTMLInputElement>('.fb-choice-group__input');
    this.options().forEach((option, i) => {
      const input = inputs.item(i);
      const checked = this.isChecked(option);
      if (input && input.checked !== checked) {
        input.checked = checked;
      }
    });
  }

  /** «Тронуто» для формы — когда фокус ушёл из группы, а не при переходе между вариантами. */
  protected onFocusOut(event: FocusEvent): void {
    const group = event.currentTarget as HTMLElement;
    if (!group.contains(event.relatedTarget as Node | null)) {
      this.onTouched();
    }
  }

  writeValue(value: T | null): void {
    this.current.set(value ?? null);
  }

  registerOnChange(fn: (value: T | null) => void): void {
    this.onChange = fn;
  }

  registerOnTouched(fn: () => void): void {
    this.onTouched = fn;
  }

  setDisabledState(isDisabled: boolean): void {
    this.formDisabled.set(isDisabled);
  }
}
