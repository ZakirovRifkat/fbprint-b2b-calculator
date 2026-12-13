import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  Injectable,
  afterNextRender,
  inject,
  viewChild,
} from '@angular/core';
import { TuiPortalContext } from '@taiga-ui/cdk/portals';
import {
  TuiAlertDirective,
  TuiAlertService,
  TuiPositionOptions,
} from '@taiga-ui/core/portals/alert';
import { injectContext } from '@taiga-ui/polymorpheus';
import { Subscription } from 'rxjs';
import { IconButton } from '../icon-button/icon-button';
import { Icon } from '../icon/icon';

/** Тон сообщения. Текст содержит весь смысл сообщения независимо от цвета. */
export type ToastTone = 'neutral' | 'success' | 'error';

/** Настройки уведомления. */
export interface ToastOptions {
  /** Тон сообщения, по умолчанию нейтральный. */
  readonly tone?: ToastTone;
  /** Оставить сообщение открытым до закрытия. Сообщение с действием всегда остаётся открытым. */
  readonly persist?: boolean;
  /** Поднять плашку над закреплённой панелью внизу страницы. */
  readonly aboveDock?: boolean;
  /** Подпись действия и обработчик, который вызывается после закрытия уведомления. */
  readonly action?: {
    readonly label: string;
    readonly run: () => void;
    /** Перевести фокус на кнопку, например если инициирующая строка удалена. */
    readonly focus?: boolean;
  };
}

interface ToastPortalOptions extends TuiPositionOptions, ToastOptions {
  readonly message: string;
}

const TOAST_TIMEOUT = 5000;

@Component({
  selector: 'fb-toast-view',
  imports: [Icon, IconButton],
  hostDirectives: [TuiAlertDirective],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './toast.html',
  styleUrl: './toast.scss',
  host: {
    '[attr.role]': '"status"',
    'aria-live': 'polite',
    '[attr.data-tone]': 'context.tone ?? "neutral"',
    '[class.above-dock]': 'context.aboveDock',
    '(mouseenter)': 'setHovered(true)',
    '(mouseleave)': 'setHovered(false)',
    '(focusin)': 'setFocused(true)',
    '(focusout)': 'leaveFocus($event)',
  },
})
class ToastView {
  protected readonly context = injectContext<TuiPortalContext<ToastPortalOptions>>();
  protected readonly persistent = !!(this.context.persist || this.context.action);
  private readonly actionButton = viewChild<ElementRef<HTMLButtonElement>>('actionButton');
  private timer: ReturnType<typeof setTimeout> | undefined;
  private hovered = false;
  private focused = false;

  constructor() {
    const host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    const destroy = inject(DestroyRef);
    this.schedule();
    destroy.onDestroy(() => clearTimeout(this.timer));
    afterNextRender(() => {
      const portal = host.parentElement;
      if (!portal) {
        return;
      }
      // Taiga разрешает фокус и клики в порталах, следующих после активного окна.
      // При открытии окна поднять уже видимое уведомление нужно и в порядке DOM.
      const observer = new MutationObserver(() => {
        for (let next = host.nextElementSibling; next; next = next.nextElementSibling) {
          if (next.matches('tui-modal')) {
            portal.append(host);
            break;
          }
        }
      });
      observer.observe(portal, { childList: true });
      destroy.onDestroy(() => observer.disconnect());

      if (this.context.action?.focus) {
        this.actionButton()?.nativeElement.focus({ preventScroll: true });
      }
    });
  }

  protected setHovered(hovered: boolean): void {
    this.hovered = hovered;
    this.schedule();
  }

  protected setFocused(focused: boolean): void {
    this.focused = focused;
    this.schedule();
  }

  protected leaveFocus(event: FocusEvent): void {
    const host = event.currentTarget as HTMLElement;
    if (!(event.relatedTarget instanceof Node) || !host.contains(event.relatedTarget)) {
      this.setFocused(false);
    }
  }

  protected close(): void {
    this.context.$implicit.complete();
  }

  protected runAction(): void {
    const action = this.context.action;
    this.close();
    action?.run();
  }

  private schedule(): void {
    clearTimeout(this.timer);
    if (!this.persistent && !this.hovered && !this.focused) {
      // TOAST-04: после ухода курсора или фокуса начинаются новые пять секунд.
      this.timer = setTimeout(() => this.close(), TOAST_TIMEOUT);
    }
  }
}

@Injectable({ providedIn: 'root' })
class ToastPortal extends TuiAlertService<ToastPortalOptions> {
  protected readonly component = ToastView;
  protected readonly options: ToastPortalOptions = {
    block: 'end',
    inline: 'center',
    message: '',
  };

  constructor() {
    super(1);
  }
}

/** Показывает одно уведомление внутри tui-root. Новый вызов заменяет предыдущее сообщение. */
@Injectable({ providedIn: 'root' })
export class FbToast {
  private readonly portal = inject(ToastPortal);
  private active?: Subscription;

  /** Показать сообщение. Сообщения без действия скрываются через пять секунд. */
  show(message: string, options: ToastOptions = {}): void {
    this.dismiss();
    this.active = this.portal.open('', { ...options, message }).subscribe();
  }

  /** Закрыть текущее уведомление, если оно открыто. */
  dismiss(): void {
    this.active?.unsubscribe();
    this.active = undefined;
  }
}
