import { ChangeDetectionStrategy, Component, inject, input, output } from '@angular/core';
import { provideRouter } from '@angular/router';
import { applicationConfig } from '@storybook/angular-vite';
import { expect, fn, userEvent, waitFor, within } from 'storybook/test';
import preview from '../../../../.storybook/preview';
import { Button } from '../button/button';
import { ConfirmOptions, FbConfirm } from './confirm';

@Component({
  selector: 'fb-confirm-demo',
  imports: [Button],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: ` <button fbButton type="button" (click)="open()">Открыть подтверждение</button> `,
})
class ConfirmDemo {
  private readonly confirm = inject(FbConfirm);
  readonly options = input.required<ConfirmOptions>();
  readonly result = output<boolean>();

  protected async open(): Promise<void> {
    this.result.emit(await this.confirm.ask(this.options()));
  }
}

interface StoryArgs extends Required<ConfirmOptions> {
  onResult: (result: boolean) => void;
}

const meta = preview.meta({
  title: 'UI/Подтверждение',
  decorators: [applicationConfig({ providers: [provideRouter([])] })],
  args: {
    title: 'Удалить пункт?',
    message: 'Пункт исчезнет из списка.',
    confirmLabel: 'Удалить',
    tone: 'danger',
    onResult: fn(),
  } satisfies StoryArgs,
  argTypes: {
    tone: { options: ['danger', 'accent'], control: 'select' },
    onResult: { control: false },
  },
  render: ({ onResult, ...options }: StoryArgs) => ({
    moduleMetadata: { imports: [ConfirmDemo] },
    props: { question: options, trackResult: onResult },
    template: `<fb-confirm-demo [options]="question" (result)="trackResult($event)" />`,
  }),
});

export const Default = meta.story({
  play: async ({ canvas, canvasElement, args }) => {
    const trigger = canvas.getByRole('button', { name: 'Открыть подтверждение' });
    await userEvent.click(trigger);
    const page = within(canvasElement.ownerDocument.body);
    const dialog = await page.findByRole('dialog', { name: args.title });
    await expect(dialog).toHaveAccessibleDescription(args.message);
    const cancel = within(dialog).getByRole('button', { name: 'Отмена' });
    await waitFor(() => expect(cancel).toHaveFocus());
    await userEvent.keyboard('{Enter}');
    await waitFor(() => expect(args.onResult).toHaveBeenCalledWith(false));
  },
});

export const Accent = meta.story({
  args: { title: 'Применить изменения?', confirmLabel: 'Применить', tone: 'accent', message: '' },
  play: async ({ canvas, canvasElement, args }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Открыть подтверждение' }));
    const page = within(canvasElement.ownerDocument.body);
    const dialog = await page.findByRole('dialog', { name: args.title });
    await expect(dialog).not.toHaveAttribute('aria-describedby');
    await userEvent.click(within(dialog).getByRole('button', { name: args.confirmLabel }));
    await waitFor(() => expect(args.onResult).toHaveBeenCalledWith(true));
  },
});

export const Phone = meta.story({
  globals: { viewport: { value: 'phone' } },
  args: { message: 'Длинное пояснение переносится на несколько строк на узком экране.' },
  play: async ({ canvas, canvasElement, args }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Открыть подтверждение' }));
    const dialog = await within(canvasElement.ownerDocument.body).findByRole('dialog', {
      name: args.title,
    });
    await expect(dialog).toHaveAccessibleDescription(args.message);
  },
});
