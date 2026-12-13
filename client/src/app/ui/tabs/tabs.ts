import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { Badge } from '../badge/badge';

/**
 * Навигация по разделам (TABS-13, TABS-17–19).
 *
 * Внутрь помещаются ссылки `a[fbTabLink]` и, если нужно, меню соседних разделов.
 * На телефоне элементы занимают всю ширину и делят её поровну. Показ навигации
 * во второй строке шапки задаёт сама шапка.
 */
@Component({
  selector: 'fb-tabs',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: '<nav [attr.aria-label]="ariaLabel()"><ng-content /></nav>',
  styleUrl: './tabs.scss',
})
export class Tabs {
  /** Название области навигации для экранного диктора. */
  readonly ariaLabel = input('Разделы');
}

/**
 * Ссылка-вкладка (TABS-02, TABS-06–09, TABS-12–14).
 *
 * Используйте обычный `href` или `routerLink`. Текущая ссылка получает
 * `aria-current="page"` от страницы, например через
 * `routerLinkActive` и `ariaCurrentWhenActive="page"`.
 * Ссылка сохраняет переход по Enter и открытие в новой вкладке.
 */
@Component({
  // Родная ссылка нужна для href, routerLink и клавиатурной навигации.
  // eslint-disable-next-line @angular-eslint/component-selector
  selector: 'a[fbTabLink]',
  imports: [Badge],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <span class="fb-tab-link__label"><ng-content /></span>
    @let total = count();
    @if (total !== null && total > 0) {
      <fb-badge kind="count">{{ total }}</fb-badge>
    }
  `,
  styleUrl: './tab-link.scss',
})
export class TabLink {
  /** Число в розовой метке. При `null` или нуле метка скрыта. */
  readonly count = input<number | null>(null);
}
