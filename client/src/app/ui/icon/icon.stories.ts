import preview from '../../../../.storybook/preview';
import { Icon } from './icon';
import { ICON_NAMES } from './icons';

const meta = preview.meta({
  title: 'UI/Иконка',
  component: Icon,
  args: { name: 'search', size: 'md' },
  argTypes: {
    name: { control: 'select', options: ICON_NAMES },
    size: { control: 'inline-radio', options: ['sm', 'md', 'lg'] },
  },
});

export const Default = meta.story();

/** Весь набор во всех размерах. */
export const AllIcons = meta.story({
  render: () => ({
    props: { names: ICON_NAMES },
    template: `
      <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(120px,1fr));gap:var(--space-4)">
        @for (name of names; track name) {
          <figure style="margin:0;display:grid;gap:var(--space-2);justify-items:center;padding:var(--space-4);background:var(--white);border:var(--border);border-radius:var(--radius)">
            <span style="display:flex;gap:var(--space-3);align-items:center">
              <fb-icon [name]="name" size="sm" />
              <fb-icon [name]="name" size="md" />
              <fb-icon [name]="name" size="lg" />
            </span>
            <figcaption style="font-size:var(--text-xs);color:var(--muted)">{{ name }}</figcaption>
          </figure>
        }
      </div>
    `,
  }),
});
