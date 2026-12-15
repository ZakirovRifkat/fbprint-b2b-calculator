import { ChangeDetectionStrategy, Component, input } from '@angular/core';

@Component({
  selector: 'fb-page-heading',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <header>
      <h1 [id]="headingId()" tabindex="-1">{{ title() }}</h1>
      @if (description()) {
        <p>{{ description() }}</p>
      }
    </header>
  `,
  styleUrl: './page-heading.scss',
})
export class PageHeading {
  readonly title = input.required<string>();
  readonly description = input('');
  readonly headingId = input.required<string>();
}
