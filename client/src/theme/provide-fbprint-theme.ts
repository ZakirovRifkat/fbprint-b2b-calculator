import { EnvironmentProviders, Provider, signal } from '@angular/core';
import { provideTaiga, tuiTextfieldOptionsProvider } from '@taiga-ui/core';

/**
 * Подключает Taiga UI с настройками FB Print. Нужен и приложению, и Storybook.
 * Цвета, шрифты и радиусы Taiga берёт из `src/styles/taiga-theme.scss`, а тот — из `tokens.css`.
 */
export function provideFbprintTheme(): (EnvironmentProviders | Provider)[] {
  return [
    ...provideTaiga({
      // Тёмной темы нет (TOKENS-32).
      mode: 'light',
      // Цвет панели браузера на телефоне — `--ink` (TOKENS-34).
      themeColors: ['#181143', '#181143'],
      // Кегли сайта в rem, без подстройки под настройки ОС.
      fontScaling: false,
      // Полоса прокрутки — системная, цвета задаёт base.scss (TOKENS-09).
      scrollbars: 'native',
    }),
    // Крестик очистки в полях Taiga по умолчанию выключен: на сайте его нет.
    // Поле, которому он нужен, включает его само (tuiTextfieldCleaner).
    tuiTextfieldOptionsProvider({ cleaner: signal(false) }),
  ];
}
