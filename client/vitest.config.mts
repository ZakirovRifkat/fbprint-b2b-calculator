import path from 'node:path';

import { defineConfig } from 'vitest/config';

import { storybookTest } from '@storybook/addon-vitest/vitest-plugin';

import { playwright } from '@vitest/browser-playwright';
import { storybookAngularVitest } from '@storybook/angular-vite/vitest';

// More info at: https://storybook.js.org/docs/next/writing-tests/integrations/vitest-addon
export default defineConfig({
  test: {
    projects: [
      {
        extends: true,
        optimizeDeps: {
          // Истории лениво импортируют компоненты. Подготовка этих зависимостей исключает
          // перезагрузку Vite посреди первого браузерного прогона.
          include: [
            '@angular/cdk/a11y',
            '@angular/cdk/overlay',
            '@angular/core/rxjs-interop',
            '@angular/router',
            '@taiga-ui/addon-table',
            '@taiga-ui/cdk/directives/auto-focus',
            '@taiga-ui/core/portals/alert',
            '@taiga-ui/core/portals/dropdown',
            '@taiga-ui/polymorpheus',
          ],
        },
        plugins: [
          // Forwards Angular build options (styles, assets, zoneless, …) into standalone vitest runs
          storybookAngularVitest({
            zoneless: true,
            styles: ['src/styles.scss'],
            stylePreprocessorOptions: { loadPaths: ['src/styles'] },
          }),
          // The plugin will run tests for the stories defined in your Storybook config
          // See options at: https://storybook.js.org/docs/next/writing-tests/integrations/vitest-addon#storybooktest
          storybookTest({ configDir: path.join(import.meta.dirname, '.storybook') }),
        ],
        test: {
          name: 'storybook',
          browser: {
            enabled: true,
            headless: true,
            provider: playwright({}),
            instances: [{ browser: 'chromium' }],
          },
        },
      },
    ],
  },
});
