import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  OnChanges,
  SimpleChanges,
  afterRenderEffect,
  computed,
  input,
  model,
  output,
  viewChild,
} from '@angular/core';
import { TuiDataList, TuiDropdown } from '@taiga-ui/core';
import { Icon } from '../icon/icon';

/** Пункт меню: видимая подпись и адрес ссылки, уникальный для этого меню. */
export interface MenuLink {
  readonly label: string;
  readonly href: string;
}

/** Выбранная ссылка и исходное событие. Страница может обработать переход через маршрутизатор. */
export interface MenuSelection {
  readonly link: MenuLink;
  readonly event: MouseEvent;
}

/**
 * Кнопка-пилюля со списком ссылок. Если текущая страница есть в списке, кнопку и её ссылку
 * выделяем. При смене текущего адреса меню закрывается (TABS-07a–c, TABS-16, TABS-19).
 */
@Component({
  selector: 'fb-menu',
  imports: [Icon, TuiDataList, TuiDropdown],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './menu.html',
  styleUrl: './menu.scss',
  host: { '[hidden]': '!items().length' },
})
export class Menu implements OnChanges {
  /** Подпись кнопки и группы ссылок. */
  readonly menuLabel = input.required<string>();
  /** Ссылки в порядке показа. При пустом списке кнопки нет. */
  readonly items = input.required<readonly MenuLink[]>();
  /** Адрес открытой страницы или `null`, если ни одна из ссылок не активна. */
  readonly currentHref = input<string | null>(null);
  /** Открыто ли меню. Двусторонняя привязка позволяет закрыть его со страницы. */
  readonly open = model(false);
  /** Нажатие на ссылку, в том числе повторно на текущую. */
  readonly selected = output<MenuSelection>();

  private readonly trigger = viewChild<ElementRef<HTMLButtonElement>>('trigger');
  private readonly panel = viewChild('panel', { read: ElementRef<HTMLElement> });

  protected readonly hasCurrent = computed(() =>
    this.items().some((item) => item.href === this.currentHref()),
  );

  constructor() {
    afterRenderEffect(() => {
      // Taiga ставит aria-haspopup по роли портала. Здесь группа обычных ссылок,
      // поэтому aria-expanded и aria-controls достаточно.
      this.panel();
      this.trigger()?.nativeElement.removeAttribute('aria-haspopup');
    });
  }

  ngOnChanges(changes: SimpleChanges<Menu>): void {
    if (!this.items().length || (changes.currentHref && !changes.currentHref.firstChange)) {
      this.open.set(false);
    }
  }

  protected choose(link: MenuLink, event: MouseEvent): void {
    this.open.set(false);
    this.selected.emit({ link, event });
  }

  protected onEscape(event: Event): void {
    if (!this.open()) {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    this.trigger()?.nativeElement.focus({ preventScroll: true });
    this.open.set(false);
  }

  protected onTriggerTab(event: Event): void {
    const firstLink = this.panel()?.nativeElement.querySelector('a');
    if (event instanceof KeyboardEvent && this.open() && !event.shiftKey && firstLink) {
      event.preventDefault();
      firstLink.focus();
    }
  }

  protected onLinkTab(event: Event, first: boolean, last: boolean): void {
    if (!(event instanceof KeyboardEvent)) {
      return;
    }
    // Taiga возвращает фокус на кнопку при любом Tab из списка. Для ссылок сохраняем
    // навигацию по всем пунктам в порядке DOM и уходим к кнопке только на границах.
    event.stopPropagation();
    if (event.shiftKey && first) {
      event.preventDefault();
      this.trigger()?.nativeElement.focus();
    } else if (!event.shiftKey && last) {
      // Список в портале за пределами навигации. Продолжить Tab нужно от кнопки в шапке.
      this.trigger()?.nativeElement.focus();
      this.open.set(false);
    }
  }
}
