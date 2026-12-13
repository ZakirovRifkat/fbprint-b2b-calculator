import {
  ChangeDetectionStrategy,
  Component,
  TemplateRef,
  inject,
  input,
  signal,
  viewChild,
} from '@angular/core';
import { provideRouter } from '@angular/router';
import { applicationConfig } from '@storybook/angular-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import preview from '../../../../.storybook/preview';
import { Button } from '../button/button';
import { DialogContent, DialogSize, FbDialog } from './dialog';

@Component({
  selector: 'fb-dialog-demo',
  imports: [Button],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '(window:fb-demo-dialog-abort)': 'abort()' },
  template: `
    <button fbButton type="button" (click)="open()">Открыть окно</button>
    <output>{{ result() }}</output>
    <ng-template #body>
      <p>Пример содержимого окна. Состояние запроса задаёт форма.</p>
      <button fbButton type="button" (click)="busy.set(!busy())">Переключить ожидание</button>
    </ng-template>
    <ng-template #footer let-finish="finish" let-cancel="cancel">
      <button fbButton type="button" variant="secondary" [disabled]="busy()" (click)="cancel()">
        Отмена
      </button>
      <button fbButton type="button" (click)="finish('Готово')">Применить</button>
    </ng-template>
  `,
})
class DialogDemo {
  private readonly dialog = inject(FbDialog);
  private readonly body = viewChild.required<TemplateRef<DialogContent<string>>>('body');
  private readonly footer = viewChild.required<TemplateRef<DialogContent<string>>>('footer');

  readonly title = input.required<string>();
  readonly size = input<DialogSize>('standard');
  readonly closeButton = input(true);
  readonly focusCloseButton = input(true);
  readonly dismissible = input(true);
  readonly dismissOnBackdrop = input(true);
  readonly columns = input<1 | 2>(1);
  readonly initialBusy = input(false);
  readonly error = input('');
  protected readonly busy = signal(false);
  protected readonly result = signal('');
  private request?: AbortController;

  protected async open(): Promise<void> {
    const request = new AbortController();
    this.request = request;
    this.busy.set(this.initialBusy());
    const result = await this.dialog.open(this.body(), {
      title: this.title(),
      size: this.size(),
      closeButton: this.closeButton(),
      focusCloseButton: this.focusCloseButton(),
      dismissible: this.dismissible(),
      dismissOnBackdrop: this.dismissOnBackdrop(),
      columns: this.columns(),
      busy: this.busy,
      signal: request.signal,
      error: this.error,
      actions: this.footer(),
    });
    this.result.set(result ?? 'Отменено');
  }

  protected abort(): void {
    this.request?.abort();
  }
}

interface DialogStoryArgs {
  title: string;
  size: DialogSize;
  closeButton: boolean;
  focusCloseButton: boolean;
  dismissible: boolean;
  dismissOnBackdrop: boolean;
  columns: 1 | 2;
  initialBusy: boolean;
  error: string;
}

const meta = preview.meta({
  title: 'UI/Модальное окно',
  decorators: [applicationConfig({ providers: [provideRouter([])] })],
  args: {
    title: 'Изменить параметры',
    size: 'standard',
    closeButton: true,
    focusCloseButton: true,
    dismissible: true,
    dismissOnBackdrop: true,
    columns: 1,
    initialBusy: false,
    error: '',
  } satisfies DialogStoryArgs,
  argTypes: { size: { options: ['compact', 'standard', 'medium', 'wide'], control: 'select' } },
  render: (args: DialogStoryArgs) => ({
    moduleMetadata: { imports: [DialogDemo] },
    props: {
      heading: args.title,
      width: args.size,
      showClose: args.closeButton,
      focusClose: args.focusCloseButton,
      allowDismiss: args.dismissible,
      backdrop: args.dismissOnBackdrop,
      columnCount: args.columns,
      pending: args.initialBusy,
      message: args.error,
    },
    template: `
      <fb-dialog-demo [title]="heading" [size]="width" [closeButton]="showClose"
        [focusCloseButton]="focusClose" [dismissible]="allowDismiss" [dismissOnBackdrop]="backdrop"
        [columns]="columnCount" [initialBusy]="pending" [error]="message" />
    `,
  }),
});

