import { defineMain } from '@storybook/angular-vite/node';

export default defineMain({
  stories: ['../src/**/*.mdx', '../src/**/*.stories.ts'],
  staticDirs: [
    '../public',
    // Иконки Taiga (стрелки списков, крестики полей) грузятся по этому адресу.
    { from: '../node_modules/@taiga-ui/icons/src', to: '/assets/taiga-ui/icons' },
  ],
  addons: ['@storybook/addon-vitest', '@storybook/addon-a11y', '@storybook/addon-docs'],
  framework: '@storybook/angular-vite',
  core: { disableTelemetry: true },
});
