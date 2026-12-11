import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { ICONS, IconName, IconShape } from './icons';

export type IconSize = 'sm' | 'md' | 'lg';

/**
 * Иконка сайта: линия `currentColor`, толщина `--icon-stroke`.
 * Иконка всегда скрыта от экранного диктора: подпись даёт кнопка или текст рядом.
 */
@Component({
  selector: 'fb-icon',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    'aria-hidden': 'true',
    '[class]': '"fb-icon fb-icon--" + size()',
  },
  template: `
    <svg viewBox="0 0 24 24" focusable="false">
      @for (shape of shapes(); track $index) {
        @if (isPath(shape)) {
          <path [attr.d]="shape.path" />
        } @else {
          <circle
            [attr.cx]="shape.circle[0]"
            [attr.cy]="shape.circle[1]"
            [attr.r]="shape.circle[2]"
          />
        }
      }
    </svg>
  `,
  styleUrl: './icon.scss',
})
export class Icon {
  /** Имя иконки из набора `ICONS`. */
  readonly name = input.required<IconName>();
  /** Размер: `sm` 18 px, `md` 21 px, `lg` 26 px (токены `--icon-*`). */
  readonly size = input<IconSize>('sm');

  protected readonly shapes = computed<readonly IconShape[]>(() => ICONS[this.name()]);

  protected isPath(shape: IconShape): shape is { readonly path: string } {
    return 'path' in shape;
  }
}