export const Default = meta.story({
  play: async ({ canvas, canvasElement, args }) => {
    const trigger = canvas.getByRole('button', { name: 'Открыть окно' });
    await userEvent.click(trigger);
    const page = within(canvasElement.ownerDocument.body);
    const dialog = await page.findByRole('dialog', { name: args.title });
    const footer = within(dialog);
    const cancel = footer.getByRole('button', { name: 'Отмена' });
    const confirm = footer.getByRole('button', { name: 'Применить' });
    await expect(cancel.getBoundingClientRect().width).toBeCloseTo(
      confirm.getBoundingClientRect().width,
    );
    const close = within(dialog).getByRole('button', { name: 'Закрыть' });
    await waitFor(() => expect(close).toHaveFocus());
    await userEvent.keyboard('{Enter}');
    await waitFor(() => expect(page.queryByRole('dialog')).not.toBeInTheDocument());
    await expect(trigger).toHaveFocus();
  },
});

export const Compact = meta.story({ args: { size: 'compact', closeButton: false } });
export const Medium = meta.story({ args: { size: 'medium' } });
export const Wide = meta.story({ args: { size: 'wide', columns: 2 } });

export const EscapeOnly = meta.story({
  args: { dismissOnBackdrop: false },
  play: async ({ canvas, canvasElement, args }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Открыть окно' }));
    const page = within(canvasElement.ownerDocument.body);
    const dialog = await page.findByRole('dialog', { name: args.title });
    await waitFor(() =>
      expect(within(dialog).getByRole('button', { name: 'Закрыть' })).toHaveFocus(),
    );
    await userEvent.keyboard('{Escape}');
    await expect(await canvas.findByText('Отменено')).toBeVisible();
  },
});

export const Busy = meta.story({
  args: { initialBusy: true },
  play: async ({ canvas, canvasElement, args }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Открыть окно' }));
    const page = within(canvasElement.ownerDocument.body);
    const dialog = await page.findByRole('dialog', { name: args.title });
    const ui = within(dialog);
    await expect(ui.getByRole('button', { name: 'Закрыть' })).toBeDisabled();
    await expect(ui.getByRole('button', { name: 'Отмена' })).toBeDisabled();
    await userEvent.click(ui.getByRole('button', { name: 'Переключить ожидание' }));
    await expect(ui.getByRole('button', { name: 'Закрыть' })).toBeEnabled();
    await userEvent.click(ui.getByRole('button', { name: 'Применить' }));
    await expect(await canvas.findByText('Готово')).toBeVisible();
  },
});

export const ExternalDismissal = meta.story({
  args: { initialBusy: true },
  play: async ({ canvas, canvasElement, args }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Открыть окно' }));
    const page = within(canvasElement.ownerDocument.body);
    const dialog = await page.findByRole('dialog', { name: args.title });
    await expect(within(dialog).getByRole('button', { name: 'Закрыть' })).toBeDisabled();
    canvasElement.ownerDocument.defaultView?.dispatchEvent(new Event('fb-demo-dialog-abort'));
    await waitFor(() => expect(page.queryByRole('dialog')).not.toBeInTheDocument());
    await expect(canvas.getByText('Отменено')).toBeVisible();
  },
});

export const Error = meta.story({
  args: { error: 'Проверьте заполненные поля и повторите попытку.' },
  play: async ({ canvas, canvasElement, args }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Открыть окно' }));
    const page = within(canvasElement.ownerDocument.body);
    const dialog = await page.findByRole('dialog', { name: args.title });
    await expect(within(dialog).getByRole('alert')).toHaveTextContent(args.error);
  },
});

export const Phone = meta.story({
  globals: { viewport: { value: 'phone' } },
  args: {
    title: 'Длинный заголовок модального окна для нескольких параметров',
    size: 'wide',
    columns: 2,
  },
  play: async ({ canvas, canvasElement, args }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Открыть окно' }));
    const page = within(canvasElement.ownerDocument.body);
    const dialog = await page.findByRole('dialog', { name: args.title });
    const surface = dialog.querySelector('fb-dialog');
    await expect(surface?.getBoundingClientRect().width).toBeLessThanOrEqual(343);
  },
});
