import { ChangeDetectionStrategy, Component } from '@angular/core';
import { PageHeading } from '../../shell/page-heading';
import { Card } from '../../ui/card/card';
import { Table } from '../../ui/table/table';

@Component({
  selector: 'fb-access-page',
  imports: [PageHeading, Card, Table],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <fb-page-heading
      title="Доступы"
      headingId="access-title"
      description="Роли и разрешения по умолчанию."
    />
    <fb-card heading="Роли">
      <fb-table label="Разрешения ролей" [columns]="columns" [rows]="roles" [rowKey]="roleKey" />
    </fb-card>
    <p class="note">
      Демо-режим: управление пользователями станет доступно после подключения сервера.
    </p>
  `,
  styles: `
    .note {
      color: var(--muted);
    }
  `,
})
export class AccessPage {
  protected readonly columns = [
    { key: 'name', label: 'Роль', rowHeader: true },
    { key: 'permissions', label: 'Разрешения' },
  ] as const;
  protected readonly roles = [
    { name: 'Админ', permissions: 'Все разделы и управление доступом' },
    { name: 'Заказчик', permissions: 'Расчёт и заявки своей компании' },
    { name: 'Дизайнер', permissions: 'Просмотр, скачивание и загрузка макетов' },
  ];
  protected readonly roleKey = (role: { readonly name: string }) => role.name;
}
