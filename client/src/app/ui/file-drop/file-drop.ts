import { NgTemplateOutlet } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  booleanAttribute,
  computed,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { ControlValueAccessor } from '@angular/forms';
import { Button } from '../button/button';
import { FB_FIELD_CONTROL } from '../form-field/field-control';
import { FieldControlBase } from '../form-field/field-control-base';
import { Icon } from '../icon/icon';
import { Spinner } from '../spinner/spinner';

/**
 * Вид зоны:
 *
 * - `large` — крупная зона: иконка слева, подпись и подсказка, кнопка «Выбрать файл» справа;
 * - `compact` — строка по центру «Перетащите файл сюда или выберите» со ссылкой выбора.
 */
export type FileDropVariant = 'large' | 'compact';

/** Почему файл не принят: `empty` — файл пустой (0 байт), `type` — тип не подходит под `accept`. */
export type FileRejectReason = 'empty' | 'type';

/** Отклонённый файл и причина. */
export interface FileRejection {
  /** Сам файл. */
  file: File;
  /** Причина отказа. */
  reason: FileRejectReason;
}

/**
 * Подходит ли файл под строку `accept` (как у `<input type="file">`): список через запятую
 * из расширений (`.pdf`), MIME-типов (`application/pdf`) и групп (`image/*`). Регистр и пробелы
 * вокруг запятых не важны. Файл подходит, если совпал хотя бы один пункт: расширение ИЛИ тип.
 * Неверные пункты (без точки и без «/») пропускаются, как в браузере. Если верных пунктов
 * нет — подходит любой файл.
 */
export function matchesAccept(file: File, accept: string): boolean {
  const tokens = accept
    .split(',')
    .map((t) => t.trim().toLowerCase())
    .filter((t) => (t.startsWith('.') ? t.length > 1 : /^[^/\s]+\/[^/\s]+$/.test(t)));
  if (!tokens.length) return true;
  const name = file.name.toLowerCase();
  const type = (file.type || '').toLowerCase();
  return tokens.some((token) => {
    if (token.startsWith('.')) return name.endsWith(token);
    if (token.endsWith('/*')) return type !== '' && type.startsWith(token.slice(0, -1));
    return type === token;
  });
}

/** Причина отказа или `null`, если файл принят. Сначала пустой файл, потом тип. */
export function fileProblem(file: File, accept: string): FileRejectReason | null {
  if (file.size === 0) return 'empty';
  if (!matchesAccept(file, accept)) return 'type';
  return null;
}

/** Тащат ли файлы (а не текст или ссылку) — IMPZONE-04. */
function dragHasFiles(event: DragEvent): boolean {
  return Array.from(event.dataTransfer?.types ?? []).includes('Files');
}

