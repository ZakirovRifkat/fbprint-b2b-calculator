# FB Print — клиент на Angular

Новый фронтенд сайта. Сейчас здесь только UI-кит: общие элементы без бизнес-логики и Storybook для них. Текущий сайт в корне репозитория не меняется.

- Список элементов и порядок работы: [UI-INVENTORY.md](UI-INVENTORY.md)
- Правила для компонентов и историй: [CONVENTIONS.md](CONVENTIONS.md)
- План переезда: [../docs/platform-plan.md](../docs/platform-plan.md), раздел 5

## Окружение

Angular 22 требует Node 22.22.3 или новее. Для этой папки Node 24 закреплён через Volta (`"volta"` в `package.json`): внутри `client/` Volta сама берёт нужную версию.

```
npm install
```

## Команды

| Команда | Что делает |
| --- | --- |
| `npm run storybook` | Storybook на http://localhost:6006 |
| `npm run build-storybook` | собрать Storybook в `storybook-static/` |
| `npm test -- --watch=false` | юнит-тесты (Vitest) |
| `npm run test:stories` | истории как тесты в браузере, с проверкой доступности |
| `npm run typecheck` | проверка типов компонентов и историй Storybook |
| `npm run lint` | ESLint |
| `npm run format` / `npm run format:check` | Prettier |
| `npm start` | приложение на http://localhost:4200 (пока пустое) |

## Стек

Angular 22 (standalone, без zone.js, signals), Taiga UI 5 с темой из `src/styles/tokens.css`, иконки из `@taiga-ui/icons`, Storybook 11 на Vite, Vitest, ESLint, Prettier.

Шрифты Golos и Unbounded лежат в `public/fonts`. Кириллица и латиница обоих шрифтов предзагружаются в `src/index.html` (и в `.storybook/preview-head.html`), чтобы текст не прыгал при загрузке.
