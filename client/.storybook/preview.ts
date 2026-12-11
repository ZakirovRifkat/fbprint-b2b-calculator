import {
  applicationConfig,
  componentWrapperDecorator,
  definePreview,
  moduleMetadata,
} from '@storybook/angular-vite';
import { TuiRoot } from '@taiga-ui/core';
import addonA11y from '@storybook/addon-a11y';
import addonDocs from '@storybook/addon-docs';
import { provideFbprintTheme } from '../src/theme/provide-fbprint-theme';

/** Ширины для проверки: широкий экран, телефон и широкий телефон (между 421 и 720 px). */
const viewports = {
  desktop: { name: 'Широкий экран, 1280', styles: { width: '1280px', height: '800px' } },
  phone: { name: 'Телефон, 375', styles: { width: '375px', height: '812px' } },
  // Между 421 и 720 px: широкий телефон, раскладки, которые меняются на 420 px.
  phoneWide: { name: 'Широкий телефон, 600', styles: { width: '600px', height: '900px' } },
};

export default definePreview({
  addons: [addonDocs(), addonA11y()],
  decorators: [
    applicationConfig({ providers: [provideFbprintTheme()] }),
    // Окна, подсказки и выпадающие списки Taiga открываются внутри tui-root.
    moduleMetadata({ imports: [TuiRoot] }),
    componentWrapperDecorator((story) => `<tui-root>${story}</tui-root>`),
  ],
  tags: ['autodocs'],
  parameters: {
    layout: 'padded',
    controls: {
      expanded: true,
      matchers: { color: /(background|color)$/i, date: /Date$/i },
    },
    backgrounds: {
      options: {
        paper: { name: 'Фон страницы', value: '#f6f5f1' },
        white: { name: 'Белый', value: '#ffffff' },
        ink: { name: 'Тёмный', value: '#181143' },
      },
    },
    viewport: { options: viewports },
    // Нарушения доступности валят тесты историй, а не только показываются.
    a11y: { test: 'error' },
  },
  initialGlobals: {
    backgrounds: { value: 'paper' },
  },
});
