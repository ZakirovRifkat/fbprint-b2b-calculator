# Список элементов UI-кита

Только общие элементы без бизнес-логики. Страницы и составные блоки («билет цены», «таблица заявки», «карточка артикула») сюда не входят: позже их соберут из этих элементов.

Как читать:

- **Основа** — на чём строим: `Taiga` — компонент Taiga UI в нашей обёртке и с нашей темой; `свой` — своя разметка на токенах.
- **Требования** — файлы в `requirements/components/`, откуда берутся вид, состояния и тексты. Бизнес-правила из них не переносятся, только поведение элемента.
- **Волна** — порядок работы. Элемент из волны N может использовать элементы из волн до N.
- Пометка «на сайте нет» — элемента нет на текущем сайте, он добавлен по вашему списку («свичи») или нужен таблице. Вид для него придумываем в стиле сайта.

## Готово

| Элемент | Селектор | Основа | Требования |
| --- | --- | --- | --- |
| Иконка | `fb-icon` | Taiga `TuiIcon` | набор `@taiga-ui/icons`, имя — любое с https://taiga-ui.dev/icons |
| Кнопка | `button[fbButton]`, `a[fbButton]` | свой | [ui-button.md](../requirements/components/ui-button.md) |

## Волна 1. Простые элементы

| Элемент | Селектор | Основа | Варианты и состояния | Требования |
| --- | --- | --- | --- | --- |
| Кнопка-иконка | `button[fbIconButton]` | свой | круг с рамкой 40 px; опасная (красная рамка); без рамки 30/44 px (крестик строки); квадрат 44 px (корзина); на тёмном фоне; обязательный `aria-label`; выключена, ожидание | [ui-button.md](../requirements/components/ui-button.md) BTN-14…17, 19, 22, 28, 31, 32; полоса-корзина BTN-18, 20, 35 — вёрстка страницы |
| Кружок загрузки | `fb-spinner` | Taiga `TuiLoader` или свой | размеры `sm` 18 / `md` 22 / `lg` 44 px; на светлом и на тёмном; при «уменьшить движение» не крутится | [ui-spinner.md](../requirements/components/ui-spinner.md) |
| Заготовка | `fb-skeleton` | Taiga `tuiSkeleton` | строка, блок, круг; мерцание; при «уменьшить движение» без мерцания | [ui-spinner.md](../requirements/components/ui-spinner.md) |
| Метка | `fb-badge` | Taiga `TuiBadge` | нейтральная, тёмная, розовая, хорошо, внимание, опасно; счётчик-пилюля (как на вкладке) | [view-tabs.md](../requirements/components/view-tabs.md), [admin-badge.md](../requirements/components/admin-badge.md), [sent-order-card.md](../requirements/components/sent-order-card.md) |
| Точка статуса | `fb-status-dot` | свой | хорошо, загрузка (жёлтая, пульс), демо (голубая), ошибка; подпись рядом или только для диктора | [data-status.md](../requirements/components/data-status.md) |
| Карточка | `fb-card` | свой | белая, рамка, радиус 24 px; отступы `--pad-card`; с заголовком и без; плотная | [article-card.md](../requirements/components/article-card.md), [order-panel.md](../requirements/components/order-panel.md) |
| Пустое состояние | `fb-empty-state` | свой | «пока пусто» и «ничего не найдено»; рисунок, заголовок, текст, кнопка — каждый необязателен | [ui-empty-state.md](../requirements/components/ui-empty-state.md) |
| Подсказка | `[fbHint]` | Taiga `TuiHint` | по наведению и фокусу; сверху/снизу; текст или шаблон | [ui-button.md](../requirements/components/ui-button.md) BTN-19 |

## Волна 2. Поля ввода

| Элемент | Селектор | Основа | Варианты и состояния | Требования |
| --- | --- | --- | --- | --- |
| Обёртка поля | `fb-form-field` + контракт `FB_FIELD_CONTROL` | свой (поле само сообщает своё состояние, как в Angular Material) | подпись над полем, отметка обязательности, подсказка под полем, ошибка с `aria-invalid` и `aria-describedby`; выключено; только чтение | [ui-form-field.md](../requirements/components/ui-form-field.md) |
| Текстовое поле | `input[fbInput]` в `fb-form-field` | свой, родной input | обычное, крупное 62 px, ошибка, выключено, только чтение | [ui-form-field.md](../requirements/components/ui-form-field.md) |
| Пароль | `fb-password-input` | Taiga `TuiInput` и кнопка показа | кнопка «показать пароль» с `aria-pressed` | [login-dialog.md](../requirements/components/login-dialog.md) |
| Многострочное | `textarea[fbTextarea]` | свой, родной textarea | высота по строкам, счётчик символов | [article-dialog.md](../requirements/components/article-dialog.md) |
| Число со степпером | `fb-number-input` | Taiga `TuiInputNumber` | кнопки «−» и «+» по бокам, шаг, минимум и максимум, крупный вид 62 px, разряды через пробел | [quantity-control.md](../requirements/components/quantity-control.md), [order-table.md](../requirements/components/order-table.md) |
| Дата | `fb-date-input` | Taiga `TuiInputDate` | значение ISO, обязательность и границы задаёт форма; для минимума «сегодня» есть `todayIso()` | [customer-email-dialog.md](../requirements/components/customer-email-dialog.md) |
| Поиск | `fb-search-field` | свой, родной input type=search | лупа, очистка, размеры `sm`/`md`/`lg`, «ничего не найдено» снаружи | [ui-search-field.md](../requirements/components/ui-search-field.md) |
| Флажок | `input[fbCheckbox]` | свой, родной checkbox | с подписью, неопределённое состояние, выключен, ошибка; размеры 18 и 20 px | [login-dialog.md](../requirements/components/login-dialog.md), [category-dialog.md](../requirements/components/category-dialog.md), [access.md](../requirements/pages/access.md) |
| Переключатель | `input[fbSwitch]` | свой, родной checkbox с role="switch" | вкл/выкл, выключен, ошибка; **на сайте нет** | — |
| Выбор одного из пилюль | `fb-choice-group` | Taiga `TuiSegmented` или `TuiRadio` | пилюли-радио, стрелки, `role="radiogroup"`; с подписью под вариантом | [urgency-picker.md](../requirements/components/urgency-picker.md), [company-switch.md](../requirements/components/company-switch.md) |
| Фильтр-пилюли со счётчиком | `fb-segmented-filter` | свой поверх Taiga `TuiChip`/`TuiSegmented` | режим «одна из» и «переключатель», число на кнопке, размеры `md`/`sm` | [ui-segmented-filter.md](../requirements/components/ui-segmented-filter.md) |
| Зона файла | `fb-file-drop` | Taiga `TuiInputFiles` | перетащить или выбрать; над зоной; файл выбран; ошибка типа; без подсказки «перетащите» на сенсорном экране | [excel-import-zone.md](../requirements/components/excel-import-zone.md), [layout-upload.md](../requirements/components/layout-upload.md) |

