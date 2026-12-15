import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterLink } from '@angular/router';
import { PageHeading } from '../../shell/page-heading';
import { Button } from '../../ui/button/button';
import { EmptyState, EmptyStateAction } from '../../ui/empty-state/empty-state';

@Component({
  selector: 'fb-layouts-page',
  imports: [PageHeading, EmptyState, EmptyStateAction, Button, RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <fb-page-heading
      title="Макеты"
      headingId="layouts-title"
      description="Актуальные версии макетов для печати: JPEG, PDF и спуск."
    />
    <fb-empty-state
      framed
      heading="Макетов пока нет"
      text="В демо-режиме файлы с Яндекс Диска не загружаются. Доступные артикулы можно посмотреть в каталоге."
    >
      <a fbButton fbEmptyStateAction variant="dark" routerLink="/admin/articles">К артикулам</a>
    </fb-empty-state>
  `,
})
export class LayoutsPage {}
