import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { TuiIcon } from '@taiga-ui/core';

export type IconSize = 'sm' | 'md' | 'lg';

/**
 * Иконка сайта из набора Taiga UI: `<fb-icon name="trash" />`.
 *
 * Цвет — цвет текста (`currentColor`), толщина линии — как в наборе Taiga.
 * Иконка всегда скрыта от экранного диктора: подпись даёт кнопка или текст рядом.
 */
@Component({
  selector: 'fb-icon',
  imports: [TuiIcon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    'aria-hidden': 'true',
    '[class]': '"fb-icon fb-icon--" + size()',
  },
  template: `<tui-icon [icon]="icon()" />`,
  styleUrl: './icon.scss',
})
export class Icon {
  /** Имя иконки из набора Taiga UI, например `trash`, `x`, `plus`. Все имена: https://taiga-ui.dev/icons */
  readonly name = input.required<string>();
  /** Размер: `sm` 18 px, `md` 21 px, `lg` 26 px (токены `--icon-*`). */
  readonly size = input<IconSize>('sm');

  protected readonly icon = computed(() => `@tui.${this.name()}`);
}