function capitalize(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

const PICK_TEXT: Record<FileDropVariant, string> = {
  large: 'Выбрать файл',
  compact: 'выберите',
};

const REPICK_TEXT: Record<FileDropVariant, string> = {
  large: 'Выбрать другой файл',
  compact: 'выбрать другой',
};

let nextId = 0;

/**
 * Зона файла: файл перетаскивают на зону или выбирают кнопкой (ссылкой) выбора.
 *
 * Вся зона — не кнопка: нажимается только кнопка выбора, остальное принимает перетаскивание.
 * Кнопка одна во всех состояниях, поэтому фокус с неё не пропадает. Зона проверяет пустой файл
 * и тип (`accept`). Прошедшие проверку файлы уходят в `filesSelected`, не прошедшие —
 * в `filesRejected`, а в зоне видна ошибка.
 *
 * Работает с Reactive Forms и `[(ngModel)]`: значение — массив принятых файлов.
 * Отказ значение не меняет.
 *
 * **В обёртке поля.** Зона — поле `fb-form-field`: предоставляет `FB_FIELD_CONTROL`
 * (наследник `FieldControlBase`). Элемент ввода для обёртки — кнопка выбора, а не скрытое поле
 * файла: на кнопке `id` (на него указывает `<label for>` обёртки), `aria-describedby`
 * (свои описания зоны + подсказка и ошибка обёртки) и `aria-invalid`. Клик по рамке обёртки
 * ставит фокус на кнопку, `focused` — фокус кнопки. Звёздочку даёт `Validators.required`
 * или вход `required` (`aria-required` у кнопки не ставится: роль `button` его не допускает).
 * Ошибка контрола видна под обёрткой после `touched`; `touched` ставится при выборе или броске
 * файла и при уходе фокуса с кнопки.
 *
 * ```html
 * <fb-form-field label="Документ" hint="PDF до 10 МБ" [errorMessages]="{ required: 'Выберите файл' }">
 *   <fb-file-drop variant="compact" accept=".pdf" formControlName="document" />
 * </fb-form-field>
 * ```
 *
 * Подпись обёртки становится именем кнопки. Без обёртки кнопку связывают с подписью страницы
 * через `ariaLabelledby` или `ariaLabel`.
 *
 * Входы базы поля: `id` (кнопки выбора), `disabled`, `required`, `aria-describedby` (свои `id`
 * описаний для кнопки). `disabled` с контролом не используется — решает `control.disabled`.
 *
 * Требования: `requirements/components/excel-import-zone.md` (IMPZONE-01 — 06, 17, 19,
 * 21 — 25, 27), `requirements/components/layout-upload.md`, `requirements/rules/layouts.md`.
 */
@Component({
  selector: 'fb-file-drop',
  imports: [NgTemplateOutlet, Button, Icon, Spinner],
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [{ provide: FB_FIELD_CONTROL, useExisting: FileDrop }],
  host: {
    role: 'group',
    // id и aria-describedby получает кнопка выбора; на хосте снимаем, чтобы id не повторялся.
    '[attr.id]': 'null',
    '[attr.aria-describedby]': 'null',
    '[class]': 'classes()',
    '[attr.aria-label]': 'groupLabel()',
    '[attr.aria-disabled]': 'disabled() ? "true" : null',
    '(dragenter)': 'onDragEnter($event)',
    '(dragover)': 'onDragOver($event)',
    '(dragleave)': 'onDragLeave($event)',
    '(drop)': 'onDrop($event)',
  },
  templateUrl: './file-drop.html',
  styleUrl: './file-drop.scss',
})
export class FileDrop extends FieldControlBase implements ControlValueAccessor {
  /** Вид: `large` (с иконкой и кнопкой) или `compact` (строка со ссылкой «выберите»). */
  readonly variant = input<FileDropVariant>('large');
  /**
   * Какие файлы принимать — как атрибут `accept` у `<input type="file">`: расширения и MIME-типы
   * через запятую, например `.pdf,application/pdf` или `image/*`. Фильтр стоит и в системном окне,
   * и в проверке после выбора (окно можно обойти, IMPZONE-02).
   *
   * Файл проходит, если совпало расширение ИЛИ MIME-тип (тип браузер берёт из расширения и может
   * его не знать). Для строгой проверки по расширению передавайте только расширения: `.pdf`.
   * Неверные пункты (без точки и без «/») пропускаются, как в браузере. Пусто — любой файл.
   */
  readonly accept = input<string>('');
  /**
   * Можно выбрать несколько файлов. Выключено — из нескольких брошенных берётся первый,
   * остальные молча отбрасываются (IMPZONE-06).
   */
  readonly multiple = input(false, { transform: booleanAttribute });
  // Вход `disabled` — из FieldControlBase (сигнал `disabled()` учитывает и контрол):
  // выключена — бледная (`--disabled-opacity`), кнопка не нажимается, брошенный файл не принимается.
  /**
   * Файл загружается или обрабатывается: вместо иконки кружок, вместо текста `loadingText`.
   * Кнопка выбора остаётся в фокусе и не бледнеет, но не нажимается (`aria-busy` у кнопки).
   * Брошенный файл не принимается.
   */
  readonly loading = input(false, { transform: booleanAttribute });

  /**
   * Главная подпись. В `large` — жирная («Документы»), в `compact` — начало строки («Заменить»).
   * После неё ставится двоеточие. Пусто — подписи нет. Она же — имя группы для диктора.
   */
  readonly label = input<string>('');
  /** Подсказка про перетаскивание. В `large` на сенсорном экране скрыта (IMPZONE-24). */
  readonly dropHint = input<string>('перетащите файл сюда');
  /** Связка между подсказкой и ссылкой выбора в `compact`: «перетащите файл сюда или выберите». */
  readonly orText = input<string>('или');
  /** Подпись кнопки выбора. Пусто — по умолчанию: `large` — «Выбрать файл», `compact` — «выберите». */
  readonly pickText = input<string | undefined>(undefined);
  /**
   * Подпись кнопки выбора, когда файл уже выбран. Пусто — по умолчанию: `large` —
   * «Выбрать другой файл», `compact` — «выбрать другой» (IMPZONE-17).
   */
  readonly repickText = input<string | undefined>(undefined);
  /** Жирное начало текста в состоянии «файл выбран», перед именем файла. */
  readonly chosenLabel = input<string>('Файл выбран:');
  /**
   * Текст вместо имени файла в состоянии «файл выбран», например «отчёт.pdf · 2 страницы».
   * `null` — имя принятого файла (несколько — через запятую).
   */
  readonly fileName = input<string | null>(null);
  /**
   * Переходить в «файл выбран» сразу после выбора. Выключено — состояние включает только
   * `fileName` извне, например после того, как страница проверила файл (IMPZONE-16).
   */
  readonly autoChosen = input(true, { transform: booleanAttribute });
  /** Текст на время загрузки. */
  readonly loadingText = input<string>('Загрузка…');
  /** Ошибка «чужой тип файла». */
  readonly typeErrorText = input<string>('Этот тип файла не подходит');
  /** Ошибка «пустой файл». */
  readonly emptyErrorText = input<string>('Файл пустой');
  /**
   * Ошибка извне (например, файл не прочитался). Пока задана, показывается вместо ошибок
   * проверки. Пусто — ошибки извне нет.
   */
  readonly error = input<string>('');
  /** Имя кнопки выбора для диктора вместо её подписи. Пусто — подпись кнопки. */
  readonly ariaLabel = input<string>('');
  /** `id` элементов страницы, которые называют кнопку выбора (например, подпись поля). */
  readonly ariaLabelledby = input<string>('');

  /** Файлы, прошедшие проверку. Пустой список не отправляется. */
  readonly filesSelected = output<File[]>();
  /** Файлы, не прошедшие проверку, с причиной. */
  readonly filesRejected = output<FileRejection[]>();

  protected readonly textId = `fb-file-drop-${++nextId}-text`;
  protected readonly errorId = `fb-file-drop-${nextId}-error`;

  private readonly fileInput = viewChild.required<ElementRef<HTMLInputElement>>('fileInput');

  /** Над зоной тащат файл. */
  private readonly over = signal(false);
  /** Принятые файлы. */
  private readonly chosen = signal<File[]>([]);
  /** Ошибка последней проверки. */
  private readonly checkError = signal('');
  /**
   * Номер показа ошибки. Меняется при каждом отказе: абзац ошибки создаётся заново, и диктор
   * объявляет даже ту же самую ошибку повторно.
   */
  protected readonly errorKey = signal(0);
  /**
   * Счётчик входов перетаскивания: `dragenter`/`dragleave` срабатывают и на вложенных
   * элементах. Подсветка снимается, только когда курсор ушёл из зоны целиком (IMPZONE-05).
   */
  private dragDepth = 0;

  private onChange: (value: File[]) => void = () => undefined;
  private onTouchedFn: () => void = () => undefined;

  protected readonly inactive = computed(() => this.disabled() || this.loading());
  protected readonly isLarge = computed(() => this.variant() === 'large');
  protected readonly isOver = computed(() => this.over() && !this.inactive());

  /** Имя выбранного файла (или текст извне). Пусто — файла нет. */
  protected readonly chosenText = computed(() => {
    const external = this.fileName();
    if (external !== null) return external;
    if (!this.autoChosen()) return '';
    return this.chosen()
      .map((f) => f.name)
      .join(', ');
  });

  protected readonly errorText = computed(() => this.error() || this.checkError());

  /** Показывать «файл выбран»: файл есть и нет ошибки. Ошибка побеждает. */
  protected readonly showChosen = computed(() => !!this.chosenText() && !this.errorText());

  protected readonly pickLabel = computed(() =>
    this.chosenText()
      ? this.repickText() || REPICK_TEXT[this.variant()]
      : this.pickText() || PICK_TEXT[this.variant()],
  );

  /** Подсказка без подписи начинается с заглавной: «Перетащите файл сюда». */
  protected readonly hintText = computed(() =>
    this.label() ? this.dropHint() : capitalize(this.dropHint()),
  );

  /** Имя группы — подпись, без неё — подсказка. Не зависит от того, что видно на экране. */
  protected readonly groupLabel = computed(() => this.label() || this.hintText());

  /**
   * Описание кнопки в `large`: абзац текста, если в нём есть что-то кроме подсказки
   * (на сенсорном экране она скрыта, абзац был бы пустым). В `compact` кнопка внутри абзаца.
   */
  protected readonly buttonDescribedBy = computed(() => {
    const ids: string[] = [];
    if (this.isLarge() && (this.label() || this.showChosen() || this.loading())) {
      ids.push(this.textId);
    }
    if (this.errorText()) ids.push(this.errorId);
    // Свои `id` (вход aria-describedby) и подсказка с ошибкой обёртки — из базы поля.
    for (const id of (this.describedBy() ?? '').split(' ').filter(Boolean)) {
      if (!ids.includes(id)) ids.push(id);
    }
    return ids.length ? ids.join(' ') : null;
  });

  /** С ошибкой: ошибка контрола (после touched), ошибка обёртки или своя ошибка зоны. */
  override readonly invalid = computed(
    () => this.externalError() || this.errors() !== null || !!this.errorText(),
  );

  constructor() {
    super();
    // Значение ведёт сама зона: она — ControlValueAccessor контрола на своём хосте.
    if (this.ngControl) this.ngControl.valueAccessor = this;
  }

  /** Фокус по клику по рамке обёртки — на кнопку выбора. */
  protected focusTarget(): HTMLElement | null {
    return this.host.querySelector<HTMLElement>('.fb-file-drop__pick');
  }

  protected onPickFocus(): void {
    this.setFocused(true);
  }

  protected readonly classes = computed(() =>
    [
      'fb-file-drop',
      `fb-file-drop--${this.variant()}`,
      this.isOver() ? 'fb-file-drop--over' : '',
      this.showChosen() ? 'fb-file-drop--chosen' : '',
      this.errorText() ? 'fb-file-drop--error' : '',
      this.disabled() ? 'fb-file-drop--disabled' : '',
      this.loading() ? 'fb-file-drop--loading' : '',
    ]
      .filter(Boolean)
      .join(' '),
  );

  /** Открыть системное окно выбора файла (IMPZONE-01, IMPZONE-21). */
  protected open(): void {
    if (this.inactive()) return;
    this.fileInput().nativeElement.click();
  }

  protected onPickBlur(): void {
    this.setFocused(false);
    this.onTouchedFn();
  }

  protected onInputChange(): void {
    const el = this.fileInput().nativeElement;
    const files = Array.from(el.files ?? []);
    // IMPZONE-03: поле очищается, чтобы тот же файл можно было выбрать снова.
    el.value = '';
    this.take(files);
  }

  protected onDragEnter(event: DragEvent): void {
    if (!dragHasFiles(event)) return;
    event.preventDefault();
    this.dragDepth++;
    this.over.set(true);
  }

  protected onDragOver(event: DragEvent): void {
    if (!dragHasFiles(event)) return;
    // Без preventDefault браузер не разрешит бросить файл и откроет его сам.
    event.preventDefault();
    if (event.dataTransfer) event.dataTransfer.dropEffect = this.inactive() ? 'none' : 'copy';
    // dragover идёт непрерывно, пока файл над зоной: восстанавливает подсветку после сброса.
    if (!this.over()) {
      this.dragDepth = Math.max(this.dragDepth, 1);
      this.over.set(true);
    }
  }

  protected onDragLeave(event: DragEvent): void {
    if (!dragHasFiles(event)) return;
    const to = event.relatedTarget as Node | null;
    // Esc или уход за окно: relatedTarget пуст или вне зоны — снимаем подсветку целиком,
    // иначе счётчик застрянет, если курсор был над вложенным элементом.
    if (!to || !this.host.contains(to)) {
      this.dragDepth = 0;
      this.over.set(false);
      return;
    }
    this.dragDepth = Math.max(0, this.dragDepth - 1);
    if (this.dragDepth === 0) this.over.set(false);
  }

  protected onDrop(event: DragEvent): void {
    if (!dragHasFiles(event)) return;
    event.preventDefault();
    this.dragDepth = 0;
    this.over.set(false);
    if (this.inactive()) return;
    this.take(Array.from(event.dataTransfer?.files ?? []));
  }

  private take(files: File[]): void {
    const list = this.multiple() ? files : files.slice(0, 1);
    if (!list.length) return;
    this.onTouchedFn();

    const accepted: File[] = [];
    const rejected: FileRejection[] = [];
    for (const file of list) {
      const reason = fileProblem(file, this.accept());
      if (reason) rejected.push({ file, reason });
      else accepted.push(file);
    }

    const first = rejected[0];
    if (first) {
      this.checkError.set(first.reason === 'type' ? this.typeErrorText() : this.emptyErrorText());
      this.errorKey.update((k) => k + 1);
    } else {
      this.checkError.set('');
    }
    if (accepted.length) {
      this.chosen.set(accepted);
      this.onChange(accepted);
      this.filesSelected.emit(accepted);
    }
    if (rejected.length) this.filesRejected.emit(rejected);
  }

  // ControlValueAccessor
  writeValue(value: File[] | File | null | undefined): void {
    this.chosen.set(value ? (Array.isArray(value) ? value : [value]) : []);
    this.checkError.set('');
  }

  registerOnChange(fn: (value: File[]) => void): void {
    this.onChange = fn;
  }

  registerOnTouched(fn: () => void): void {
    this.onTouchedFn = fn;
  }

  /** Выключение контролом читает база поля из `control.disabled`. */
  setDisabledState(): void {
    // Ничего: сигнал `disabled()` уже следит за контролом.
  }
}
