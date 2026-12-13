import {
  ChangeDetectionStrategy,
  Component,
  TemplateRef,
  inject,
  input,
  viewChild,
} from '@angular/core';
import { provideRouter } from '@angular/router';
import { applicationConfig } from '@storybook/angular-vite';
import { expect, fn, userEvent, waitFor, within } from 'storybook/test';
import preview from '../../../../.storybook/preview';
import { Button } from '../button/button';
import { DialogContent, FbDialog } from '../dialog/dialog';
import { FbToast, ToastTone } from './toast';

@Component({
  selector: 'fb-toast-demo',
  imports: [Button],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <button fbButton type="button" (click)="show()">Показать уведомление</button>
    <button fbButton type="button" (click)="toast.show('Настройки сохранены')">
      Показать другое уведомление
    </button>
    <button fbButton type="button" (click)="openDialog()">Открыть окно</button>
    <ng-template #dialogBody>
      <button fbButton type="button" (click)="show()">Показать уведомление из окна</button>
    </ng-template>
  `,
})
class ToastDemo {
  protected readonly toast = inject(FbToast);
  private readonly dialog = inject(FbDialog);
  private readonly dialogBody = viewChild.required<TemplateRef<DialogContent<void>>>('dialogBody');
  readonly message = input.required<string>();
  readonly tone = input<ToastTone>('neutral');
  readonly persistent = input(false);
  readonly actionLabel = input('');
  readonly focusAction = input(false);
  readonly onAction = input<() => void>();

  protected show(): void {
    const label = this.actionLabel();
    const run = this.onAction();
    this.toast.show(this.message(), {
      tone: this.tone(),
      persist: this.persistent(),
      action: label && run ? { label, run, focus: this.focusAction() } : undefined,
    });
  }

  protected openDialog(): void {
    void this.dialog.open(this.dialogBody(), { title: 'Окно проверки' });
  }
}

interface ToastStoryArgs {
  message: string;
  tone: ToastTone;
  persistent: boolean;
  actionLabel: string;
  focusAction: boolean;
  onAction: () => void;
}

const meta = preview.meta({
  title: 'UI/Уведомление',
  decorators: [applicationConfig({ providers: [provideRouter([])] })],
  args: {
    message: 'Изменения сохранены',
    tone: 'neutral',
    persistent: false,
    actionLabel: '',
    focusAction: false,
    onAction: fn(),
  } satisfies ToastStoryArgs,
  argTypes: {
    tone: { options: ['neutral', 'success', 'error'], control: 'select' },
    onAction: { control: false },
  },
  render: (args: ToastStoryArgs) => ({
    moduleMetadata: { imports: [ToastDemo] },
    props: {
      text: args.message,
      kind: args.tone,
      keep: args.persistent,
      label: args.actionLabel,
      takeFocus: args.focusAction,
      actionSpy: args.onAction,
    },
    template: `
      <fb-toast-demo [message]="text" [tone]="kind" [persistent]="keep"
        [actionLabel]="label" [focusAction]="takeFocus" [onAction]="actionSpy" />
    `,
  }),
});

export const Default = meta.story({
  play: async ({ canvas, canvasElement, args }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Показать уведомление' }));
    const page = within(canvasElement.ownerDocument.body);
    const toast = await page.findByRole('status');
    await expect(toast).toHaveTextContent(args.message);
    await expect(within(toast).queryByRole('button')).not.toBeInTheDocument();
  },
});

export const Success = meta.story({ args: { tone: 'success' } });

export const DismissibleError = meta.story({
  args: { tone: 'error', persistent: true, message: 'Не удалось сохранить изменения' },
  play: async ({ canvas, canvasElement }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Показать уведомление' }));
    const page = within(canvasElement.ownerDocument.body);
    const toast = await page.findByRole('status');
    const close = within(toast).getByRole('button', { name: 'Закрыть уведомление' });
    close.focus();
    await userEvent.keyboard('{Enter}');
    await waitFor(() => expect(page.queryByRole('status')).not.toBeInTheDocument());
  },
});

export const WithAction = meta.story({
  args: { message: 'Пункт удалён', actionLabel: 'Вернуть' },
  play: async ({ canvas, canvasElement, args }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Показать уведомление' }));
    const page = within(canvasElement.ownerDocument.body);
    const toast = await page.findByRole('status');
    await expect(canvas.getByRole('button', { name: 'Показать уведомление' })).toHaveFocus();
    await userEvent.click(within(toast).getByRole('button', { name: 'Вернуть' }));
    await expect(args.onAction).toHaveBeenCalledOnce();
    await waitFor(() => expect(page.queryByRole('status')).not.toBeInTheDocument());
  },
});

export const FocusAction = meta.story({
  args: { actionLabel: 'Вернуть', focusAction: true, onAction: fn() },
  play: async ({ canvas, canvasElement, args }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Показать уведомление' }));
    const page = within(canvasElement.ownerDocument.body);
    const action = await page.findByRole('button', { name: 'Вернуть' });
    await waitFor(() => expect(action).toHaveFocus());
    await userEvent.keyboard('{Enter}');
    await expect(args.onAction).toHaveBeenCalledOnce();
  },
});

export const BeforeDialog = meta.story({
  args: { actionLabel: 'Вернуть', onAction: fn() },
  play: async ({ canvas, canvasElement, args }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Показать уведомление' }));
    await userEvent.click(canvas.getByRole('button', { name: 'Открыть окно' }));
    const document = canvasElement.ownerDocument;
    const page = within(document.body);
    const dialog = await page.findByRole('dialog');
    const action = await page.findByRole('button', { name: 'Вернуть' });
    await waitFor(() => {
      const bounds = action.getBoundingClientRect();
      expect(
        document.elementFromPoint(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2),
      ).toBe(action);
    });
    action.focus();
    await expect(action).toHaveFocus();
    await userEvent.click(action);
    await expect(args.onAction).toHaveBeenCalledOnce();
    await expect(dialog).toBeVisible();
  },
});

export const AfterDialog = meta.story({
  args: { actionLabel: 'Вернуть', onAction: fn() },
  play: async ({ canvas, canvasElement, args }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Открыть окно' }));
    const document = canvasElement.ownerDocument;
    const page = within(document.body);
    const dialog = await page.findByRole('dialog');
    await userEvent.click(
      within(dialog).getByRole('button', { name: 'Показать уведомление из окна' }),
    );
    const action = await page.findByRole('button', { name: 'Вернуть' });
    await waitFor(() => {
      const bounds = action.getBoundingClientRect();
      expect(
        document.elementFromPoint(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2),
      ).toBe(action);
    });
    await userEvent.click(action);
    await expect(args.onAction).toHaveBeenCalledOnce();
    await expect(dialog).toBeVisible();
  },
});

export const Replacement = meta.story({
  args: { message: 'Пункт удалён', actionLabel: 'Вернуть' },
  play: async ({ canvas, canvasElement }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Показать уведомление' }));
    await userEvent.click(canvas.getByRole('button', { name: 'Показать другое уведомление' }));
    const page = within(canvasElement.ownerDocument.body);
    await waitFor(() => expect(page.getByRole('status')).toHaveTextContent('Настройки сохранены'));
    await expect(page.queryByRole('button', { name: 'Вернуть' })).not.toBeInTheDocument();
  },
});

export const Phone = meta.story({
  globals: { viewport: { value: 'phone' } },
  args: {
    message:
      'Подробное сообщение о результатах операции переносится на несколько строк на телефоне.',
    actionLabel: 'Вернуть изменения',
  },
  play: async ({ canvas, canvasElement }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Показать уведомление' }));
    const page = within(canvasElement.ownerDocument.body);
    const toast = await page.findByRole('status');
    await waitFor(() => {
      const bounds = toast.getBoundingClientRect();
      expect(bounds.left).toBeGreaterThanOrEqual(15);
      expect(bounds.right).toBeLessThanOrEqual(
        canvasElement.ownerDocument.documentElement.clientWidth - 15,
      );
    });
  },
});
