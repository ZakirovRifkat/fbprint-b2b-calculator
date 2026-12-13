import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  Injectable,
  Injector,
  afterNextRender,
  inject,
} from '@angular/core';
import { TuiAutoFocus } from '@taiga-ui/cdk/directives/auto-focus';
import { TuiDialogContext, TuiDialogService } from '@taiga-ui/core';
import { PolymorpheusComponent, injectContext } from '@taiga-ui/polymorpheus';
import { Subject, firstValueFrom, takeUntil } from 'rxjs';
import { Button } from '../button/button';

/** Входы окна подтверждения. */
export interface ConfirmOptions {
  /** Видимый заголовок окна. */
  readonly title: string;
  /** Текст с пояснением действия. */
  readonly message?: string;
  /** Подпись кнопки действия. */
  readonly confirmLabel: string;
  /** Красная кнопка для удаления, акцентная для остальных действий. */
  readonly tone?: 'danger' | 'accent';
}

@Component({
  selector: 'fb-confirm',
  imports: [Button, TuiAutoFocus],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <h2 [id]="context.id">{{ data.title }}</h2>
    @if (data.message) {
      <p [id]="descriptionId">{{ data.message }}</p>
    }
    <footer>
      <button
        fbButton
        tuiAutoFocus
        variant="secondary"
        type="button"
        (click)="context.completeWith(false)"
      >
        Отмена
      </button>
      <button
        fbButton
        [variant]="data.tone ?? 'danger'"
        type="button"
        (click)="context.completeWith(true)"
      >
        {{ data.confirmLabel }}
      </button>
    </footer>
  `,
  styleUrl: './confirm.scss',
})
class ConfirmView {
  protected readonly context = injectContext<TuiDialogContext<boolean, ConfirmOptions>>();
  protected readonly data = this.context.data;
  protected readonly descriptionId = this.context.id + '-description';

  constructor() {
    const host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    if (this.data.message) {
      // Имя окна задаёт контейнер Taiga. Связываем с ним и видимый текст вопроса.
      afterNextRender(() =>
        host.closest('[role="dialog"]')?.setAttribute('aria-describedby', this.descriptionId),
      );
    }
  }
}

/** Открывает окно подтверждения. Только кнопка действия возвращает true. */
@Injectable({ providedIn: 'root' })
export class FbConfirm {
  private readonly injector = inject(Injector);
  private readonly dialogs = inject(TuiDialogService);
  private readonly replaced = new Subject<void>();

  /** Спросить подтверждение. Предыдущий незавершённый вызов разрешается значением false. */
  ask(options: ConfirmOptions): Promise<boolean> {
    this.replaced.next();
    return firstValueFrom(
      this.dialogs
        .open<boolean>(new PolymorpheusComponent(ConfirmView, this.injector), {
          appearance: 'fb',
          size: null,
          closable: false,
          dismissible: true,
          data: options,
        })
        .pipe(takeUntil(this.replaced)),
      { defaultValue: false },
    );
  }
}
