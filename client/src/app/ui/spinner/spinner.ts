import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

/**
 * Размер кружка (SPIN-01):
 *
 * - `sm` — 18 px, рамка 2,5 px (на сайте — кружок в кнопке);
 * - `md` — 22 px, рамка 3 px (на сайте — кружок превью);
 * - `lg` — 44 px, рамка 4 px (на сайте — экран загрузки).
 */
export type SpinnerSize = 'sm' | 'md' | 'lg';

/**
 * Цвет кружка по фону под ним (SPIN-01, SPIN-03):
 *
 * - `on-light` — светлый фон: кольцо `--tint`, яркая четверть `--muted`;
 * - `on-ink` — тёмный или розовый фон: кольцо `--on-ink-track-strong`, четверть белая;
 * - `accent` — тёмный фон: кольцо `--on-ink-track`, четверть `--pink` (экран загрузки).
 */
export type SpinnerTone = 'on-light' | 'on-ink' | 'accent';

/**
 * Кружок загрузки: бледное кольцо и одна яркая четверть, оборот за `--duration-spin`.
 * При «уменьшить движение» не крутится и остаётся неподвижным кольцом (SPIN-14).
 * Размер и тон независимы: любой размер с любым тоном.
 *
 * По умолчанию скрыт от экранного диктора (`aria-hidden="true"`), как на сайте (SPIN-15):
 * о загрузке сообщает текст рядом или `aria-busy` на блоке. Если задать `label`,
 * кружок получает `role="status"` и подпись, которую слышит только диктор.
 *
 * Требования: `requirements/components/ui-spinner.md`.
 */
@Component({
  selector: 'fb-spinner',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    '[class]': 'classes()',
    '[attr.role]': 'hasLabel() ? "status" : null',
    '[attr.aria-hidden]': 'hasLabel() ? null : "true"',
  },
  template: `
    <span class="fb-spinner__ring"></span>
    @if (hasLabel()) {
      <span class="visually-hidden">{{ label() }}</span>
    }
  `,
  styleUrl: './spinner.scss',
})
export class Spinner {
  /** Размер: `sm` 18 px, `md` 22 px, `lg` 44 px. */
  readonly size = input<SpinnerSize>('md');
  /** Цвет по фону: `on-light`, `on-ink` или `accent`. */
  readonly tone = input<SpinnerTone>('on-light');
  /**
   * Подпись для экранного диктора, на экране не видна. По умолчанию пустая — кружок скрыт
   * от диктора. Непустая (не одни пробелы) — `role="status"` и эта подпись.
   */
  readonly label = input<string>('');

  protected readonly hasLabel = computed(() => this.label().trim() !== '');

  protected readonly classes = computed(
    () => `fb-spinner fb-spinner--${this.size()} fb-spinner--${this.tone()}`,
  );
}