## Волна 3. Выпадающие списки и окна

| Элемент | Селектор | Основа | Варианты и состояния | Требования |
| --- | --- | --- | --- | --- |
| Список выбора | `fb-select` | Taiga `TuiSelect` + `tui-data-list` | один вариант, пустой вариант, группы, выключен, ошибка | [ui-form-field.md](../requirements/components/ui-form-field.md), [category-dialog.md](../requirements/components/category-dialog.md) |
| Выбор нескольких | `fb-multi-select` | Taiga `tuiDropdown` и флажки | флажки в списке, «Все», число выбранных в поле | `machine-select`, `customer-company-select` в `index.html`, [customers.md](../requirements/pages/customers.md) |
| Автодополнение | `fb-autocomplete` | `fb-search-field`, Angular CDK Overlay и ListKeyManager | ввод — список, стрелки, Enter, Esc; шаблон строки списка; «ничего не найдено»; загрузка | [article-search.md](../requirements/components/article-search.md) |
| Выпадающее меню | `fb-menu` | Taiga `tuiDropdown` + `tui-data-list` | кнопка-триггер, пункты-ссылки, текущий пункт, Esc и клик мимо закрывают | [view-tabs.md](../requirements/components/view-tabs.md) (меню «Управление») |
| Вкладки | `fb-tabs` + `a[fbTabLink]` | свой, родные ссылки | пилюли в рамке, текущая тёмная, счётчик, вторая строка на телефоне | [view-tabs.md](../requirements/components/view-tabs.md) |
| Модальное окно | `fb-dialog` + сервис | Taiga `TuiDialogService` | ширины 420 / 520 / 640 / 1120 px; две колонки; заголовок, крестик, ошибка в окне, кнопки внизу; Esc и затемнение; «идёт запрос» запрещает закрытие | [ui-dialog.md](../requirements/components/ui-dialog.md) |
| Подтверждение | `FbConfirm` сервис | Taiga `TuiDialogService` и собственная форма с фокусом на «Отмена» | заголовок, текст, кнопка действия, тон `danger`/`accent`, «Отмена» | [ui-confirm-dialog.md](../requirements/components/ui-confirm-dialog.md) |
| Уведомление | `FbToast` сервис | Taiga `TuiAlertService` | внизу по центру, одно за раз, хорошо/ошибка/нейтральное, кнопка действия («Вернуть»), 5 секунд, пауза под курсором и фокусом, над окнами | [ui-toast.md](../requirements/components/ui-toast.md) |
| Страницы | `fb-pagination` | свой, родные кнопки с `aria-current` | «‹», номера, «›», многоточие, 44 px на телефоне | [order-pager.md](../requirements/components/order-pager.md) |

## Волна 4. Таблица

| Элемент | Селектор | Основа | Требования |
| --- | --- | --- | --- |
| Таблица | `fb-table` + `ng-template[fbCell]` | Taiga `@taiga-ui/addon-table` | [order-table.md](../requirements/components/order-table.md), [category-table.md](../requirements/components/category-table.md), [order-lines.md](../requirements/components/order-lines.md), [import-review-dialog.md](../requirements/components/import-review-dialog.md) |

Что умеет таблица:

- колонки массивом: ключ свойства строки или вычисляемое значение, заголовок, ширина, выравнивание, сортировка и заголовок строки;
- своя ячейка — шаблоном на ключ колонки. Передайте ссылку на таблицу через `[fbCellFor]`, чтобы Angular проверял тип `let-row`. Для раскрытой строки служат `fbRowDetail` и `[fbRowDetailFor]`;
- сортировка по клику на заголовок: возрастание, убывание, исходный порядок. Данные сортирует и фильтрует вызывающий;
- страницы через `fb-pagination`: при уменьшении числа страниц номер приводится к допустимому и передаётся вызывающему;
- состояния: загрузка (заготовки), пусто, «ничего не найдено» (через `fb-empty-state`);
- клик по строке, раскрытие строки, подсветка изменённой строки (1,4 с). Для повторной правки той же строки смените `highlightRevision`;
- закреплённая шапка;
- на узком экране (до 720 px) строки становятся карточками. У столбцов можно менять видимость и расположение через `mobile`.

Истории — на выдуманных данных, без заявок и цен.
