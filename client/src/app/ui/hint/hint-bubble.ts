import { NgTemplateOutlet } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  TemplateRef,
  computed,
  input,
  output,
} from '@angular/core';

/** Что показывает подсказка: строка или шаблон. Пусто — подсказки нет. */
export type HintContent = string | TemplateRef<unknown> | null | undefined;

/**
 * Пузырь подсказки. Его создаёт директива `[fbHint]` в слое CDK Overlay поверх страницы.
 * Сам по себе на страницах не используется.
 */
@Component({
  selector: 'fb-hint-bubble',
  imports: [NgTemplateOutlet],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    class: 'fb-hint',
    role: 'tooltip',
    '[id]': 'bubbleId()',
    '(pointerenter)': 'hoveredChange.emit(true)',
    '(pointerleave)': 'hoveredChange.emit(false)',
  },
  template: `
    @if (template(); as tpl) {
      <ng-container [ngTemplateOutlet]="tpl" />
    } @else {
      {{ text() }}
    }
  `,
  styleUrl: './hint.scss',
})
export class HintBubble {
  /** `id` пузыря: на него ссылается `aria-describedby` элемента. */
  readonly bubbleId = input.required<string>();
  /** Текст или шаблон подсказки. */
  readonly content = input<HintContent>(null);
  /** Курсор над пузырём: пока он здесь, подсказка не прячется. */
  readonly hoveredChange = output<boolean>();

  protected readonly template = computed(() => {
    const content = this.content();
    return content instanceof TemplateRef ? content : null;
  });

  // Строка выводится текстом через интерполяцию, не HTML: разметка из строки не сработает.
  protected readonly text = computed(() => {
    const content = this.content();
    return typeof content === 'string' ? content : '';
  });
}
