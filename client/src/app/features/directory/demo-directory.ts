import { ChangeDetectionStrategy, Component, computed, input, signal } from '@angular/core';
import { PageHeading } from '../../shell/page-heading';
import { SearchField } from '../../ui/search-field/search-field';
import { Table, TableColumn } from '../../ui/table/table';
import { EmptyState } from '../../ui/empty-state/empty-state';
import { directoryMatches } from './directory-matches';

export type DirectoryRow = Record<string, string> & { readonly id: string };

@Component({
  selector: 'fb-demo-directory',
  imports: [PageHeading, SearchField, Table, EmptyState],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <fb-page-heading [title]="title()" [headingId]="headingId()" [description]="description()" />
    @if (rows().length) {
      <fb-search-field
        [ariaLabel]="searchLabel()"
        [placeholder]="searchLabel()"
        [(value)]="query"
      />
      <fb-table
        [label]="title()"
        [columns]="columns()"
        [rows]="visibleRows()"
        [rowKey]="keyOf"
        [emptyVariant]="query().trim() ? 'not-found' : 'empty'"
      />
    } @else {
      <fb-empty-state framed [heading]="emptyHeading()" [text]="emptyText()" />
    }
  `,
  styles: `
    fb-search-field {
      display: block;
      margin-block-end: var(--space-3);
      max-inline-size: 32rem;
    }
    fb-table {
      display: block;
    }
  `,
})
export class DemoDirectory {
  readonly title = input.required<string>();
  readonly headingId = input.required<string>();
  readonly description = input('');
  readonly searchLabel = input('Поиск');
  readonly rows = input.required<readonly DirectoryRow[]>();
  readonly columns = input.required<readonly TableColumn<DirectoryRow>[]>();
  readonly emptyHeading = input('Пока пусто');
  readonly emptyText = input('');
  protected readonly query = signal('');
  protected readonly keyOf = (row: DirectoryRow) => row.id;
  protected readonly visibleRows = computed(() =>
    this.rows().filter((row) => directoryMatches(this.query(), ...Object.values(row))),
  );
}
