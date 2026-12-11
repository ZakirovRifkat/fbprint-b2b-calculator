import {
  ChangeDetectionStrategy,
  Component,
  booleanAttribute,
  computed,
  input,
} from '@angular/core';

/**
 * Тон точки — только цвет:
 *
 * - `neutral` — серая `--muted`;
 * - `good` — зелёная `--good`;
 * - `info` — голубая `--cyan`;
 * - `attention` — жёлтая `--yellow`;
 * - `warn` — тёмно-жёлтая `--warn`;
 * - `danger` — красная `--danger`.
 */
export type StatusDotTone = 'neutral' | 'good' | 'info' | 'attention' | 'warn' | 'danger';

/**
 * Точка статуса 8 px с подписью. Сама точка всегда скрыта от диктора (DSTAT-11): смысл передаёт
 * подпись. Видимая подпись — содержимое компонента (текст или ссылка). Подпись только для
 * диктора — вход `label`.
 *
 * ```html
 * <fb-status-dot tone="attention" pulse>Обновляем данные…</fb-status-dot>
 * <fb-status-dot tone="good" label="Обновлено в 18:05" />
 * ```
 *
 * Как собираются точки текущего сайта:
 * - статус в шапке: хорошо — `good`; загрузка — `attention` + `pulse`; демо — `info`;
 *   нужен пароль — `attention` без пульса;
 * - строка в списке макетов: по умолчанию `neutral`; ожидание — `attention` + `pulse`;
 *   предупреждение — `warn`; сбой — `danger`. Там отступ меньше:
 *   `style="--fb-status-dot-gap: var(--space-2)"`.
 *
 * Отступ между точкой и подписью — CSS-переменная `--fb-status-dot-gap`, по умолчанию `--space-3`.
 * Живую область (`aria-live`, DSTAT-09) и `aria-busy` (DSTAT-10) ставит блок вокруг точки.
 * Требования: `requirements/components/data-status.md` (только вид точки).
 */
@Component({
  selector: 'fb-status-dot',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    '[class]': 'classes()',
  },
  template: `
    <span class="fb-status-dot__dot" aria-hidden="true"></span>
    <ng-content />
    @if (label()) {
      <span class="visually-hidden">{{ label() }}</span>
    }
  `,
  styleUrl: './status-dot.scss',
})
export class StatusDot {
  /** Тон: цвет точки. */
  readonly tone = input<StatusDotTone>('neutral');
  /** Точка пульсирует (масштаб до 1,35). При «уменьшить движение» в системе — стоит (DSTAT-12). */
  readonly pulse = input(false, { transform: booleanAttribute });
  /**
   * Подпись только для диктора, например «Обновлено в 18:05». На экране её нет.
   * Для видимой подписи положите текст внутрь компонента.
   */
  readonly label = input<string>('');

  protected readonly classes = computed(() =>
    ['fb-status-dot', `fb-status-dot--${this.tone()}`, this.pulse() ? 'fb-status-dot--pulse' : '']
      .filter(Boolean)
      .join(' '),
  );
}
