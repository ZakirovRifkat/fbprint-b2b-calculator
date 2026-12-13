import { NgTemplateOutlet } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  Injectable,
  Injector,
  Signal,
  TemplateRef,
  inject,
} from '@angular/core';
import { TuiAutoFocus } from '@taiga-ui/cdk/directives/auto-focus';
import { TuiDialogContext, TuiDialogService } from '@taiga-ui/core';
import { PolymorpheusComponent, injectContext } from '@taiga-ui/polymorpheus';
import { NEVER, defer, firstValueFrom, fromEvent, of, takeUntil } from 'rxjs';
import { IconButton } from '../icon-button/icon-button';
import { Icon } from '../icon/icon';

/** Максимальная ширина окна по DLG-04. */
export type DialogSize = 'compact' | 'standard' | 'medium' | 'wide';

/** Контекст содержимого и кнопок окна. */
export interface DialogContent<Result> {
  /** Закрыть окно с результатом после завершения операции. */
  readonly finish: (result: Result) => void;
  /** Закрыть окно без результата. Во время запроса вызов игнорируется. */
  readonly cancel: () => void;
}

/** Настройки общего окна. */
export interface DialogOptions<Result> {
  /** Видимый заголовок и доступное имя окна. */
  readonly title: string;
  /** Максимальная ширина, по умолчанию 520 px. */
  readonly size?: DialogSize;
  /** Показывать кнопку закрытия, по умолчанию да. */
  readonly closeButton?: boolean;
  /** Ставить фокус на кнопку закрытия. Передайте false, чтобы выбрать фокус в форме. */
  readonly focusCloseButton?: boolean;
  /** Разрешить закрытие по Esc и по нажатию вне окна, по умолчанию да. */
  readonly dismissible?: boolean;
  /** Разрешить закрытие при нажатии вне окна. При false Esc по-прежнему работает. */
  readonly dismissOnBackdrop?: boolean;
  /** Разложить содержимое в две колонки, на телефоне оставить одну. */
  readonly columns?: 1 | 2;
  /** Пока идёт запрос, блокирует закрытие пользователем. */
  readonly busy?: Signal<boolean>;
  /** Закрыть окно извне без результата, в том числе во время запроса. */
  readonly signal?: AbortSignal;
  /** Текст ошибки над кнопками, задаётся вызывающей формой. */
  readonly error?: Signal<string>;
  /** Шаблон кнопок под основным содержимым. */
  readonly actions?: TemplateRef<DialogContent<Result>>;
}

interface DialogData extends DialogOptions<unknown> {
  readonly body: TemplateRef<DialogContent<unknown>>;
}

@Component({
  selector: 'fb-dialog',
  imports: [NgTemplateOutlet, TuiAutoFocus, Icon, IconButton],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './dialog.html',
  styleUrl: './dialog.scss',
  host: {
    '[attr.data-size]': 'data.size ?? "standard"',
    '[attr.aria-busy]': 'data.busy?.() || null',
    '(keydown.escape)': 'onEscape($event)',
  },
})
class Dialog {
  protected readonly context = injectContext<TuiDialogContext<unknown, DialogData>>();
  protected readonly data = this.context.data;
  protected readonly actions: DialogContent<unknown> = {
    finish: (result) => this.context.completeWith(result),
    cancel: () => {
      if (!this.data.busy?.()) {
        this.context.$implicit.complete();
      }
    },
  };

  protected onEscape(event: Event): void {
    if (
      this.data.dismissible !== false &&
      this.data.dismissOnBackdrop === false &&
      !event.defaultPrevented
    ) {
      event.preventDefault();
      event.stopPropagation();
      this.actions.cancel();
    }
  }
}

/** Открывает окна в Taiga внутри tui-root. */
@Injectable({ providedIn: 'root' })
export class FbDialog {
  private readonly service = inject(TuiDialogService);
  private readonly injector = inject(Injector);

  /** Открыть окно и дождаться результата либо отмены. */
  open<Result>(
    body: TemplateRef<DialogContent<Result>>,
    options: DialogOptions<Result>,
  ): Promise<Result | undefined> {
    if (options.signal?.aborted) {
      return Promise.resolve(undefined);
    }

    // Taiga подписывается при попытке закрытия. Проверяем результат на этот момент.
    const dismissible =
      options.dismissible !== false &&
      options.dismissOnBackdrop !== false &&
      defer(() => of(!options.busy?.()));
    const abort = options.signal ? fromEvent(options.signal, 'abort') : NEVER;
    return firstValueFrom(
      this.service
        .open<Result>(new PolymorpheusComponent(Dialog, this.injector), {
          appearance: 'fb',
          size: null,
          closable: false,
          dismissible,
          data: { ...options, body },
        })
        .pipe(takeUntil(abort)),
      { defaultValue: undefined },
    );
  }
}
