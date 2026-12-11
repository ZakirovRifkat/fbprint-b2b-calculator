import { expect } from 'storybook/test';
import preview from '../../../../.storybook/preview';
import { Icon } from './icon';

/** Иконки, которые сейчас нужны сайту. fb-icon принимает и любое другое имя из набора Taiga. */
const SITE_ICONS = [
  'plus',
  'x',
  'search',
  'trash',
  'eye',
  'eye-off',
  'mail',
  'table',
  'download',
  'upload',
  'chevron-down',
  'circle-check',
];

const meta = preview.meta({
  title: 'UI/Иконка',
  component: Icon,
  args: { name: 'search', size: 'md' },
  argTypes: {
    name: { control: 'select', options: SITE_ICONS },
    size: { control: 'inline-radio', options: ['sm', 'md', 'lg'] },
  },
});

export const Default = meta.story({
  play: async ({ canvasElement }) => {
    const host = canvasElement.querySelector('fb-icon') as HTMLElement;
    await expect(host).toHaveAttribute('aria-hidden', 'true');
    await expect(host.getBoundingClientRect().width).toBe(21);
    const mask = getComputedStyle(
      host.querySelector('tui-icon') as HTMLElement,
      '::before',
    ).maskImage;
    await expect(mask).toContain('assets/taiga-ui/icons/search.svg');
  },
});

/** Иконки, которые нужны сайту, во всех размерах. */
export const AllIcons = meta.story({
  render: () => ({
    props: { names: SITE_ICONS },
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
