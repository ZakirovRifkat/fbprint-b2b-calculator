/**
 * FB Print — API B2B-калькулятора.
 * POST {action: 'catalog', password} — читает таблицу и отдаёт каталог (API_CONTRACT.md).
 * POST {action: 'order', password, …} — записывает заявку на лист «Заявки» и пересылает её менеджеру в Telegram.
 * POST {action: 'orders', password} — список заявок с листа «Заявки» со статусами.
 * POST {action: 'orderLines', password, number} — позиции одной заявки с листа «Позиции заявок».
 * POST {action: 'deleteOrder', password, number} — удаляет заявку и её позиции (только администратор).
 * POST {action: 'rebuildLayouts', password, number} — заново собирает папку макетов заявки (только администратор).
 * POST {action: 'sendCustomerEmail', password, numbers, shipDate, greeting, files} — письмо заказчику с таблицами заявок и ссылками на макеты (только администратор).
 * POST {action: 'techData', password} — листы «Формы» и «Машины», категории и артикулы для техтаблицы (только администратор).
 * Без верного пароля не отдаёт ничего. Расчёт — в js/pricing.js.
 * Колонку H «Макет» на листе «Артикулы» пишет загрузка в разделе «Макеты» (layoutUploadFinish): актуальная версия.
 * Заказчики, компании и артикулы — на листах «Заказчики», «Компании», «Артикулы» (раздел «Заказчики, компании»).
 *
 * После отправки заявки фоновый запуск по триггеру собирает на Яндекс Диске папку с макетами
 * её артикулов, публикует её и шлёт ссылку в Telegram (раздел «Макеты на Яндекс Диске» ниже).
 *
 * Скрипт создаётся из самой таблицы («Расширения» → «Apps Script») и работает только с ней:
 * право spreadsheets.currentonly не даёт доступа к другим таблицам владельца.
 *
 * Свойства скрипта («Настройки проекта» → «Свойства скрипта»):
 * ACCESS_PASSWORD — пароль клиентов; ADMIN_PASSWORD — пароль администратора (не задан — администратора нет);
 * пока не задан ни один пароль, скрипт никому ничего не отдаёт;
 * TELEGRAM_BOT_TOKEN — токен от @BotFather, TELEGRAM_CHAT_ID — чаты менеджеров через запятую;
 * YANDEX_DISK_TOKEN — OAuth-токен Яндекс Диска (не задан — макеты не собираются);
 * LAYOUTS_ROOT, LAYOUTS_ORDERS_ROOT — папка макетов и папка для папок заявок (по умолчанию LAYOUTS_DEFAULTS).
 */

const ORDER_LIMIT = { count: 20, seconds: 600 };
const MAX_LINES = 300; // клиенты загружают свои таблицы: в заказе бывает 60 позиций и больше
const TELEGRAM_TEXT_LIMIT = 4000; // Telegram принимает до 4096 символов в сообщении
const ORDERS_SHEET = 'Заявки';
const LINES_SHEET = 'Позиции заявок';
// «Размер» (J) — размер этикетки из каталога на момент заявки; на сайте не показывается, нужен таблице заявки.
const LINES_HEADER = ['Номер заявки', 'Компания', 'Артикул', 'Название', 'Тираж', 'Срок', 'Цена за шт.', 'Сумма', 'Примечание', 'Размер'];
const SHIPPED = 'Отгружено';
const TIME_ZONE = 'Europe/Moscow';
const URGENCIES = ['Стандартный', 'Срочный', 'Экстренный'];

// ───── Заказчики, компании, лист артикулов ─────
// «Заказчики»: «Заказчик» (номер), «Название», «Соль», «Хеш пароля» — заказчик входит на сайт своим паролем.
// «Компании»: «Префикс» (ГФ, СВ — он же код компании), «Название», «Заказчик». У заказчика одна или несколько компаний.
// «Артикулы»: один лист на всех; строка 1 — подпись, строка 2 — заголовки; компания строки — префикс в B «Площадка».
const CUSTOMERS_SHEET = 'Заказчики';
const COMPANIES_SHEET = 'Компании';
const ARTICLES_SHEET = 'Артикулы';
const PASSWORD_MIN = 8;

// Заголовки строки 1 листа без переносов: «Хеш\nпароля» → «Хеш пароля».
function sheetHeader(sheet, row = 1) {
  const width = sheet ? sheet.getLastColumn() : 0;
  if (!width) return [];
  return sheet.getRange(row, 1, 1, width).getValues()[0].map(cell => text(cell).replace(/\s+/g, ' '));
}

// Компании с листа «Компании»: [{ id, prefix, layoutPrefix, name, customer, sheet }]. id = префикс.
// sheet — лист артикулов (один на всех): так старый код, которому нужно имя листа, продолжает работать.
let companiesCache = null;
function readCompanies() {
  if (companiesCache) return companiesCache;
  const sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(COMPANIES_SHEET);
  if (!sheet) throw new Error(`нет листа «${COMPANIES_SHEET}»`);
  const header = sheetHeader(sheet);
  const column = title => {
    const index = header.indexOf(title);
    if (index < 0) throw new Error(`на листе «${COMPANIES_SHEET}» нет столбца «${title}»`);
    return index;
  };
  const [prefixAt, nameAt, customerAt] = ['Префикс', 'Название', 'Заказчик'].map(column);
  const values = sheet.getLastRow() > 1 ? sheet.getRange(2, 1, sheet.getLastRow() - 1, header.length).getValues() : [];
  companiesCache = values
    .map(row => ({ prefix: text(row[prefixAt] ?? ''), name: text(row[nameAt] ?? ''), customer: text(row[customerAt] ?? '') }))
    .filter(item => item.prefix && item.name)
    .map(item => Object.assign(item, { id: item.prefix, layoutPrefix: item.prefix, sheet: ARTICLES_SHEET }));
  return companiesCache;
}

// Компания по префиксу или по названию (строки заявок до 07.12.2026 хранят названия). Нет такой — null.
function findCompany(value, companies = readCompanies()) {
  const key = layoutKey(value);
  if (!key) return null;
  return companies.find(company => layoutKey(company.prefix) === key) || companies.find(company => layoutKey(company.name) === key) || null;
}

// Ячейка «Компания» на листах заявок: префикс «ГФ» или несколько через запятую «ГФ, СВ».
const orderCompanyRefs = value => text(value).split(',').map(part => part.trim()).filter(Boolean);
// Для ответа сайту: текущие названия компаний (переименование видно сразу) и их префиксы.
const orderCompanyNames = (value, companies) => orderCompanyRefs(value).map(ref => (findCompany(ref, companies) || { name: ref }).name).join(', ');
const orderCompanyIds = (value, companies) => orderCompanyRefs(value).map(ref => (findCompany(ref, companies) || {}).id).filter(Boolean);

// Компании для чтения заявок; нет листа «Компании» — пусто, и заявки показываются как записаны.
function companiesOrNone() {
  try {
    return readCompanies();
  } catch (error) {
    console.warn(`Компании не прочитаны: ${error.message}`);
    return [];
  }
}

// Компании, которые видит вход: админ — все, заказчик — свои.
function companiesFor(access) {
  const all = readCompanies();
  return access && access.role === 'client' ? all.filter(company => company.customer === access.customer) : all;
}

function articlesSheet(spreadsheet = SpreadsheetApp.getActiveSpreadsheet()) {
  const sheet = spreadsheet.getSheetByName(ARTICLES_SHEET);
  if (!sheet) throw new Error(`нет листа «${ARTICLES_SHEET}»`);
  return sheet;
}

// Строки артикулов: [{ row, values, company }] — row — номер строки на листе, company — по префиксу в B.
// Строки без компании (пустой или чужой префикс) не берутся.
function articleEntries(spreadsheet = SpreadsheetApp.getActiveSpreadsheet()) {
  const sheet = articlesSheet(spreadsheet);
  const byPrefix = new Map(readCompanies().map(company => [layoutKey(company.prefix), company]));
  const last = sheet.getLastRow();
  if (last < 3) return [];
  return sheet.getRange(3, 1, last - 2, sheet.getLastColumn()).getValues()
    .map((values, index) => ({ row: index + 3, values, company: byPrefix.get(layoutKey(values[1])) }))
    .filter(entry => entry.company);
}

// Хеш пароля: SHA-256 от «соль:пароль», шестнадцатеричный.
function passwordHash(salt, password) {
  const bytes = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, `${salt}:${password}`, Utilities.Charset.UTF_8);
  return bytes.map(byte => (byte < 0 ? byte + 256 : byte).toString(16).padStart(2, '0')).join('');
}

// Заказчики: [{ id, name, salt, hash, role, system, row }]. Нет листа — [].
// «Системный» = да — не заказчик, а вход сотрудника (дизайнер и т. п.): компаний у него нет, в списках заказчиков его нет.
// «Роль» — роль с листа «Доступы»; пусто — «Заказчик».
function readCustomers() {
  const sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(CUSTOMERS_SHEET);
  if (!sheet || sheet.getLastRow() < 2) return [];
  const header = sheetHeader(sheet);
  const at = title => header.indexOf(title);
  const values = sheet.getRange(2, 1, sheet.getLastRow() - 1, header.length).getValues();
  return values
    .map((row, index) => ({
      id: text(row[at('Заказчик')] ?? ''),
      name: text(row[at('Название')] ?? ''),
      salt: at('Соль') < 0 ? '' : text(row[at('Соль')] ?? ''),
      hash: at('Хеш пароля') < 0 ? '' : text(row[at('Хеш пароля')] ?? ''),
      role: at('Роль') < 0 ? '' : text(row[at('Роль')] ?? ''),
      system: at('Системный') >= 0 && (row[at('Системный')] === true || /^(да|true|1)$/i.test(text(row[at('Системный')] ?? ''))),
      row: index + 2
    }))
    .filter(item => item.id)
    .map(item => Object.assign(item, { role: item.role || (item.system ? '' : 'Заказчик') }));
}

// Номера: заказчики — 1, 2, 3…; системные — −1, −2, −3…, чтобы не перемешиваться (решение от 10.12.2026).
function nextCustomerId(customers) {
  return String(Math.max(0, ...customers.map(item => Number(item.id)).filter(Number.isFinite)) + 1);
}

function nextSystemId(customers) {
  return String(Math.min(0, ...customers.map(item => Number(item.id)).filter(Number.isFinite)) - 1);
}

// Настоящие заказчики — без системных.
function readClients() {
  return readCustomers().filter(item => !item.system);
}

// Заказчик, чей пароль совпал, или null.
function customerByPassword(password, customers) {
  if (typeof password !== 'string' || !password) return null;
  return customers.find(item => item.salt && item.hash && passwordHash(item.salt, password) === item.hash) || null;
}

const ADMIN_REQUIRED = { code: 'ADMIN_REQUIRED', message: 'Это действие доступно только администратору' };
const INVALID_ORDER_NUMBER = { code: 'INVALID_ORDER_NUMBER', message: 'Неверный номер заявки' };
const LAYOUTS_NOT_CONFIGURED = { code: 'LAYOUTS_NOT_CONFIGURED', message: 'Сборка макетов не настроена: нет токена Яндекс Диска' };

// Открытый адрес ничего не отдаёт: пароль передаётся только в теле POST, а не в ссылке.
function doGet() {
  return json({ error: { code: 'ACCESS_DENIED', message: 'Доступ только по паролю через сайт калькулятора' } });
}

// 'admin' | 'client' | null. Админский пароль проверяется первым.
// ADMIN_PASSWORD, равный ACCESS_PASSWORD, админом не делает.
function passwordRole(password, accessPassword, adminPassword) {
  if (typeof password !== 'string' || !password) return null;
  if (adminPassword && adminPassword !== accessPassword && password === adminPassword) return 'admin';
  if (accessPassword && password === accessPassword) return 'client';
  return null;
}

// Заказчик, за которого входят общим паролем ACCESS_PASSWORD, пока ему не задан свой (свойство LEGACY_CUSTOMER, по умолчанию 1).
const LEGACY_CUSTOMER = '1';

// Пароль сравнивается с ADMIN_PASSWORD, с паролями заказчиков (хеш на листе «Заказчики») и с ACCESS_PASSWORD.
// Неверный пароль отвечает с задержкой — так перебор идёт медленно.
// Роль и заказчик считаются заново на каждом запросе: сайт их не хранит и подделать не может.
// { role: 'admin' | 'client' (все компании или свои), roleName, permissions: Set, customer: номер заказчика, error }.
// Порядок: ADMIN_PASSWORD (запасной вход, все разрешения), заказчики (системные — со своей ролью), ACCESS_PASSWORD.
function checkPassword(request) {
  const properties = PropertiesService.getScriptProperties();
  const access = properties.getProperty('ACCESS_PASSWORD');
  const admin = properties.getProperty('ADMIN_PASSWORD');
  const customers = readCustomers();
  if (!access && !admin && !customers.some(item => item.hash)) {
    return { role: null, customer: '', error: { code: 'ACCESS_NOT_CONFIGURED', message: 'Доступ к калькулятору ещё не настроен' } };
  }
  if (passwordRole(request.password, access, admin) === 'admin') return withPermissions({ roleName: ADMIN_ROLE, rescue: true, customer: '', error: null });
  const own = customerByPassword(request.password, customers);
  // Системный заказчик — вход сотрудника с его ролью, без компаний.
  // name — кто вошёл: пишется в «Загрузил» у версии макета.
  if (own && own.system) return withPermissions({ roleName: own.role, customer: '', name: own.name, error: null });
  if (own) return withPermissions({ roleName: CUSTOMER_ROLE, customer: own.id, name: own.name, error: null });
  if (passwordRole(request.password, access, null) === 'client') {
    return withPermissions({ roleName: CUSTOMER_ROLE, customer: properties.getProperty('LEGACY_CUSTOMER') || LEGACY_CUSTOMER, error: null });
  }
  Utilities.sleep(1500);
  return { role: null, customer: '', error: { code: 'ACCESS_DENIED', message: 'Неверный пароль' } };
}

// Каталог для входа access: админ — всё, заказчик — свои компании, свои категории и артикулы своих компаний.
// Без access — всё (внутренние проверки: размеры для позиций заявки).
function readCatalog(access) {
  const spreadsheet = SpreadsheetApp.getActiveSpreadsheet();
  if (!spreadsheet) throw new Error('скрипт не привязан к таблице — создайте его через «Расширения» → «Apps Script» в самой таблице');
  const companies = companiesFor(access);
  const client = access && access.role === 'client';

  // «Категории»: строка 1 — заголовки, примечания под таблицей без номера в колонке A.
  // «Заказчик» — по заголовку; у заказчика только его категории.
  const customerAt = sheetHeader(spreadsheet.getSheetByName('Категории')).indexOf('Заказчик');
  const categories = rows(spreadsheet, 'Категории', 1)
    .filter(row => text(row[0]))
    .filter(row => !client || customerAt < 0 || text(row[customerAt] ?? '') === access.customer)
    .map(row => ({
      customer: customerAt < 0 ? '' : text(row[customerAt] ?? ''),
      id: text(row[0]),
      size: text(row[1]),
      color: text(row[2]),
      minimumQuantity: row[4],
      rollQuantity: row[5] === '' ? null : row[5],
      lanes: row[6] === '' ? null : row[6],
      multiple: row[7],
      prices: { standard: row[3], urgent: row[11], emergency: row[9] },
      reducedRun: row[14] === '' ? null : { minQuantity: row[14], maxQuantity: row[16], price: row[17] }
    }));

  // Лист «Артикулы»: компания строки — по префиксу в B.
  const allowed = new Set(companies.map(company => company.id));
  const articles = articleEntries(spreadsheet)
    .filter(entry => allowed.has(entry.company.id))
    .filter(({ values: row }) => text(row[0]) || text(row[2]) || text(row[5]))
    .map(({ values: row, company }) => ({
      companyId: company.id,
      sku: text(row[2]),
      categoryId: text(row[0]),
      name: text(row[5])
    }));

  return {
    schemaVersion: 1,
    version: new Date().toISOString(),
    companies: companies.map(({ id, name, customer }) => ({ id, name, customer })),
    categories,
    articles
  };
}

function doPost(e) {
  let order;
  try {
    order = JSON.parse(e.postData.contents);
  } catch (error) {
    return json({ error: { code: 'INVALID_REQUEST', message: 'Неверный запрос' } });
  }
  if (!order || typeof order !== 'object') return json({ error: { code: 'INVALID_REQUEST', message: 'Неверный запрос' } });
  companiesCache = null;
  let access;
  try {
    access = checkPassword(order);
  } catch (error) {
    console.error(error);
    return json({ error: { code: 'ACCESS_CHECK_FAILED', message: `Не удалось проверить пароль: ${error.message}` } });
  }
  if (access.error) return json({ error: access.error });
  // Разрешение на действие — по листу «Доступы». Дальше обработчики видят роль 'admin': проверка уже прошла.
  const needed = ACTION_PERMISSIONS[order.action];
  if (needed && !needed.some(key => can(access, key))) return json({ error: forbidden(needed) });
  const role = needed ? 'admin' : access.role;

  if (order.action === 'catalog') {
    try {
      return json(Object.assign(accessFields(access), readCatalog(access)));
    } catch (error) {
      console.error(error);
      return json({ error: { code: 'CATALOG_READ_FAILED', message: `Не удалось прочитать таблицу: ${error.message}` } });
    }
  }
  if (order.action === 'orders') {
    try {
      const reply = accessFields(access);
      if (can(access, 'orderLayouts')) reply.layoutsAlert = PropertiesService.getScriptProperties().getProperty('LAYOUT_ALERT') || '';
      reply.orders = ownOrders(readOrders(can(access, 'orderLayouts') ? 'admin' : 'client'), access);
      return json(reply);
    } catch (error) {
      console.error(error);
      return json({ error: { code: 'ORDERS_READ_FAILED', message: `Не удалось прочитать заявки: ${error.message}` } });
    }
  }
  if (order.action === 'orderLines') {
    try {
      return json({ lines: ownOrders(readOrderLines(field(order.number, 40)), access) });
    } catch (error) {
      console.error(error);
      return json({ error: { code: 'ORDER_LINES_READ_FAILED', message: `Не удалось прочитать позиции заявки: ${error.message}` } });
    }
  }
  if (order.action === 'deleteOrder') return json(deleteOrderReply(order, role));
  if (order.action === 'rebuildLayouts') return json(rebuildLayoutsReply(order, role));
  if (order.action === 'articleLayouts') return json(articleLayoutsReply(role));
  if (order.action === 'layoutPreviews') return json(layoutPreviewsReply(order, role));
  if (order.action === 'saveArticle') return json(saveArticleReply(order, role));
  if (order.action === 'deleteArticle') return json(deleteArticleReply(order, role));
  if (order.action === 'layouts') return json(layoutsReply(role));
  if (order.action === 'layoutDownload') return json(layoutDownloadReply(order, role));
  if (order.action === 'layoutImage') return json(layoutImageReply(order, role));
  if (order.action === 'layoutUploadStart') return json(layoutUploadStartReply(order, role));
  if (order.action === 'layoutUploadFinish') return json(layoutUploadFinishReply(order, role, access));
  if (order.action === 'deleteLayoutVersion') return json(deleteLayoutVersionReply(order, role));
  if (order.action === 'assignLayout') return json(assignLayoutReply(order, role));
  if (order.action === 'unassignLayout') return json(unassignLayoutReply(order, role));
  if (order.action === 'moveLayoutDraft') return json(moveLayoutDraftReply(order, role));
  if (order.action === 'deleteLayoutDraft') return json(deleteLayoutDraftReply(order, role));
  if (order.action === 'setOrderStatus') return json(setOrderStatusReply(order, role));
  if (order.action === 'sendCustomerEmail') return json(sendCustomerEmailReply(order, role));
  if (order.action === 'categoryRows') return json(categoryRowsReply(role));
  if (order.action === 'saveCategory') return json(saveCategoryReply(order, role));
  if (order.action === 'deleteCategory') return json(deleteCategoryReply(order, role));
  if (order.action === 'techData') return json(techDataReply(role));
  if (order.action === 'markPrinted') return json(markPrintedReply(order, role));
  if (order.action === 'customers') return json(customersReply(role));
  if (order.action === 'saveCustomer') return json(saveCustomerReply(order, role));
  if (order.action === 'setCustomerPassword') return json(setCustomerPasswordReply(order, role));
  if (order.action === 'saveCompany') return json(saveCompanyReply(order, role));
  if (order.action === 'access') return json(accessReply());
  if (order.action === 'saveAccess') return json(saveAccessReply(order));
  if (order.action === 'saveUser') return json(saveUserReply(order));
  if (order.action === 'deleteUser') return json(deleteUserReply(order));
  try {
    if (order.action !== 'order') {
      return json({ error: { code: 'UNKNOWN_ACTION', message: 'Неизвестное действие' } });
    }
    // Поле-ловушка скрыто от людей. Заполнил — значит бот: отвечаем «ок» и ничего не шлём.
    if (order.website) return json({ ok: true });
    if (!validOrder(order)) {
      return json({ error: { code: 'INVALID_ORDER', message: 'Заявка заполнена неверно' } });
    }
    // Заказчик заказывает только за свои компании. Сайт шлёт префикс (companyId) и название; дальше
    // в строке — префикс (его пишем на листы) и текущее название (для сообщения и сверки цен).
    const allowed = new Set(companiesFor(access).map(company => company.id));
    const known = readCompanies();
    for (const line of order.lines) {
      const company = findCompany(field(line.companyId, 20), known) || findCompany(field(line.company, 100), known);
      if (!company || !allowed.has(company.id)) {
        return json({ error: { code: 'INVALID_ORDER', message: 'В заявке компания, которой нет у вашего заказчика' } });
      }
      line.companyId = company.id;
      line.company = company.name;
    }
    // Повтор той же заявки (ответ не дошёл, клиент нажал «Отправить» снова) — второй заявки нет.
    const requestId = orderRequestId(order);
    const earlier = earlierOrderReply(requestId);
    if (earlier) return json(earlier);
    if (!withinLimit()) {
      return json({ error: { code: 'TOO_MANY_ORDERS', message: 'Слишком много заявок. Попробуйте через несколько минут' } });
    }
    const check = verifyPrices(order);
    // Номер выдаёт скрипт по листу «Заявки» и сразу занимает его строкой — так номера не повторяются.
    // Не записалось на лист — заявка не уходит: клиент увидит ошибку и сможет отправить снова.
    const reserved = reserveOrderRow(order, requestId);
    if (reserved.earlier) return json(reserved.earlier);
    order.number = reserved.number;
    // Позиции — для подробностей заявки на сайте. Не записались — заявка всё равно уходит менеджеру:
    // все позиции есть в сообщении и в Excel.
    try {
      writeOrderLines(order, check.sizes);
    } catch (error) {
      console.error(`Позиции заявки ${order.number} не записаны: ${error.message}`);
    }
    try {
      sendTelegram(orderMessage(order, check), orderFile(order));
    } catch (error) {
      // Менеджер заявку не получил — убираем её строки, на листах остаются только доставленные заявки.
      removeOrderLines(order.number);
      removeOrderRow(order.number);
      forgetOrderRequest(requestId);
      throw error;
    }
    rememberOrderRequest(requestId, order.number, true);
    // Папку макетов собирает фоновый запуск; сбой очереди на ответ клиенту не влияет.
    try {
      queueLayouts(order.number);
    } catch (error) {
      console.error(`Макеты заявки ${order.number} не поставлены в очередь: ${error.message}`);
    }
    return json({ ok: true, number: order.number });
  } catch (error) {
    console.error(error);
    return json({ error: { code: 'ORDER_SEND_FAILED', message: 'Не удалось отправить заявку' } });
  }
}

// Похожа ли заявка на настоящую. Персональных данных в ней нет: номер, компания и позиции.
// Заявки или позиции (у каждой — company, название компании), которые видит вход: заказчик — только своих компаний.
// Заявка видна, если хоть одна её компания — заказчика (в одной заявке компании одного заказчика).
function ownOrders(items, access) {
  if (!access || access.role !== 'client') return items;
  const allowed = new Set(companiesFor(access).map(company => company.id));
  return items.filter(item => (item.companyIds || [item.companyId]).some(id => allowed.has(id)));
}

function validOrder(order) {
  const lines = Array.isArray(order.lines) ? order.lines : [];
  if (!lines.length || lines.length > MAX_LINES) return false;
  if (!(Number(order.total) > 0)) return false;
  return lines.every(line => {
    const quantity = Number(line.quantity);
    return Number.isInteger(quantity) && quantity > 0
      && Number(line.unitPrice) > 0 && Number(line.total) > 0
      && URGENCIES.includes(field(line.urgency, 20));
  });
}

function orderMessage(order, check) {
  const lines = order.lines;
  const items = lines.map((line, index) => [
    `${index + 1}. ${field(line.company, 100)} · ${field(line.sku, 50)}`,
    field(line.name, 200),
    `${integerText(Number(line.quantity))} шт. · ${field(line.urgency, 20)} · ${moneyText(Number(line.unitPrice))} = ${moneyText(Number(line.total))}`,
    field(line.condition, 60),
    check.warnings[index]
  ].filter(Boolean).join('\n'));

  const flagged = check.warnings.filter(Boolean).length;
  const verdict = check.error
    ? `⚠ ${check.error}. Проверьте цены перед счётом.`
    : flagged || check.totalWarning
      ? '⚠ Цены не совпадают с таблицей FB Print — проверьте перед счётом.'
      : '✅ Цены сверены с таблицей FB Print.';

  const header = `Новая заявка ${field(order.number, 30)} с калькулятора FB Print`;
  const warning = flagged ? `⚠ ВНИМАНИЕ: расхождения с таблицей в ${flagged} из ${lines.length} поз.` : null;
  const footer = [`Итого: ${moneyText(Number(order.total))}`, check.totalWarning || null, verdict];
  const join = parts => parts.filter(line => line !== null).join('\n');
  const text = join([header, warning, '', items.join('\n\n'), '', ...footer]);
  if (text.length <= TELEGRAM_TEXT_LIMIT) return text;

  // Большая заявка целиком в сообщение не влезает: сводка и позиции с расхождениями, полный список — в Excel.
  const companies = [...new Set(lines.map(line => field(line.company, 100)))].join(', ');
  const flaggedItems = lines
    .map((line, index) => (check.warnings[index] ? `${index + 1}. ${field(line.sku, 50)} — ${check.warnings[index].replace(/\n/g, '; ')}` : null))
    .filter(Boolean);
  const summary = [
    header,
    warning,
    '',
    `Компания: ${companies}`,
    `Позиций: ${lines.length}. Полный список — в файле Excel ниже.`,
    flaggedItems.length ? '' : null,
    flaggedItems.length ? 'Позиции с расхождениями:' : null
  ];
  const tail = ['', ...footer];
  const room = TELEGRAM_TEXT_LIMIT - join([...summary, ...tail]).length - 60;
  const listed = [];
  let used = 0;
  for (const item of flaggedItems) {
    if (used + item.length + 1 > room) {
      listed.push(`…и ещё ${flaggedItems.length - listed.length} — см. Excel`);
      break;
    }
    listed.push(item);
    used += item.length + 1;
  }
  return join([...summary, listed.length ? listed.join('\n') : null, ...tail]);
}

// Сверка цен с таблицей: клиент может подменить цены у себя в браузере, а скрипт — нет.
// Правила те же, что на сайте (js/pricing.js, quote): от минимального тиража — цена по срочности,
// в диапазоне сниженного тиража — цена сниженного тиража и только стандартный срок.
// Скрипт ничего не пересчитывает в заявке, только помечает расхождения для менеджера.
const URGENCY_KEYS = { 'Стандартный': 'standard', 'Срочный': 'urgent', 'Экстренный': 'emergency' };

function verifyPrices(order) {
  let catalog;
  try {
    catalog = readCatalog();
  } catch (error) {
    console.error(error);
    return { error: `Цены не проверены: ${error.message}`, warnings: order.lines.map(() => ''), totalWarning: '', sizes: order.lines.map(() => '') };
  }
  const companyIds = new Map(catalog.companies.map(company => [company.name, company.id]));
  const categories = new Map(catalog.categories.map(category => [category.id, category]));
  const warnings = order.lines.map(line => lineWarnings(line, catalog.articles, companyIds, categories));
  const sizeOf = catalogSizeLookup(catalog);
  const sizes = order.lines.map(line => sizeOf(line.company, line.sku));

  const linesTotal = roundMoney(order.lines.reduce((sum, line) => sum + Number(line.total), 0));
  const totalWarning = Math.abs(linesTotal - roundMoney(Number(order.total))) > 0.005
    ? `⚠ «Итого» не равно сумме позиций: по позициям ${moneyText(linesTotal)}`
    : '';
  return { error: null, warnings, totalWarning, sizes };
}

// (название компании, артикул) → размер этикетки из каталога; нет артикула или категории — ''.
function catalogSizeLookup(catalog) {
  const companyIds = new Map(catalog.companies.map(company => [company.name, company.id]));
  const sizes = new Map(catalog.categories.map(category => [category.id, category.size]));
  return (company, sku) => {
    const companyId = companyIds.get(field(company, 100));
    const article = catalog.articles.find(item => item.companyId === companyId && item.sku === field(sku, 50));
    return (article && sizes.get(article.categoryId)) || '';
  };
}

function lineWarnings(line, articles, companyIds, categories) {
  const companyId = companyIds.get(field(line.company, 100));
  const sku = field(line.sku, 50);
  const article = articles.find(item => item.companyId === companyId && item.sku === sku);
  if (!article) return '⚠ Такого артикула нет в каталоге этой компании';
  const category = categories.get(article.categoryId);
  if (!category) return '⚠ У артикула в таблице не заполнена категория';

  const quantity = Number(line.quantity);
  const urgency = URGENCY_KEYS[field(line.urgency, 20)];
  const minimum = toNumber(category.minimumQuantity);
  const reduced = category.reducedRun;
  let expected;
  if (quantity >= minimum) {
    expected = category.prices[urgency];
  } else if (!reduced || quantity < toNumber(reduced.minQuantity) || quantity > toNumber(reduced.maxQuantity)) {
    return `⚠ Тираж меньше минимального заказа по таблице`;
  } else if (urgency !== 'standard') {
    return `⚠ ${field(line.urgency, 20)} заказ по таблице — только от ${integerText(minimum)} шт.`;
  } else {
    expected = reduced.price;
  }
  expected = roundMoney(toNumber(expected));

  const unitPrice = roundMoney(Number(line.unitPrice));
  const problems = [];
  if (!(expected > 0)) problems.push('⚠ В таблице не заполнена цена для этого срока');
  else if (Math.abs(unitPrice - expected) > 0.005) problems.push(`⚠ Цена в заявке ${moneyText(unitPrice)}, по таблице ${moneyText(expected)}`);
  if (Math.abs(roundMoney(quantity * unitPrice) - roundMoney(Number(line.total))) > 0.005) {
    problems.push(`⚠ Сумма не равна тираж × цена: должно быть ${moneyText(roundMoney(quantity * unitPrice))}`);
  }
  return problems.join('\n');
}

// Как roundMoney в js/format.js: до копеек, без хвостов двоичной арифметики (1,425 × 100 = 142,4999…).
function roundMoney(value) {
  return Math.round(Number((value * 100).toFixed(6))) / 100;
}

// Значение ячейки как число: getValues() отдаёт числа, но цену могли ввести текстом «1,20 ₽».
function toNumber(value) {
  if (typeof value === 'number') return value;
  return Number(String(value).replace(/\s/g, '').replace(/[^\d,.-]/g, '').replace(',', '.'));
}

function field(value, maxLength) {
  return String(value === undefined || value === null ? '' : value).trim().slice(0, maxLength);
}

function integerText(value) {
  return String(Math.round(value)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
}

function moneyText(value) {
  const [whole, cents] = value.toFixed(2).split('.');
  return `${integerText(Number(whole))},${cents} ₽`;
}

// Общий лимит на всех: защищает чат менеджера от потока спама.
function withinLimit() {
  const cache = CacheService.getScriptCache();
  const count = Number(cache.get('orders') || 0);
  if (count >= ORDER_LIMIT.count) return false;
  cache.put('orders', String(count + 1), ORDER_LIMIT.seconds);
  return true;
}

// TELEGRAM_CHAT_ID — один номер чата или несколько через запятую: «123456789, 987654321».
// Заявка считается отправленной, если дошла хотя бы до одного чата; сбои пишутся в журнал.
// Excel заявки, который собрал сайт: тот же файл, что клиент скачивает себе.
// Принимаем только настоящий .xlsx (zip, начинается с «PK») до 500 КБ; имя файла задаём сами.
// Возвращает Blob или null — без файла заявка всё равно отправляется.
function orderFile(order) {
  return xlsxBlob(order.file, `${order.number}.xlsx`);
}

// Сообщение уходит в каждый чат, следом — файл заявки, если он есть.
// Заявка считается отправленной, если сообщение дошло хотя бы до одного чата.
function sendTelegram(text, file) {
  const properties = PropertiesService.getScriptProperties();
  const token = properties.getProperty('TELEGRAM_BOT_TOKEN');
  const chatIds = String(properties.getProperty('TELEGRAM_CHAT_ID') || '')
    .split(',')
    .map(chatId => chatId.trim())
    .filter(Boolean);
  if (!token || !chatIds.length) throw new Error('Не заданы TELEGRAM_BOT_TOKEN или TELEGRAM_CHAT_ID');

  const call = (method, chatId, payload) => {
    const response = UrlFetchApp.fetch(`https://api.telegram.org/bot${token}/${method}`, Object.assign({
      method: 'post',
      muteHttpExceptions: true
    }, payload));
    if (response.getResponseCode() === 200) return true;
    console.error(`Чат ${chatId}, ${method}: Telegram ответил ${response.getResponseCode()}: ${response.getContentText()}`);
    return false;
  };

  const delivered = chatIds.filter(chatId => call('sendMessage', chatId, {
    contentType: 'application/json',
    payload: JSON.stringify({ chat_id: chatId, text, disable_web_page_preview: true })
  }));
  if (!delivered.length) throw new Error('Telegram не принял заявку ни в один чат');

  // UrlFetchApp сам отправляет multipart/form-data, если в payload есть Blob.
  if (file) {
    delivered.forEach(chatId => call('sendDocument', chatId, {
      payload: { chat_id: chatId, document: file, caption: `Excel заявки ${file.getName().replace(/\.xlsx$/, '')}` }
    }));
  }
}

// Напишите боту или добавьте его в группу, затем запустите — в журнале будет chat_id.
// Telegram хранит сообщения для бота только 24 часа, поэтому пишите боту прямо перед запуском.
function findChatId() {
  const token = PropertiesService.getScriptProperties().getProperty('TELEGRAM_BOT_TOKEN');
  if (!token) {
    console.log('Сначала добавьте свойство TELEGRAM_BOT_TOKEN.');
    return;
  }
  const call = method => JSON.parse(UrlFetchApp.fetch(`https://api.telegram.org/bot${token}/${method}`, { muteHttpExceptions: true }).getContentText());

  const bot = call('getMe');
  if (!bot.ok) {
    console.log(`Telegram не принял токен: ${bot.description}. Проверьте TELEGRAM_BOT_TOKEN.`);
    return;
  }
  console.log(`Бот: @${bot.result.username}`);

  const webhook = call('getWebhookInfo');
  if (webhook.ok && webhook.result.url) {
    console.log(`У бота настроен webhook (${webhook.result.url}) — из-за него сообщения сюда не попадают. Узнайте chat_id через @userinfobot.`);
    return;
  }

  const chats = new Map();
  (call('getUpdates').result || []).forEach(update => {
    const chat = (update.message || update.my_chat_member || {}).chat;
    if (chat) chats.set(chat.id, chat.title || [chat.first_name, chat.last_name].filter(Boolean).join(' ') || chat.username);
  });
  if (!chats.size) {
    console.log(`Новых сообщений нет. Каждый получатель: откройте @${bot.result.username}, отправьте любое сообщение, затем запустите функцию снова.`);
    return;
  }
  chats.forEach((name, id) => console.log(`chat_id: ${id} — ${name}`));
  console.log(`Для TELEGRAM_CHAT_ID: ${[...chats.keys()].join(', ')}`);
}

// Лист «Заявки»: одна строка — одна заявка. Колонки A–D: номер, дата и время, компания, итого;
// E — статус, его ставит менеджер. Строка 1 — заголовки. Позиции заявки — на листе «Позиции заявок».
// Номер — самый большой номер на листе плюс один, с датой: «FB-0002 от 09.11.2026».
// Если удалить последнюю строку, её номер выдастся снова; удаление строк из середины номера не меняет.
// Блокировка не даёт двум одновременным заявкам получить один номер и одну строку.
// requestId — метка попытки отправки с сайта. Если такая заявка уже принята, пока ждали блокировку,
// возвращает { earlier: ответ } и строку не занимает.
function reserveOrderRow(order, requestId = '') {
  const sheet = ordersSheet();
  // В «Компании» — префиксы: название компании можно сменить, префикс — нет.
  const companies = [...new Set(order.lines.map(line => field(line.companyId, 20) || field(line.company, 100)).filter(Boolean))].join(', ');
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    const earlier = earlierOrderReply(requestId);
    if (earlier) return { earlier };
    const last = sheet.getLastRow();
    const numbers = last > 1 ? sheet.getRange(2, 1, last - 1, 1).getValues() : [];
    const max = numbers.reduce((top, [value]) => Math.max(top, Number((String(value).match(/^FB-(\d+)/) || [])[1]) || 0), 0);
    const number = `FB-${String(max + 1).padStart(4, '0')} от ${Utilities.formatDate(new Date(), TIME_ZONE, 'dd.MM.yyyy')}`;
    sheet.getRange(last + 1, 1, 1, 4).setValues([[number, new Date(), cellText(companies), Number(order.total)]]);
    SpreadsheetApp.flush();
    rememberOrderRequest(requestId, number, false);
    return { number };
  } finally {
    lock.releaseLock();
  }
}

// Защита от двойной отправки. Сайт кладёт в заявку requestId и повторяет его, пока заявка не принята:
// ответ не дошёл до браузера (оборвалась связь, истекло ожидание), а заявка уже у менеджера,
// клиент жмёт «Отправить» снова — и получает тот же номер вместо второй заявки.
// Метка живёт в кэше скрипта 6 часов (дольше CacheService не хранит).
const ORDER_REQUEST_SECONDS = 6 * 60 * 60;
const orderRequestKey = requestId => `order-request:${requestId}`;

function orderRequestId(order) {
  const id = typeof order.requestId === 'string' ? order.requestId.trim() : '';
  return /^[A-Za-z0-9-]{8,64}$/.test(id) ? id : '';
}

// Ответ для повторной попытки или null, если заявку с этой меткой ещё не принимали.
function earlierOrderReply(requestId) {
  if (!requestId) return null;
  let saved = null;
  try {
    saved = JSON.parse(CacheService.getScriptCache().get(orderRequestKey(requestId)) || 'null');
  } catch (error) {
    console.error(`Метка заявки не прочитана: ${error.message}`);
  }
  if (!saved || !saved.number) return null;
  console.log(`Повтор заявки ${saved.number} (requestId ${requestId}): вторая заявка не создана`);
  if (saved.sent) return { ok: true, number: saved.number, repeated: true };
  return { error: { code: 'ORDER_IN_PROGRESS', message: `Эта заявка уже отправляется под номером ${saved.number}. Через минуту проверьте вкладку «Заявки»` } };
}

function rememberOrderRequest(requestId, number, sent) {
  if (!requestId) return;
  try {
    CacheService.getScriptCache().put(orderRequestKey(requestId), JSON.stringify({ number, sent }), ORDER_REQUEST_SECONDS);
  } catch (error) {
    console.error(`Метка заявки ${number} не сохранена: ${error.message}`);
  }
}

function forgetOrderRequest(requestId) {
  if (!requestId) return;
  try {
    CacheService.getScriptCache().remove(orderRequestKey(requestId));
  } catch (error) {
    console.error(`Метка заявки не удалена: ${error.message}`);
  }
}

function removeOrderRow(number) {
  try {
    const sheet = ordersSheet();
    const lock = LockService.getScriptLock();
    lock.waitLock(30000);
    try {
      deleteRowsWithNumber(sheet, number, true);
    } finally {
      lock.releaseLock();
    }
  } catch (error) {
    console.error(`Строка заявки ${number} не удалена: ${error.message}`);
  }
}

// Удаляет строки, где в колонке A стоит этот номер, и возвращает их число. Блокировку берёт вызывающий.
// Соседние строки удаляются одним вызовом, снизу вверх — номера строк выше не сдвигаются.
// onlyLast — только самая нижняя строка (лист «Заявки»: номер последней заявки могут выдать снова).
function deleteRowsWithNumber(sheet, number, onlyLast) {
  const last = sheet.getLastRow();
  if (last < 2) return 0;
  const numbers = sheet.getRange(2, 1, last - 1, 1).getValues();
  const matches = [];
  for (let index = numbers.length - 1; index >= 0; index--) {
    if (text(numbers[index][0]) !== number) continue;
    matches.push(index + 2);
    if (onlyLast) break;
  }
  let start = 0;
  while (start < matches.length) {
    let end = start;
    while (end + 1 < matches.length && matches[end + 1] === matches[end] - 1) end++;
    sheet.deleteRows(matches[end], end - start + 1);
    start = end + 1;
  }
  return matches.length;
}

// Номер строки (2…) заявки с этим номером и, если sentAtMs задан, с этой датой в колонке B; 0 — нет.
// Без sentAtMs — самая нижняя строка с этим номером.
function findOrderRow(sheet, number, sentAtMs) {
  const last = sheet.getLastRow();
  if (last < 2) return 0;
  const values = sheet.getRange(2, 1, last - 1, 2).getValues();
  const anyTime = sentAtMs === undefined || sentAtMs === null;
  for (let index = values.length - 1; index >= 0; index--) {
    if (text(values[index][0]) !== number) continue;
    if (anyTime || dateMs(values[index][1]) === sentAtMs) return index + 2;
  }
  return 0;
}

// Миллисекунды даты из ячейки или null, если в ячейке не дата.
function dateMs(value) {
  return Object.prototype.toString.call(value) === '[object Date]' ? value.getTime() : null;
}

// Ошибка с кодом для ответа сайту.
function codedError(code, message) {
  const error = new Error(message);
  error.code = code;
  return error;
}

function orderNotFound(number) {
  return { code: 'ORDER_NOT_FOUND', message: `Заявка ${number} не найдена — возможно, её уже удалили` };
}

// Ответ на deleteOrder. Роль проверяется на каждом запросе.
function deleteOrderReply(request, role) {
  if (role !== 'admin') return { error: ADMIN_REQUIRED };
  const number = field(request.number, 40);
  if (!/^FB-\d+/.test(number)) return { error: INVALID_ORDER_NUMBER };
  try {
    const { deletedLines } = deleteOrder(number);
    return { ok: true, number, deletedLines };
  } catch (error) {
    if (error.code === 'ORDER_NOT_FOUND') return { error: orderNotFound(number) };
    console.error(error);
    return { error: { code: 'ORDER_DELETE_FAILED', message: `Не удалось удалить заявку: ${error.message}` } };
  }
}

// Удаляет позиции заявки с «Позиции заявок», затем её строку с «Заявки» — под одной блокировкой.
// Позиции первыми: если номер выдадут снова, старые позиции к новой заявке не приклеятся.
// Возвращает { deletedLines }; нет строки — бросает Error с полем code = 'ORDER_NOT_FOUND', ничего не удаляя.
// Папка макетов на Яндекс Диске остаётся: в её имени время заявки, новая заявка с тем же номером в неё не попадёт.
function deleteOrder(number) {
  const orders = ordersSheet();
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    if (!findOrderRow(orders, number)) throw codedError('ORDER_NOT_FOUND', `Заявка ${number} не найдена`);
    const lines = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(LINES_SHEET);
    const deletedLines = lines ? deleteRowsWithNumber(lines, number, false) : 0;
    deleteRowsWithNumber(orders, number, true);
    SpreadsheetApp.flush();
    forgetLayoutJob(number);
    return { deletedLines };
  } finally {
    lock.releaseLock();
  }
}

// Лист «Позиции заявок»: одна строка — одна позиция, первая колонка — номер заявки с листа «Заявки».
// Позиции одной заявки пишутся одним блоком. Лист создаётся сам при первой заявке.
// sizes — размер каждой позиции из каталога (verifyPrices), по порядку позиций.
function writeOrderLines(order, sizes = []) {
  const values = order.lines.map((line, index) => [
    order.number,
    cellText(field(line.companyId, 20) || field(line.company, 100)),
    cellText(field(line.sku, 40)),
    cellText(field(line.name, 300)),
    Number(line.quantity),
    field(line.urgency, 20),
    Number(line.unitPrice),
    Number(line.total),
    cellText(field(line.condition, 100)),
    cellText(field(sizes[index], 60))
  ]);
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    const sheet = linesSheet();
    // Лист создан до колонки «Размер» — дописываем заголовок J1.
    if (!text(sheet.getRange(1, LINES_HEADER.length).getValue() ?? '')) {
      sheet.getRange(1, LINES_HEADER.length).setValue(LINES_HEADER[LINES_HEADER.length - 1]).setFontWeight('bold');
    }
    sheet.getRange(sheet.getLastRow() + 1, 1, values.length, LINES_HEADER.length).setValues(values);
    SpreadsheetApp.flush();
  } finally {
    lock.releaseLock();
  }
}

function removeOrderLines(number) {
  try {
    const sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(LINES_SHEET);
    if (!sheet) return;
    const lock = LockService.getScriptLock();
    lock.waitLock(30000);
    try {
      deleteRowsWithNumber(sheet, number, false);
    } finally {
      lock.releaseLock();
    }
  } catch (error) {
    console.error(`Позиции заявки ${number} не удалены: ${error.message}`);
  }
}

function linesSheet() {
  const spreadsheet = SpreadsheetApp.getActiveSpreadsheet();
  let sheet = spreadsheet.getSheetByName(LINES_SHEET);
  if (sheet) return sheet;
  sheet = spreadsheet.insertSheet(LINES_SHEET);
  sheet.getRange(1, 1, 1, LINES_HEADER.length).setValues([LINES_HEADER]).setFontWeight('bold');
  sheet.setFrozenRows(1);
  sheet.getRange('C2:C').setNumberFormat('@');
  sheet.getRange('G2:H').setNumberFormat('#,##0.00 ₽');
  sheet.setColumnWidth(1, 170);
  sheet.setColumnWidth(4, 480);
  return sheet;
}

// Позиции одной заявки в том порядке, в каком их отправил клиент. Нет листа — позиций нет.
// size — из колонки J; у заявок, отправленных до этой колонки, — из текущего каталога.
function readOrderLines(number) {
  if (!/^FB-\d+/.test(number)) return [];
  const sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(LINES_SHEET);
  if (!sheet) return [];
  const companies = companiesOrNone();
  const lines = sheet.getDataRange().getValues().slice(1)
    .filter(row => text(row[0]) === number)
    .map(row => ({
      company: orderCompanyNames(row[1], companies),
      companyId: orderCompanyIds(row[1], companies)[0] || '',
      sku: text(row[2]),
      name: text(row[3]),
      quantity: toNumber(row[4]) || 0,
      urgency: text(row[5]),
      unitPrice: toNumber(row[6]) || 0,
      total: toNumber(row[7]) || 0,
      condition: text(row[8]),
      size: text(row[9] ?? '')
    }));
  if (lines.some(line => !line.size)) {
    try {
      const sizeOf = catalogSizeLookup(readCatalog());
      lines.forEach(line => { if (!line.size) line.size = sizeOf(line.company, line.sku); });
    } catch (error) {
      console.warn(`Размеры позиций заявки ${number} не найдены в каталоге: ${error.message}`);
    }
  }
  return lines;
}

function ordersSheet() {
  const sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(ORDERS_SHEET);
  if (!sheet) throw new Error(`нет листа «${ORDERS_SHEET}»`);
  return sheet;
}

// Текст из заявки, который начинается с «=», «+», «-» или «@», таблица приняла бы за формулу.
// Апостроф в начале оставляет его обычным текстом и в ячейке не виден.
function cellText(value) {
  return /^[=+\-@]/.test(value) ? `'${value}` : value;
}

// Все заявки с листа «Заявки», новые сверху. Пароль один на всех, поэтому заявки видят все клиенты.
// Строки без номера вида FB-… пропускаются. Статус «shipped» — в колонке E стоит «Отгружено».
// Администратор получает ещё layouts из колонок F–H: статус сборки, ссылку на папку и проблемы.
function readOrders(role) {
  const companies = companiesOrNone();
  return rows(SpreadsheetApp.getActiveSpreadsheet(), ORDERS_SHEET, 1)
    .filter(row => /^FB-\d+/.test(text(row[0])))
    .map(row => {
      const order = {
        number: text(row[0]),
        sentAt: Object.prototype.toString.call(row[1]) === '[object Date]' ? row[1].toISOString() : text(row[1]),
        company: orderCompanyNames(row[2], companies),
        companyIds: orderCompanyIds(row[2], companies),
        total: toNumber(row[3]) || 0,
        status: text(row[4]) === SHIPPED ? 'shipped' : ''
      };
      if (role === 'admin') {
        order.layouts = {
          status: layoutStatusCode(row[6]),
          url: text(row[5] ?? ''),
          problems: text(row[7] ?? '').split(', ').map(item => item.trim()).filter(Boolean)
        };
      }
      return order;
    })
    .reverse()
    .slice(0, 500);
}

// Запустите один раз в редакторе: колонка E «Статус» на листе «Заявки» — пусто или «Отгружено»,
// а строка отгруженной заявки подсвечивается зелёным. Ещё пишет заголовки F–H для макетов.
// Данные в колонках A–D не трогает.
function setupOrdersSheet() {
  const sheet = ordersSheet();
  sheet.getRange('D1').copyTo(sheet.getRange('E1'), SpreadsheetApp.CopyPasteType.PASTE_FORMAT, false);
  sheet.getRange('E1').setValue('Статус');
  sheet.setColumnWidth(5, 150);
  const status = sheet.getRange('E2:E');
  status.setDataValidation(SpreadsheetApp.newDataValidation()
    .requireValueInList([SHIPPED], true)
    .setAllowInvalid(false)
    .build());
  const shipped = SpreadsheetApp.newConditionalFormatRule()
    .whenFormulaSatisfied(`=$E2="${SHIPPED}"`)
    .setBackground('#d9ead3')
    .setRanges([sheet.getRange('A2:E')])
    .build();
  sheet.setConditionalFormatRules(sheet.getConditionalFormatRules()
    .filter(rule => !String((rule.getBooleanCondition() || { getCriteriaValues: () => [] }).getCriteriaValues()[0] || '').includes(`"${SHIPPED}"`))
    .concat(shipped));
  setupLayoutHeaders(sheet);
  const filter = sheet.getFilter();
  if (filter) filter.remove();
  sheet.getRange('A1:H').createFilter();
  console.log('Лист «Заявки» настроен: колонка «Статус», выбор «Отгружено», зелёные строки, колонки макетов F–H.');
}

// Заголовки F–H «Заявок» в формате D1: ссылка на папку макетов, статус сборки, проблемы.
function setupLayoutHeaders(sheet) {
  sheet.getRange('D1').copyTo(sheet.getRange('F1:H1'), SpreadsheetApp.CopyPasteType.PASTE_FORMAT, false);
  sheet.getRange('F1:H1').setValues([ORDERS_LAYOUT_HEADER]);
  sheet.setColumnWidth(6, 280);
  sheet.setColumnWidth(7, 130);
  sheet.setColumnWidth(8, 320);
}

function rows(spreadsheet, sheetName, headerRows) {
  const sheet = spreadsheet.getSheetByName(sheetName);
  if (!sheet) throw new Error(`нет листа «${sheetName}»`);
  return sheet.getDataRange().getValues().slice(headerRows);
}

function text(value) {
  return String(value).trim();
}

function json(payload) {
  return ContentService.createTextOutput(JSON.stringify(payload)).setMimeType(ContentService.MimeType.JSON);
}

// Проверка в редакторе: выберите функцию и нажмите «Выполнить».
function test() {
  const catalog = readCatalog();
  console.log(`Категорий: ${catalog.categories.length}, артикулов: ${catalog.articles.length}`);
}

// ───────────────────────── Макеты на Яндекс Диске ─────────────────────────
//
// После отправки заявки её строка на «Заявках» получает в колонке G «В очереди» и ставится разовый триггер.
// Фоновый запуск (buildPendingLayouts) копирует макет каждого артикула заявки в папку заявки на Диске,
// публикует папку, пишет ссылку, статус и проблемы в F–H и шлёт ссылку в Telegram.
// Какой файл — макет артикула: колонка H «Макет» на листе артикулов, а если она пуста — правило имени
// «<префикс>_<артикул>_….jpg» (resolveLayout) с префиксом компании артикула.
// У каждой компании свой файл, даже если номер и этикетка те же (ГФ 15053 и СВ 15053); один файл копируется один раз.
// Папка одна на заявку, без разделения по компаниям: макеты уходят на согласование одним письмом.

// Макеты лежат по папкам: <корень>/<префикс компании>/<префикс>_<артикул>/ — в папке макета все версии:
// картинка JPEG (её берут в заявки), PDF и спуск с тем же именем (решение от 10.12.2026).
const LAYOUTS_DEFAULTS = {
  root: 'disk:/ФБ-ПРИНТ/Макеты',
  ordersRoot: 'disk:/ФБ-ПРИНТ/Макеты_по_заявкам'
};

// Слова в колонке G «Заявок». Ключи уходят на сайт в layouts.status.
const LAYOUT_STATUS = {
  queued: 'В очереди', building: 'Собирается', done: 'Готово',
  partial: 'Не все макеты', empty: 'Макетов нет', failed: 'Ошибка'
};
const ORDERS_LAYOUT_HEADER = ['Папка макетов', 'Макеты', 'Проблемы с макетами'];

const LAYOUT_COLUMN = 8;            // H на листах артикулов
const LAYOUT_HEADER = 'Макет';
const LAYOUT_HANDLER = 'buildPendingLayouts';
const LAYOUT_RUN_MS = 270000;       // запуск по триггеру живёт до 6 минут — оставляем запас
const LAYOUT_MAX_ATTEMPTS = 3;
const LAYOUT_COPY_BATCH = 20;
const LAYOUT_RETRY_MS = 300000;
const LAYOUT_CONTINUE_MS = 60000;
// Сколько файлов Диска просматривается в поиске макетов, не больше (общий список всего Диска).
const LAYOUT_LIST_MAX_FILES = 100000;
const LAYOUT_ALERT_EVERY_MS = 12 * 60 * 60 * 1000;
const LAYOUT_ALERT_TEXT = 'Яндекс Диск не принимает токен — макеты не собираются. Замените YANDEX_DISK_TOKEN в свойствах скрипта.';
const DISK_API = 'https://cloud-api.yandex.net/v1/disk';

// ───── Чистые функции: всё правило выбора файла и тексты. Без SpreadsheetApp, UrlFetchApp и свойств. ─────

// Ключ сравнения: обрезка, нижний регистр, «ё» → «е».
function layoutKey(value) {
  return String(value === undefined || value === null ? '' : value).trim().toLowerCase().replace(/ё/g, 'е');
}

// Имя без расширения: «ГФ_10165_3_80x120.jpg» → «ГФ_10165_3_80x120»; «.hidden» → «.hidden».
function fileStem(fileName) {
  const name = String(fileName === undefined || fileName === null ? '' : fileName);
  const dot = name.lastIndexOf('.');
  return dot > 0 ? name.slice(0, dot) : name;
}

// { prefix, sku } из имени файла: части имени без расширения через «_», первая — префикс, вторая — артикул.
// Меньше двух частей или пустая часть — null. «ГФ_10338_D80.jpg» → { prefix: 'ГФ', sku: '10338' }.
// Регистр не меняется: «гф_10165.JPG» → { prefix: 'гф', sku: '10165' }; сравнивают через layoutKey.
// Папка макета: «disk:/ФБ-ПРИНТ/Макеты/ГФ/ГФ_10165». middle — артикул (у макета без артикула — название через дефис).
function layoutFolder(root, prefix, middle) {
  return `${root}/${prefix}/${prefix}_${middle}`;
}

// Папка прошлых версий внутри папки макета (решение от 10.12.2026: в папке — только актуальная версия).
const LAYOUT_ARCHIVE_FOLDER = 'Архив';

// Спуск бывает и .pdf (решение от 11.12.2026). Чтобы не совпасть с обязательным PDF версии, такой спуск
// называется с пометкой: «ГФ_10165_4_80x120_спуск.pdf». Спуск другого типа — как раньше: «ГФ_10165_4_80x120.ai».
const LAYOUT_SOURCE_MARK = '_спуск';

// Имя версии без расширения и без пометки спуска: по нему файлы одной версии держатся вместе.
function versionStem(fileName) {
  return fileStem(fileName).replace(new RegExp(`${LAYOUT_SOURCE_MARK}$`, 'i'), '');
}

// Файл — спуск: не картинка и не PDF версии (PDF с пометкой «_спуск» — спуск).
function isSourceFile(fileName) {
  const ext = fileExt(fileName);
  if (['jpg', 'jpeg'].includes(ext)) return false;
  return ext !== 'pdf' || versionStem(fileName) !== fileStem(fileName);
}

// Имя файла части версии stem: картинка — .jpg, PDF — .pdf, спуск — своё расширение, спуск-PDF — с пометкой.
function layoutPartName(stem, kind, uploadName) {
  if (kind === 'layout') return `${stem}.jpg`;
  if (kind === 'pdf') return `${stem}.pdf`;
  const ext = fileExt(uploadName);
  return ext === 'pdf' ? `${stem}${LAYOUT_SOURCE_MARK}.pdf` : `${stem}.${ext}`;
}

// Файлы прямо в папке (без вложенных): [{ name, path }]. Нет папки — [].
function folderFiles(folder) {
  const files = [];
  let offset = 0;
  for (;;) {
    const reply = diskRequest('get', '/resources', { path: folder, limit: 1000, offset, fields: '_embedded.items.name,_embedded.items.path,_embedded.items.type,_embedded.total' });
    if (reply.code === 404) return files;
    if (reply.code >= 300) diskFail(reply, `Папка ${folder}`);
    const embedded = reply.body._embedded || {};
    const items = embedded.items || [];
    items.filter(item => item.type === 'file').forEach(item => files.push({ name: item.name, path: item.path }));
    offset += items.length;
    if (!items.length || offset >= (Number(embedded.total) || 0)) return files;
  }
}

// Всё в папке макета, кроме файлов версии keepStem, — в её «Архив». Возвращает имена перенесённых.
function archiveOlderVersions(folder, keepStem) {
  const keep = layoutKey(keepStem);
  const old = folderFiles(folder).filter(file => layoutKey(versionStem(file.name)) !== keep);
  if (!old.length) return [];
  const archive = `${folder}/${LAYOUT_ARCHIVE_FOLDER}`;
  ensureDiskFolder(archive);
  return old.filter(file => {
    const reply = diskRequest('post', '/resources/move', { from: file.path, path: `${archive}/${file.name}`, overwrite: 'false' });
    if (reply.code === 201 || reply.code === 202) return true;
    console.warn(`${file.name} не перенесён в архив: ${reply.code}`);
    return false;
  }).map(file => file.name);
}

// Самая новая версия в «Архиве» макета, старше которой below нет: { version, stem, file, pdf, source } или null.
// file — картинка (jpg/jpeg), pdf — .pdf, source — остальное с тем же именем.
function previousFromArchive(folder, below) {
  const files = folderFiles(`${folder}/${LAYOUT_ARCHIVE_FOLDER}`);
  const versions = files.map(file => layoutFileVersion(file.name)).filter(version => version < below);
  if (!versions.length) return null;
  const version = Math.max(...versions);
  const pictures = files.filter(file => layoutFileVersion(file.name) === version && ['jpg', 'jpeg'].includes(fileExt(file.name)));
  if (!pictures.length) return null;
  const stem = fileStem(pictures[0].name);
  const part = test => (files.find(file => layoutKey(versionStem(file.name)) === layoutKey(stem) && test(file.name)) || {}).name || '';
  return { version, stem, file: pictures[0].name, pdf: part(name => fileExt(name) === 'pdf' && !isSourceFile(name)), source: part(isSourceFile) };
}

// Файлы версии stem — из «Архива» обратно в папку макета (после удаления более новой версии).
function restoreFromArchive(folder, stem) {
  const key = layoutKey(stem);
  folderFiles(`${folder}/${LAYOUT_ARCHIVE_FOLDER}`).filter(file => layoutKey(versionStem(file.name)) === key).forEach(file => {
    const reply = diskRequest('post', '/resources/move', { from: file.path, path: `${folder}/${file.name}`, overwrite: 'false' });
    if (reply.code >= 300 && reply.code !== 202) console.warn(`${file.name} не возвращён из архива: ${reply.code}`);
  });
}

function parseLayoutName(fileName) {
  const parts = fileStem(String(fileName === undefined || fileName === null ? '' : fileName).trim()).split('_');
  if (parts.length < 2) return null;
  const prefix = parts[0].trim();
  const sku = parts[1].trim();
  if (!prefix || !sku) return null;
  return { prefix, sku };
}

function byPath(a, b) {
  return a.path < b.path ? -1 : a.path > b.path ? 1 : 0;
}

// Файл для артикула — только по колонке H «Макет»: по номеру в имени файл не ищется (это ненадёжно).
// Возвращает { file: { name, path } | null, problem: '' | 'missing' | 'notFound', candidates: [имена] }.
//  H заполнена: файл с таким именем (layoutKey) есть — он; нет — 'notFound', candidates — [значение H].
//  H пуста — 'missing'.
function resolveLayout(sku, layout, files) {
  const value = String(layout === undefined || layout === null ? '' : layout).trim();
  if (!value) return { file: null, problem: 'missing', candidates: [] };
  const wanted = layoutKey(value);
  const file = files.filter(item => layoutKey(item.name) === wanted).sort(byPath)[0];
  return file ? { file, problem: '', candidates: [] } : { file: null, problem: 'notFound', candidates: [value] };
}

// Подпись артикула в сообщениях: «ГФ 10165».
function articleLabel(prefix, sku) {
  return `${String(prefix).trim()} ${String(sku).trim()}`.trim();
}

// План копирования для заявки.
// lines — [{ company, sku }] (company — название, как в заявке); layouts — Map 'companyId/sku' → значение H;
// companies — readCompanies(); files — [{ name, path }].
// Повторы артикула одной компании считаются один раз; один исходный файл копируется один раз.
// Позиция неизвестной компании — проблема 'missing' с подписью «{company} {sku}».
// Возвращает { total, copies: [{ label, from, name }], problems: [{ label, kind, candidates }] } в порядке заявки.
function planLayoutCopies(lines, layouts, companies, files) {
  const byName = new Map(companies.map(company => [company.name, company]));
  const seen = new Set();
  const sources = new Set();
  const copies = [];
  const problems = [];
  lines.forEach(line => {
    const companyName = String(line.company ?? '').trim();
    const sku = String(line.sku ?? '').trim();
    if (!sku) return;
    const company = byName.get(companyName);
    const key = company ? `${company.id}/${sku}` : `?${companyName}/${sku}`;
    if (seen.has(key)) return;
    seen.add(key);
    if (!company) {
      problems.push({ label: articleLabel(companyName, sku), kind: 'missing', candidates: [] });
      return;
    }
    const label = articleLabel(company.layoutPrefix, sku);
    const layout = layouts && typeof layouts.get === 'function' ? layouts.get(key) : '';
    const result = resolveLayout(sku, layout || '', files);
    if (!result.file) {
      problems.push({ label, kind: result.problem, candidates: result.candidates });
      return;
    }
    if (sources.has(result.file.path)) return;
    sources.add(result.file.path);
    copies.push({ label, from: result.file.path, name: result.file.name });
  });
  return { total: seen.size, copies, problems };
}

// Текст проблемы для колонки H «Заявок» и Telegram:
// missing → «ГФ 10003», conflict → «ГФ 10165 — несколько файлов», notFound → «СВ 15053 — нет файла «…»»,
// failed (копирование не удалось) → «ГФ 10165 — {reason}».
function problemLabel(problem) {
  const candidates = problem.candidates || [];
  if (problem.kind === 'conflict') return `${problem.label} — несколько файлов`;
  if (problem.kind === 'notFound') return `${problem.label} — нет файла «${candidates[0] || ''}»`;
  if (problem.kind === 'failed') return `${problem.label} — ${problem.reason || 'не скопирован'}`;
  return problem.label;
}

// Ключ LAYOUT_STATUS по слову из колонки G; неизвестное или пустое — ''.
function layoutStatusCode(cellValue) {
  const word = String(cellValue === undefined || cellValue === null ? '' : cellValue).trim();
  if (!word) return '';
  return Object.keys(LAYOUT_STATUS).find(key => LAYOUT_STATUS[key] === word) || '';
}

// «FB-0042 от 09.11.2026 18.10.05» — номер и время отправки по Москве; время различает повторно выданные номера.
// Символы / \ : * ? " < > | заменяются на «-».
function orderFolderName(number, timeText) {
  return `${String(number).trim()} ${String(timeText || '').trim()}`.trim().replace(/[/\\:*?"<>|]/g, '-');
}

// 401, 403 → 'auth'; 423, 429, 5xx → 'retry'; 404 → 'notFound'; прочие ≥400 → 'fatal'; иначе ''.
function diskErrorKind(code) {
  if (code === 401 || code === 403) return 'auth';
  if (code === 404) return 'notFound';
  if (code === 423 || code === 429 || code >= 500) return 'retry';
  if (code >= 400) return 'fatal';
  return '';
}

// Error с полем kind: 'auth' | 'retry' | 'notFound' | 'fatal'.
function DiskError(kind, message) {
  const error = new Error(message);
  error.name = 'DiskError';
  error.kind = kind;
  return error;
}

// Склонение: pluralRu(5, 'файл', 'файла', 'файлов') → «файлов».
function pluralRu(n, one, few, many) {
  const abs = Math.abs(Math.trunc(Number(n) || 0));
  const mod10 = abs % 10;
  const mod100 = abs % 100;
  if (mod10 === 1 && mod100 !== 11) return one;
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return few;
  return many;
}

// Список не длиннее maxChars: «ГФ 10001, ГФ 10002 и ещё 5».
function limitedList(items, maxChars, separator = ', ') {
  const full = items.join(separator);
  if (full.length <= maxChars) return full;
  let result = '';
  for (let count = 1; count < items.length; count++) {
    const candidate = `${items.slice(0, count).join(separator)} и ещё ${items.length - count}`;
    if (candidate.length > maxChars) break;
    result = candidate;
  }
  return result || `всего ${items.length}`.slice(0, maxChars);
}

// Сообщение в Telegram о папке макетов заявки. result — ответ buildOrderLayouts; root — папка макетов.
function layoutsMessage(number, result, root) {
  const name = field(number, 40);
  if (result.status === 'failed') {
    const reason = field(result.reason, 1000).replace(/\.+$/, '') || 'неизвестная ошибка';
    return `⚠ Макеты к заявке ${name} не собраны: ${reason}.\nПовторить — «Собрать папку» на вкладке «Заявки» (вход с паролем администратора).`
      .slice(0, TELEGRAM_TEXT_LIMIT);
  }
  const copied = Number(result.copied) || 0;
  let head;
  if (result.status === 'done') head = `Макеты к заявке ${name}: ${copied} ${pluralRu(copied, 'файл', 'файла', 'файлов')}.\n${result.url}`;
  else if (result.status === 'empty') head = `⚠ Макеты к заявке ${name}: ни одного файла не найдено в «${root}».`;
  else head = `Макеты к заявке ${name}: ${copied} из ${Number(result.total) || 0} арт.\n${result.url}`;

  const problems = result.problems || [];
  const missing = problems.filter(problem => problem.kind !== 'conflict').map(problemLabel);
  const conflicts = problems
    .filter(problem => problem.kind === 'conflict')
    .map(problem => `${problem.label} (${(problem.candidates || []).join(', ')})`);
  const room = TELEGRAM_TEXT_LIMIT - head.length - 60;
  const share = missing.length && conflicts.length ? Math.floor(room / 2) : room;
  const lines = [];
  if (missing.length) lines.push(`⚠ Нет макета: ${limitedList(missing, share)}`);
  if (conflicts.length) lines.push(`⚠ Несколько макетов: ${limitedList(conflicts, share, '; ')}`);
  return (lines.length ? `${head}\n\n${lines.join('\n')}` : head).slice(0, TELEGRAM_TEXT_LIMIT);
}

function tokenMessage() {
  return '⚠ Яндекс Диск не принял токен YANDEX_DISK_TOKEN. Макеты к заявкам не собираются, заявки ждут в очереди.\n'
    + 'Получите новый токен и замените свойство скрипта — очередь соберётся сама в течение часа.';
}

// ───── Настройки ─────

// Путь на Диске в виде «disk:/…» без «/» в конце.
function diskPath(value) {
  let path = String(value || '').trim().replace(/\/+$/, '');
  if (!/^disk:/.test(path)) path = `disk:${path.startsWith('/') ? '' : '/'}${path}`;
  return path;
}

// Ключ сравнения путей: регистр на Диске не важен.
function diskPathKey(path) {
  return layoutKey(diskPath(path));
}

// { token, root, ordersRoot, error }; error — если папка заявок совпадает с папкой макетов или лежит внутри неё
// (копии нашлись бы как макеты). Токен никуда не пишется и не логируется.
function layoutsConfig() {
  const properties = PropertiesService.getScriptProperties();
  const root = diskPath(properties.getProperty('LAYOUTS_ROOT') || LAYOUTS_DEFAULTS.root);
  const ordersRoot = diskPath(properties.getProperty('LAYOUTS_ORDERS_ROOT') || LAYOUTS_DEFAULTS.ordersRoot);
  const rootKey = diskPathKey(root);
  const ordersKey = diskPathKey(ordersRoot);
  const inside = ordersKey === rootKey || ordersKey.startsWith(`${rootKey}/`);
  return {
    token: properties.getProperty('YANDEX_DISK_TOKEN') || '',
    root,
    ordersRoot,
    error: inside ? `папка заявок ${ordersRoot} совпадает с папкой макетов ${root} или лежит внутри неё — измените LAYOUTS_ORDERS_ROOT` : ''
  };
}

// Значения колонки H обоих листов артикулов: Map 'companyId/sku' → имя файла ('' — пусто).
// Артикул на листе дважды: берётся первое непустое значение; два разных — предупреждение в журнал.
function readArticleLayouts() {
  const spreadsheet = SpreadsheetApp.getActiveSpreadsheet();
  const layouts = new Map();
  articleEntries(spreadsheet).forEach(({ values: row, company }) => {
    const sku = text(row[2] ?? '');
    if (!sku) return;
    const key = `${company.id}/${sku}`;
    const value = text(row[LAYOUT_COLUMN - 1] ?? '');
    const known = layouts.get(key);
    if (!value) {
      if (known === undefined) layouts.set(key, '');
    } else if (!known) {
      layouts.set(key, value);
    } else if (layoutKey(known) !== layoutKey(value)) {
      console.warn(`«${ARTICLES_SHEET}», ${company.prefix} ${sku}: в колонке «${LAYOUT_HEADER}» разные файлы «${known}» и «${value}» — берётся первый`);
    }
  });
  return layouts;
}

// ───── Клиент Яндекс Диска ─────

// Адрес запроса. Токен уходит только на cloud-api.yandex.net: чужой адрес операции не принимается.
function diskUrl(resource, query) {
  const url = /^https:\/\//.test(resource) ? resource : DISK_API + resource;
  if (!url.startsWith('https://cloud-api.yandex.net/')) throw DiskError('fatal', 'Яндекс Диск вернул неожиданный адрес операции');
  const params = Object.keys(query || {})
    .filter(key => query[key] !== undefined && query[key] !== null)
    .map(key => `${encodeURIComponent(key)}=${encodeURIComponent(query[key])}`);
  return params.length ? `${url}${url.includes('?') ? '&' : '?'}${params.join('&')}` : url;
}

// Параметры запроса для UrlFetchApp.fetchAll. Нет токена — DiskError('auth').
// body — JSON тела запроса (например, свойства файла для PATCH); нет — запрос без тела.
function diskRequestParams(method, resource, query, body) {
  const token = PropertiesService.getScriptProperties().getProperty('YANDEX_DISK_TOKEN');
  if (!token) throw DiskError('auth', 'не задан YANDEX_DISK_TOKEN');
  const params = {
    url: diskUrl(resource, query),
    method,
    headers: { Authorization: `OAuth ${token}` },
    muteHttpExceptions: true
  };
  if (body !== undefined) Object.assign(params, { contentType: 'application/json', payload: JSON.stringify(body) });
  return params;
}

// Ответ Диска как { code, body } (body — JSON или {}).
function diskReply(response) {
  const code = response.getResponseCode();
  let body = {};
  try {
    body = JSON.parse(response.getContentText() || '{}') || {};
  } catch (error) {
    body = {};
  }
  return { code, body };
}

// Любой успешный ответ Диска снимает предупреждение о токене.
function clearLayoutAlert(replies) {
  if (!replies.some(reply => reply.code >= 200 && reply.code < 300)) return;
  const properties = PropertiesService.getScriptProperties();
  if (properties.getProperty('LAYOUT_ALERT')) properties.deleteProperty('LAYOUT_ALERT');
}

// { code, body }; на HTTP-ошибках не бросает. Нет токена — DiskError('auth'); сбой сети — DiskError('retry').
function diskRequest(method, resource, query, body) {
  const { url, ...options } = diskRequestParams(method, resource, query, body);
  let response;
  try {
    response = UrlFetchApp.fetch(url, options);
  } catch (error) {
    throw DiskError('retry', `Яндекс Диск недоступен: ${error.message}`);
  }
  const reply = diskReply(response);
  clearLayoutAlert([reply]);
  return reply;
}

// Несколько запросов разом. Сбой сети — DiskError('retry').
function diskFetchAll(requests) {
  let responses;
  try {
    responses = UrlFetchApp.fetchAll(requests);
  } catch (error) {
    throw DiskError('retry', `Яндекс Диск недоступен: ${error.message}`);
  }
  const replies = responses.map(diskReply);
  clearLayoutAlert(replies);
  return replies;
}

// Бросает DiskError по ответу с ошибкой.
function diskFail(reply, what) {
  const kind = diskErrorKind(reply.code) || 'fatal';
  const detail = field(reply.body.message || reply.body.description || reply.body.error, 200);
  throw DiskError(kind, `${what}: Яндекс Диск ответил ${reply.code}${detail ? ` (${detail})` : ''}`);
}

// Файлы макетов артикулов: [{ name, path }] — на любой глубине (папки компаний и макетов), кроме skipPath
// и макетов без артикула: их файлы называются как угодно и не должны найтись как макет артикула.
function listLayoutFiles(root, skipPath) {
  return scanLayoutFiles(root, skipPath).files.filter(file => !isDraftPath(file.path));
}

// Все файлы в папке макетов, с макетами без артикула: { files, extra } — extra[i] — файлы внутри extraRoots[i]
// тем же проходом (например, папки заявок). Обход папок по одной стоил бы запрос на папку, а их сотни: поэтому
// берём общий список файлов Диска (/resources/files, по 1000 за запрос) и раскладываем по папкам.
function scanLayoutFiles(root, skipPath, extraRoots = []) {
  const rootKey = diskPathKey(root);
  const skip = skipPath ? diskPathKey(skipPath) : '';
  const extraKeys = extraRoots.map(diskPathKey);
  const check = diskRequest('get', '/resources', { path: root, limit: 0, fields: 'name' });
  if (check.code === 404) throw DiskError('fatal', `Нет папки макетов ${root}`);
  if (check.code >= 300) diskFail(check, 'Список макетов');
  const files = [];
  const extra = extraRoots.map(() => []);
  const limit = 1000;
  for (let offset = 0; offset < LAYOUT_LIST_MAX_FILES;) {
    const reply = diskRequest('get', '/resources/files', { limit, offset, fields: 'limit,items.name,items.path' });
    if (reply.code >= 300) diskFail(reply, 'Список макетов');
    const items = reply.body.items || [];
    items.forEach(item => {
      const key = diskPathKey(item.path);
      const file = { name: item.name, path: item.path };
      extraKeys.forEach((extraKey, index) => { if (key.startsWith(`${extraKey}/`)) extra[index].push(file); });
      if (!key.startsWith(`${rootKey}/`) || (skip && key.startsWith(`${skip}/`))) return;
      files.push(file);
    });
    // Диск может отдать меньше, чем просили: конец списка — когда страница короче его собственного limit.
    if (!items.length || items.length < (Number(reply.body.limit) || limit)) break;
    offset += items.length;
  }
  return { files, extra };
}

function parentPath(path) {
  const index = path.lastIndexOf('/');
  return index > 'disk:'.length ? path.slice(0, index) : 'disk:/';
}

// Создаёт папку; уже есть — ничего не делает; нет родителя — создаёт его и пробует ещё раз.
function ensureDiskFolder(path, retried) {
  const reply = diskRequest('put', '/resources', { path });
  if (reply.code === 201) return;
  if (reply.code === 409) {
    if (reply.body.error === 'DiskPathPointsToExistentDirectoryError') return;
    if (reply.body.error === 'DiskPathDoesntExistsError' && !retried && parentPath(path) !== 'disk:/') {
      ensureDiskFolder(parentPath(path), false);
      ensureDiskFolder(path, true);
      return;
    }
  }
  diskFail(reply, `Папка ${path}`);
}

// Имена файлов, которые уже лежат в папке заявки (чтобы прерванная сборка не копировала их снова).
function listFolderNames(path) {
  const names = new Set();
  let offset = 0;
  let total = 0;
  do {
    const reply = diskRequest('get', '/resources', {
      path, limit: 1000, offset, fields: '_embedded.items.name,_embedded.items.type,_embedded.total'
    });
    if (reply.code === 404) return names;
    if (reply.code >= 300) diskFail(reply, 'Список папки заявки');
    const embedded = reply.body._embedded || {};
    const items = embedded.items || [];
    total = Number(embedded.total) || 0;
    items.forEach(item => {
      if (item.type === 'file') names.add(item.name);
    });
    if (!items.length) break;
    offset += items.length;
  } while (offset < total);
  return names;
}

// Копирует файлы в папку заявки пачками по LAYOUT_COPY_BATCH.
// Возвращает { copied, failed: [{ label, reason }], unfinished }; unfinished — время запуска кончилось.
// Отказ токена бросает DiskError('auth').
function copyLayouts(copies, folder, deadline, skipNames) {
  const skip = skipNames || new Set();
  const failed = [];
  let copied = 0;
  const todo = copies.filter(copy => {
    if (!skip.has(copy.name)) return true;
    copied++;
    return false;
  });
  for (let start = 0; start < todo.length; start += LAYOUT_COPY_BATCH) {
    if (Date.now() > deadline - 20000) return { copied, failed, unfinished: true };
    const batch = copyBatch(todo.slice(start, start + LAYOUT_COPY_BATCH), folder, deadline);
    copied += batch.copied;
    failed.push(...batch.failed);
    if (batch.unfinished) return { copied, failed, unfinished: true };
  }
  return { copied, failed, unfinished: false };
}

// Одна пачка: 201 — готово; 202 — Диск копирует сам, опрашиваем операцию; 404 — файл пропал;
// временная ошибка — один повтор через 2 с.
function copyBatch(batch, folder, deadline) {
  const failed = [];
  const operations = [];
  let copied = 0;
  const request = copy => diskRequestParams('post', '/resources/copy', { from: copy.from, path: `${folder}/${copy.name}`, overwrite: 'true' });
  let pending = batch.map(copy => ({ copy, tries: 0 }));
  while (pending.length) {
    const replies = diskFetchAll(pending.map(item => request(item.copy)));
    const again = [];
    replies.forEach((reply, index) => {
      const item = pending[index];
      const kind = diskErrorKind(reply.code);
      if (reply.code === 201) copied++;
      else if (reply.code === 202 && reply.body.href) operations.push({ copy: item.copy, href: reply.body.href });
      else if (kind === 'auth') throw DiskError('auth', `Копирование: Яндекс Диск ответил ${reply.code}`);
      else if (kind === 'notFound') failed.push({ label: item.copy.label, reason: 'файл пропал с Диска' });
      else if (kind === 'retry' && !item.tries) again.push({ copy: item.copy, tries: 1 });
      else failed.push({ label: item.copy.label, reason: `Яндекс Диск не скопировал файл (${reply.code})` });
    });
    if (again.length) Utilities.sleep(2000);
    pending = again;
  }

  let waiting = operations;
  while (waiting.length) {
    if (Date.now() > deadline) return { copied, failed, unfinished: true };
    Utilities.sleep(1000);
    const replies = diskFetchAll(waiting.map(operation => diskRequestParams('get', operation.href)));
    const next = [];
    replies.forEach((reply, index) => {
      const operation = waiting[index];
      const kind = diskErrorKind(reply.code);
      const status = reply.body.status;
      if (reply.code < 300 && status === 'success') copied++;
      else if (reply.code < 300 && status === 'failed') failed.push({ label: operation.copy.label, reason: 'Яндекс Диск не скопировал файл' });
      else if (reply.code < 300 || kind === 'retry') next.push(operation);
      else if (kind === 'auth') throw DiskError('auth', `Копирование: Яндекс Диск ответил ${reply.code}`);
      else failed.push({ label: operation.copy.label, reason: `Яндекс Диск не скопировал файл (${reply.code})` });
    });
    waiting = next;
  }
  return { copied, failed, unfinished: false };
}

// Публикует папку и возвращает публичную ссылку: открыть её может любой, у кого она есть.
function publishFolder(path) {
  const publish = diskRequest('put', '/resources/publish', { path });
  if (publish.code >= 300) diskFail(publish, 'Публикация папки');
  const info = diskRequest('get', '/resources', { path, fields: 'public_url' });
  if (info.code >= 300) diskFail(info, 'Ссылка на папку');
  if (!info.body.public_url) throw DiskError('retry', 'Яндекс Диск не вернул ссылку на папку');
  return info.body.public_url;
}

// ───── Сборка одной заявки ─────

// Возвращает { status, url, problems, copied, total, reason, unfinished }. status — ключ LAYOUT_STATUS.
// Бросает DiskError с kind 'auth' или 'retry' — их решает очередь.
// context — { config, files, layouts } (файлы и колонка H читаются один раз на запуск).
// fresh — собрать заново: файлы, которые уже есть в папке, копируются снова.
function buildOrderLayouts(number, sentAt, context, deadline, fresh) {
  const result = { status: 'failed', url: '', problems: [], copied: 0, total: 0, reason: '', unfinished: false };
  const lines = readOrderLines(number);
  if (!lines.length) return Object.assign(result, { reason: 'нет позиций на листе «Позиции заявок»' });
  const plan = planLayoutCopies(lines, context.layouts, readCompanies(), context.files);
  result.total = plan.total;
  if (!plan.copies.length) return Object.assign(result, { status: 'empty', problems: plan.problems });

  const timeText = dateMs(sentAt) === null ? '' : Utilities.formatDate(sentAt, TIME_ZONE, 'HH.mm.ss');
  const path = `${context.config.ordersRoot}/${orderFolderName(number, timeText)}`;
  ensureDiskFolder(path);
  const skipNames = fresh ? new Set() : listFolderNames(path);
  const copy = copyLayouts(plan.copies, path, deadline, skipNames);
  result.copied = copy.copied;
  if (copy.unfinished) return Object.assign(result, { status: 'building', unfinished: true });

  result.url = publishFolder(path);
  result.problems = plan.problems.concat(copy.failed.map(item => ({ label: item.label, kind: 'failed', candidates: [], reason: item.reason })));
  result.status = result.problems.length ? 'partial' : 'done';
  return result;
}

// ───── Служебные свойства очереди ─────

function readJsonProperty(name, fallback) {
  try {
    const value = JSON.parse(PropertiesService.getScriptProperties().getProperty(name) || 'null');
    return value === null ? fallback : value;
  } catch (error) {
    return fallback;
  }
}

function writeJsonProperty(name, value, empty) {
  const properties = PropertiesService.getScriptProperties();
  if (empty) properties.deleteProperty(name);
  else properties.setProperty(name, JSON.stringify(value));
}

function layoutAttempts(number) {
  return Number(readJsonProperty('LAYOUT_ATTEMPTS', {})[number]) || 0;
}

function setLayoutAttempts(number, count) {
  const attempts = readJsonProperty('LAYOUT_ATTEMPTS', {});
  if (count) attempts[number] = count;
  else delete attempts[number];
  writeJsonProperty('LAYOUT_ATTEMPTS', attempts, !Object.keys(attempts).length);
}

function isLayoutFresh(number) {
  return readJsonProperty('LAYOUT_FRESH', []).includes(number);
}

function setLayoutFresh(number, on) {
  const fresh = readJsonProperty('LAYOUT_FRESH', []).filter(item => item !== number);
  if (on) fresh.push(number);
  writeJsonProperty('LAYOUT_FRESH', fresh, !fresh.length);
}

// Заявку удалили или собрали — счётчик попыток и пометка «заново» больше не нужны.
function forgetLayoutJob(number) {
  setLayoutAttempts(number, 0);
  setLayoutFresh(number, false);
}

// Токен не принят: предупреждение для администратора на сайте и сообщение в Telegram не чаще раза в 12 часов.
function raiseLayoutAlert() {
  const properties = PropertiesService.getScriptProperties();
  properties.setProperty('LAYOUT_ALERT', LAYOUT_ALERT_TEXT);
  const sentAt = Number(properties.getProperty('LAYOUT_ALERT_SENT_AT')) || 0;
  if (Date.now() - sentAt < LAYOUT_ALERT_EVERY_MS) return;
  try {
    sendTelegram(tokenMessage());
    properties.setProperty('LAYOUT_ALERT_SENT_AT', String(Date.now()));
  } catch (error) {
    console.error(`Предупреждение о токене Яндекс Диска не отправлено: ${error.message}`);
  }
}

function sendLayoutsTelegram(text) {
  try {
    sendTelegram(text);
  } catch (error) {
    console.error(`Сообщение о макетах не отправлено: ${error.message}`);
  }
}

// ───── Очередь ─────

// Ставит заявку в очередь сборки. Нет токена — сборка выключена, колонки F–H не трогаются.
function queueLayouts(number) {
  if (!layoutsConfig().token) return;
  const sheet = ordersSheet();
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    const row = findOrderRow(sheet, number);
    if (!row) return;
    sheet.getRange(row, 6, 1, 3).setValues([['', LAYOUT_STATUS.queued, '']]);
    SpreadsheetApp.flush();
    ensureLayoutTrigger(10000);
  } finally {
    lock.releaseLock();
  }
}

// Разовый запуск сборки через delayMs, если он ещё не стоит. Ошибки — только в журнал.
function ensureLayoutTrigger(delayMs) {
  try {
    const properties = PropertiesService.getScriptProperties();
    const id = properties.getProperty('LAYOUT_TRIGGER_ID');
    if (id && ScriptApp.getProjectTriggers().some(trigger => trigger.getUniqueId() === id)) return;
    const trigger = ScriptApp.newTrigger(LAYOUT_HANDLER).timeBased().after(delayMs).create();
    properties.setProperty('LAYOUT_TRIGGER_ID', trigger.getUniqueId());
  } catch (error) {
    console.error(`Запуск сборки макетов не запланирован: ${error.message}`);
  }
}

// Обработчик триггера. Разовый триггер удаляет за собой; ежечасный (setupLayouts) не трогает.
function buildPendingLayouts(e) {
  const properties = PropertiesService.getScriptProperties();
  const id = properties.getProperty('LAYOUT_TRIGGER_ID');
  if (e && id && String(e.triggerUid) === id) {
    ScriptApp.getProjectTriggers()
      .filter(trigger => trigger.getUniqueId() === id)
      .forEach(trigger => ScriptApp.deleteTrigger(trigger));
    properties.deleteProperty('LAYOUT_TRIGGER_ID');
  }
  const result = runLayoutQueue({ deadline: Date.now() + LAYOUT_RUN_MS });
  console.log(layoutQueueSummary(result));
  return result;
}

// Заявки с «В очереди» или «Собирается» в колонке G, сверху вниз.
function pendingLayoutRows() {
  const sheet = ordersSheet();
  const last = sheet.getLastRow();
  if (last < 2) return [];
  return sheet.getRange(2, 1, last - 1, 8).getValues()
    .map(values => {
      const sentAtMs = dateMs(values[1]);
      const number = text(values[0] ?? '');
      return { number, sentAt: values[1], sentAtMs, status: layoutStatusCode(values[6]), key: `${number}|${sentAtMs}` };
    })
    .filter(item => /^FB-\d+/.test(item.number) && (item.status === 'queued' || item.status === 'building'));
}

// Пишет F–H строки заявки: cells — { status, url, problems }, поле undefined — ячейка не меняется.
// Строку ищет заново по номеру и дате (после удалений строки сдвигаются). Строки нет — false.
// expect — какой статус должен стоять в G. Другой — ничего не пишет и возвращает false:
// так конец сборки не затирает «В очереди», если админ нажал «Пересобрать папку» во время сборки.
function setLayoutCells(number, sentAtMs, cells, expect) {
  const sheet = ordersSheet();
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    const row = findOrderRow(sheet, number, sentAtMs);
    if (!row) return false;
    const range = sheet.getRange(row, 6, 1, 3);
    const current = range.getValues()[0];
    if (expect && layoutStatusCode(current[1]) !== expect) return false;
    range.setValues([[
      cells.url === undefined ? current[0] : cellText(String(cells.url)),
      cells.status === undefined ? current[1] : LAYOUT_STATUS[cells.status],
      cells.problems === undefined ? current[2] : cellText(cells.problems.map(problemLabel).join(', ').slice(0, 45000))
    ]]);
    SpreadsheetApp.flush();
    return true;
  } finally {
    lock.releaseLock();
  }
}

// Сборка не удалась окончательно: «Ошибка» в G и сообщение в Telegram.
function failLayouts(item, reason) {
  if (!setLayoutCells(item.number, item.sentAtMs, { status: 'failed', url: '', problems: [] }, 'building')) return;
  forgetLayoutJob(item.number);
  sendLayoutsTelegram(layoutsMessage(item.number, { status: 'failed', reason }, ''));
}

// Заявки со статусом «В очереди» (и зависшие «Собирается») сверху вниз до deadline.
// Возвращает { processed: [номер…], remaining, stopped: '' | 'auth' | 'deadline' | 'busy' | 'config' }.
// Документная блокировка отдельна от блокировки скрипта: заявки и удаление не ждут долгую сборку.
function runLayoutQueue(options) {
  const deadline = (options && options.deadline) || Date.now() + LAYOUT_RUN_MS;
  const lock = LockService.getDocumentLock();
  if (!lock.tryLock(1000)) return { processed: [], remaining: -1, stopped: 'busy' };
  try {
    const processed = [];
    const stopped = layoutQueue(deadline, processed);
    return { processed, remaining: pendingLayoutRows().length, stopped };
  } finally {
    lock.releaseLock();
  }
}

function layoutQueue(deadline, processed) {
  const config = layoutsConfig();
  const start = pendingLayoutRows();
  if (!start.length) return '';

  if (config.error) {
    start.forEach(item => {
      forgetLayoutJob(item.number);
      setLayoutCells(item.number, item.sentAtMs, { status: 'failed', url: '', problems: [] });
    });
    sendLayoutsTelegram(`⚠ Макеты не собираются: ${config.error}.\nЗаявки: ${limitedList(start.map(item => item.number), 2000)}.`);
    return 'config';
  }

  // «Собирается» под нашей документной блокировкой — значит, прошлый запуск оборвался.
  start.filter(item => item.status === 'building').forEach(item => {
    const attempts = layoutAttempts(item.number) + 1;
    if (attempts >= LAYOUT_MAX_ATTEMPTS) {
      failLayouts(item, 'сборка несколько раз прервалась');
    } else {
      setLayoutAttempts(item.number, attempts);
      setLayoutCells(item.number, item.sentAtMs, { status: 'queued' });
    }
  });

  const tried = new Set();
  let context = null;
  for (;;) {
    const item = pendingLayoutRows().find(row => row.status === 'queued' && !tried.has(row.key));
    if (!item) return '';
    if (Date.now() >= deadline - 30000) {
      ensureLayoutTrigger(LAYOUT_CONTINUE_MS);
      return 'deadline';
    }
    tried.add(item.key);
    if (!setLayoutCells(item.number, item.sentAtMs, { status: 'building' })) continue;
    let result;
    try {
      if (!context) context = { config, files: listLayoutFiles(config.root, config.ordersRoot), layouts: readArticleLayouts() };
      result = buildOrderLayouts(item.number, item.sentAt, context, deadline, isLayoutFresh(item.number));
    } catch (error) {
      const stop = handleLayoutError(item, error);
      if (stop) return stop;
      continue;
    }
    if (result.unfinished) {
      // Скопированное в этом запуске уже свежее: продолжение пропустит эти файлы.
      if (setLayoutCells(item.number, item.sentAtMs, { status: 'queued' }, 'building')) setLayoutFresh(item.number, false);
      ensureLayoutTrigger(LAYOUT_CONTINUE_MS);
      return 'deadline';
    }
    // Не записалось — заявку удалили или снова поставили в очередь: её пометки не трогаем.
    if (!setLayoutCells(item.number, item.sentAtMs, { status: result.status, url: result.url, problems: result.problems }, 'building')) continue;
    forgetLayoutJob(item.number);
    processed.push(item.number);
    sendLayoutsTelegram(layoutsMessage(item.number, result, config.root));
  }
}

// Ошибка сборки одной заявки. Возвращает причину остановки очереди или '' — идти дальше.
function handleLayoutError(item, error) {
  const kind = error && error.kind;
  if (kind === 'auth') {
    setLayoutCells(item.number, item.sentAtMs, { status: 'queued' }, 'building');
    raiseLayoutAlert();
    console.error(`Макеты заявки ${item.number}: ${error.message}`);
    return 'auth';
  }
  if (kind === 'retry') {
    const attempts = layoutAttempts(item.number) + 1;
    console.error(`Макеты заявки ${item.number}, попытка ${attempts}: ${error.message}`);
    if (attempts < LAYOUT_MAX_ATTEMPTS) {
      setLayoutAttempts(item.number, attempts);
      setLayoutCells(item.number, item.sentAtMs, { status: 'queued' }, 'building');
      ensureLayoutTrigger(LAYOUT_RETRY_MS);
    } else {
      failLayouts(item, error.message);
    }
    return '';
  }
  console.error(`Макеты заявки ${item.number}: ${error && error.stack || error}`);
  failLayouts(item, (error && error.message) || String(error));
  return '';
}

function layoutQueueSummary(result) {
  const reasons = {
    busy: 'Сборка уже идёт в другом запуске — попробуйте через несколько минут.',
    auth: LAYOUT_ALERT_TEXT,
    deadline: 'Время запуска кончилось — остальное соберётся само в течение минуты.',
    config: 'Сборка выключена: неверные папки в свойствах скрипта, подробности — в журнале и Telegram.'
  };
  const lines = [`Собрано заявок: ${result.processed.length}.`];
  if (result.remaining > 0) lines.push(`В очереди: ${result.remaining}.`);
  if (reasons[result.stopped]) lines.push(reasons[result.stopped]);
  return lines.join('\n');
}

// ───── Пересобрать папку ─────

// Ответ на rebuildLayouts. Роль проверяется на каждом запросе.
function rebuildLayoutsReply(request, role) {
  if (role !== 'admin') return { error: ADMIN_REQUIRED };
  const number = field(request.number, 40);
  if (!/^FB-\d+/.test(number)) return { error: INVALID_ORDER_NUMBER };
  if (!layoutsConfig().token) return { error: LAYOUTS_NOT_CONFIGURED };
  try {
    return { ok: true, number, layouts: rebuildLayouts(number) };
  } catch (error) {
    if (error.code === 'ORDER_NOT_FOUND') return { error: orderNotFound(number) };
    console.error(error);
    return { error: { code: 'LAYOUTS_QUEUE_FAILED', message: `Не удалось поставить сборку макетов в очередь: ${error.message}` } };
  }
}

// Ставит самую нижнюю заявку с этим номером в очередь заново: G «В очереди», H пусто, ссылка в F остаётся.
// Сборка пойдёт с fresh = true: файлы в папке заявки копируются снова.
// Возвращает layouts для сайта; нет заявки — Error с code = 'ORDER_NOT_FOUND'.
function rebuildLayouts(number) {
  const sheet = ordersSheet();
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    const row = findOrderRow(sheet, number);
    if (!row) throw codedError('ORDER_NOT_FOUND', `Заявка ${number} не найдена`);
    const url = text(sheet.getRange(row, 6).getValue() ?? '');
    sheet.getRange(row, 7, 1, 2).setValues([[LAYOUT_STATUS.queued, '']]);
    SpreadsheetApp.flush();
    setLayoutAttempts(number, 0);
    setLayoutFresh(number, true);
    ensureLayoutTrigger(10000);
    return { status: 'queued', url, problems: [] };
  } finally {
    lock.releaseLock();
  }
}

// ───── Вкладка «Артикулы» у администратора ─────
// Сайт показывает каждый артикул с его макетом: имя файла, ссылку на файл в Яндекс Диске и превью.
// Файлы не публикуются. Ссылка открывает файл у того, кто вошёл в этот аккаунт Яндекса,
// а превью скрипт сам скачивает с токеном и отдаёт сайту картинкой.

const LAYOUT_PREVIEW_SIZE = 'M';         // около 300 px по ширине: хватает для карточки
const LAYOUT_PREVIEW_SIZES = ['M', 'XL']; // XL — около 800 px, для просмотра макета крупно
const LAYOUT_PREVIEW_BATCH = 12;         // превью за один запрос сайта
const LAYOUT_PREVIEW_CACHE_S = 21600;    // готовое превью лежит в кэше 6 часов
const LAYOUT_PREVIEW_CACHE_MAX = 100000; // CacheService хранит до 100 КБ на значение; больше — не кэшируем
const DISK_WEB = 'https://disk.yandex.ru/client/disk';

// Ссылка на файл в веб-интерфейсе Яндекс Диска: папка файла с открытым просмотром самого файла.
// 'disk:/ФБ-ПРИНТ/Макеты/ГФ_10165.jpg' → https://disk.yandex.ru/client/disk/ФБ-ПРИНТ/Макеты?idApp=client&dialog=slider&idDialog=%2Fdisk%2F…
function layoutWebUrl(path) {
  const relative = diskPath(path).replace(/^disk:\/?/, '');
  const folder = relative.split('/').slice(0, -1).map(encodeURIComponent).join('/');
  return `${DISK_WEB}/${folder}?idApp=client&dialog=slider&idDialog=${encodeURIComponent(`/disk/${relative}`)}`;
}

// Строки вкладки «Артикулы». entries — строки листа «Артикулы» [{ company, row, values }] (articleEntries),
// columns — номера столбцов «Машина» и «Печать» с нуля, -1 — столбца нет; files — [{ name, path }] из папки
// макетов. Макет выбирается тем же правилом, что и при сборке папки заявки.
// row — номер строки на листе, чтобы найти артикул в таблице.
function articleLayoutList(entries, files, columns = { machine: -1, print: -1 }) {
  const list = [];
  entries.forEach(({ company, row: rowNumber, values: row }) => {
    {
      const sku = text(row[2] ?? '');
      if (!sku) return;
      const found = resolveLayout(sku, row[LAYOUT_COLUMN - 1], files);
      list.push({
        companyId: company.id,
        row: rowNumber,
        sku,
        name: text(row[5] ?? ''),
        size: text(row[3] ?? ''),
        category: text(row[0] ?? ''),
        color: text(row[4] ?? ''),
        machine: columns.machine < 0 ? '' : text(row[columns.machine] ?? ''),
        print: columns.print < 0 ? '' : text(row[columns.print] ?? ''),
        layoutCell: text(row[LAYOUT_COLUMN - 1] ?? ''),
        layout: found.file ? found.file.name : '',
        version: found.file ? layoutFileVersion(found.file.name) : null,
        path: found.file ? found.file.path : '',
        url: found.file ? layoutWebUrl(found.file.path) : '',
        problem: found.problem,
        candidates: found.candidates
      });
    }
  });
  return list;
}

// Ответ на articleLayouts. Только администратору.
// Категории листа «Категории» для окна артикула: [{ id, size, color, customer }].
function articleCategories(spreadsheet) {
  const customerAt = sheetHeader(spreadsheet.getSheetByName('Категории')).indexOf('Заказчик');
  return rows(spreadsheet, 'Категории', 1).filter(row => text(row[0])).map(row => ({
    id: text(row[0]),
    size: text(row[1]),
    color: text(row[2]),
    customer: customerAt < 0 ? '' : text(row[customerAt] ?? '')
  }));
}

function articleLayoutsReply(role) {
  if (role !== 'admin') return { error: ADMIN_REQUIRED };
  const config = layoutsConfig();
  if (!config.token) return { error: LAYOUTS_NOT_CONFIGURED };
  try {
    const spreadsheet = SpreadsheetApp.getActiveSpreadsheet();
    const files = listLayoutFiles(config.root, config.ordersRoot);
    const sheet = articlesSheet(spreadsheet);
    const columns = articleExtraColumns(sheet);
    const articles = articleLayoutList(articleEntries(spreadsheet), files, columns);
    // Столбец «Версия» — по найденным файлам, у всех строк листа (у строк без файла — пусто).
    // Не записалось — список всё равно отдаём.
    try {
      const byRow = new Map(articles.map(item => [item.row, item.version]));
      const count = Math.max(sheet.getLastRow() - 2, 0);
      const versions = Array.from({ length: count }, (_, index) => (byRow.get(index + 3) ?? ''));
      writeArticleVersions(sheet, columns.version, versions);
    } catch (error) {
      console.warn(`Версии макетов не записаны: ${error.message}`);
    }
    return {
      ok: true,
      role,
      companies: readCompanies().map(({ id, name, customer }) => ({ id, name, customer })),
      files: files.length,
      // Имена файлов — для подсказки в поле «Макет» формы артикула.
      fileNames: files.map(file => file.name).sort(),
      // Машины и их краски — для списков «Машина» и «Печать» формы артикула.
      machines: readMachines(spreadsheet),
      // Варианты с листа «Пиклисты»: «Печать» — для списка печати. Нет листа — null.
      picklists: readPicklists(spreadsheet),
      // Категории для списка «Категория» окна артикула: номер, размер, цветность, заказчик, без цен.
      // Не из каталога: каталог сотруднику без «Все компании» категорий не отдаёт (решение от 11.12.2026).
      categories: articleCategories(spreadsheet),
      // Заказчики — для фильтра «Заказчик» на странице «Артикулы»: компании отбираются по заказчику.
      customers: customerList(),
      articles
    };
  } catch (error) {
    console.error(error);
    const reason = error.kind === 'auth' ? LAYOUT_ALERT_TEXT : error.message;
    return { error: { code: 'ARTICLES_READ_FAILED', message: `Не удалось прочитать артикулы и макеты: ${reason}` } };
  }
}

// Путь лежит внутри папки макетов. Так через превью нельзя достать другой файл Диска.
function insideLayoutsRoot(path, root) {
  const key = diskPathKey(path);
  return key.startsWith(`${diskPathKey(root)}/`) && !key.split('/').includes('..');
}

// Превью отдаёт сам Яндекс: токен уходит только на его адреса.
function isDiskPreviewUrl(url) {
  return /^https:\/\/([a-z0-9-]+\.)*(yandex\.ru|yandex\.net)\//.test(String(url || ''));
}

function previewCacheKey(path, size) {
  const key = `preview:${size}:${diskPathKey(path)}`;
  return key.length <= 250 ? key : '';
}

// Ответ на layoutPreviews: { previews: { путь: 'data:image/…;base64,…' } }.
// size — 'M' (карточка, по умолчанию) или 'XL' (просмотр крупно); другое значение — 'M'.
// Не больше LAYOUT_PREVIEW_BATCH путей за раз. Путь вне папки макетов или без превью — пустая строка.
function layoutPreviewsReply(request, role) {
  if (role !== 'admin') return { error: ADMIN_REQUIRED };
  const config = layoutsConfig();
  if (!config.token) return { error: LAYOUTS_NOT_CONFIGURED };
  const paths = (Array.isArray(request.paths) ? request.paths : [])
    .map(path => field(path, 500))
    .filter(Boolean)
    .slice(0, LAYOUT_PREVIEW_BATCH);
  try {
    const size = LAYOUT_PREVIEW_SIZES.includes(request.size) ? request.size : LAYOUT_PREVIEW_SIZE;
    return { ok: true, size, previews: layoutPreviews(paths, config.root, config.token, size) };
  } catch (error) {
    console.error(error);
    const reason = error.kind === 'auth' ? LAYOUT_ALERT_TEXT : error.message;
    return { error: { code: 'LAYOUT_PREVIEW_FAILED', message: `Не удалось загрузить превью макетов: ${reason}` } };
  }
}

// Сначала кэш, потом Диск: один пакет запросов за ссылками на превью, второй — за самими картинками.
function layoutPreviews(paths, root, token, size = LAYOUT_PREVIEW_SIZE) {
  const cache = CacheService.getScriptCache();
  const previews = {};
  const wanted = [];
  paths.forEach(path => {
    if (Object.prototype.hasOwnProperty.call(previews, path)) return;
    previews[path] = '';
    if (!insideLayoutsRoot(path, root)) return;
    const key = previewCacheKey(path, size);
    const cached = key ? cache.get(key) : null;
    if (cached) previews[path] = cached;
    else wanted.push(path);
  });
  if (!wanted.length) return previews;

  const infos = diskFetchAll(wanted.map(path => diskRequestParams('get', '/resources', {
    path,
    preview_size: size,
    preview_crop: 'false',
    fields: 'preview'
  })));
  const denied = infos.find(reply => reply.code === 401);
  if (denied) diskFail(denied, 'Превью макетов');
  const links = [];
  infos.forEach((reply, index) => {
    const url = reply.code === 200 ? String(reply.body.preview || '') : '';
    if (isDiskPreviewUrl(url)) links.push({ path: wanted[index], url });
  });
  if (!links.length) return previews;

  let responses;
  try {
    responses = UrlFetchApp.fetchAll(links.map(link => ({
      url: link.url,
      headers: { Authorization: `OAuth ${token}` },
      muteHttpExceptions: true
    })));
  } catch (error) {
    throw DiskError('retry', `Яндекс Диск недоступен: ${error.message}`);
  }
  responses.forEach((response, index) => {
    if (response.getResponseCode() !== 200) return;
    const blob = response.getBlob();
    const type = String(blob.getContentType() || '').split(';')[0].trim();
    if (!/^image\//.test(type)) return;
    const dataUrl = `data:${type};base64,${Utilities.base64Encode(blob.getBytes())}`;
    const path = links[index].path;
    previews[path] = dataUrl;
    const key = previewCacheKey(path, size);
    if (key && dataUrl.length <= LAYOUT_PREVIEW_CACHE_MAX) {
      try {
        cache.put(key, dataUrl, LAYOUT_PREVIEW_CACHE_S);
      } catch (error) {
        console.warn(`Превью ${path} не попало в кэш: ${error.message}`);
      }
    }
  });
  return previews;
}

// ───── Изменение артикулов администратором ─────
// Строка листа артикулов: A Категория, B Площадка (ГФ/СВ по листу), C Артикул, D Размер, E Цветность,
// F Наименование, G Тираж, H Макет. Колонку G сайт не правит: при замене строки её значение сохраняется.
// Сайт присылает номер строки и артикул, который он в ней видел:
// если строку тем временем сдвинули или изменили в таблице, запись отклоняется — ничего не перепишется мимо.

const ARTICLE_COLUMNS = 8;
const ARTICLE_LIMITS = { sku: 30, name: 300, size: 60, color: 60, layout: 200, category: 20 };
// Машина и печать артикула — правее H, ищутся по заголовку в строке 2 (сейчас I и J). Список машин и их
// красок — на листе «Машины»: A «Машина», B «Краски» через запятую.
const ARTICLE_MACHINE_HEADER = 'Машина';
const ARTICLE_PRINT_COLUMN = 'Печать';
const ARTICLE_VERSION_HEADER = 'Версия';
const MACHINE_SHEET = 'Машины';

function articleError(code, message) {
  return { error: { code, message } };
}

// Заголовки строки row листа без переносов строк: «Кол-во\nв\nроле» → «Кол-во в роле».
function headerTitles(sheet, row) {
  const width = sheet ? sheet.getLastColumn() : 0;
  if (!width) return [];
  return sheet.getRange(row, 1, 1, width).getValues()[0].map(cell => text(cell).replace(/\s+/g, ' '));
}

// Номера столбцов «Машина», «Печать» и «Версия» листа артикулов с нуля; -1 — столбца нет.
function articleExtraColumns(sheet) {
  const header = headerTitles(sheet, 2);
  return {
    machine: header.indexOf(ARTICLE_MACHINE_HEADER),
    print: header.indexOf(ARTICLE_PRINT_COLUMN),
    version: header.indexOf(ARTICLE_VERSION_HEADER)
  };
}

// Столбец «Версия» (рядом с «Макетом») — версия файла макета, который нашёлся по правилу. Пишет его скрипт:
// при чтении вкладки «Артикулы» и при загрузке макета. versions — [версия | ''] по строкам с 3-й.
// Пишет, только если что-то поменялось.
function writeArticleVersions(sheet, column, versions) {
  if (column < 0 || !versions.length) return;
  const range = sheet.getRange(3, column + 1, versions.length, 1);
  const current = range.getValues().map(row => text(row[0] ?? ''));
  if (versions.every((value, index) => String(value) === current[index])) return;
  range.setValues(versions.map(value => [value]));
}

// Лист «Машины» → [{ name, paints }] в порядке строк. Нет листа или столбца «Машина» — пустой список.
function readMachines(spreadsheet) {
  const sheet = spreadsheet.getSheetByName(MACHINE_SHEET);
  if (!sheet) return [];
  const values = sheet.getDataRange().getValues();
  const header = (values[0] || []).map(cell => text(cell).replace(/\s+/g, ' '));
  const nameColumn = header.indexOf('Машина');
  const paintColumn = header.indexOf('Краски');
  if (nameColumn < 0) return [];
  return values.slice(1)
    .map(row => ({
      name: text(row[nameColumn] ?? ''),
      paints: paintColumn < 0 ? [] : text(row[paintColumn] ?? '').split(/[,;]/).map(text).filter(Boolean)
    }))
    .filter(machine => machine.name);
}

// Лист «Пиклисты»: в строке 1 — названия списков, под ними — варианты. Каждый столбец — свой список.
const PICKLIST_SHEET = 'Пиклисты';
const PICKLIST_TITLES = { color: 'Цветность', material: 'Материал', print: 'Печать' };

// { color, material, print } — варианты без пустых и повторов, в порядке листа. Нет листа или столбца —
// null: тогда значение не проверяется.
function readPicklists(spreadsheet) {
  const lists = { color: null, material: null, print: null };
  const sheet = spreadsheet.getSheetByName(PICKLIST_SHEET);
  if (!sheet) return lists;
  const values = sheet.getDataRange().getValues();
  const header = (values[0] || []).map(cell => text(cell).replace(/\s+/g, ' '));
  Object.keys(PICKLIST_TITLES).forEach(key => {
    const column = header.indexOf(PICKLIST_TITLES[key]);
    if (column < 0) return;
    const list = [];
    values.slice(1).forEach(row => {
      const value = text(row[column] ?? '');
      if (value && list.indexOf(value) < 0) list.push(value);
    });
    lists[key] = list;
  });
  return lists;
}

// Значение из пиклиста или ошибка. list === null — пиклиста нет, проверять не с чем.
function picklistProblem(list, key, value) {
  if (!list || !value || list.indexOf(value) >= 0) return '';
  const of = { color: 'Цветности', material: 'Материала', print: 'Печати' };
  return `${of[key]} «${value}» нет на листе «${PICKLIST_SHEET}». Выберите вариант из списка или добавьте новый на лист`;
}

// Машина и печать из формы артикула. Обе обязательны: без машины не собрать техтаблицу.
// Машина — с листа «Машины», печать — из её красок и из пиклиста «Печать». Ошибка — { error: текст }.
function articleMachineInput(input, machines, prints = null) {
  const machine = field(input && input.machine, 40);
  const print = field(input && input.print, 40);
  if (!machine) return { error: 'Укажите машину: без неё техтаблица по артикулу не соберётся' };
  const found = machines.find(item => item.name === machine);
  if (!found) return { error: `Машины «${machine}» нет на листе «Машины»` };
  if (!print) return { error: 'Укажите печать' };
  const unknown = picklistProblem(prints, 'print', print);
  if (unknown) return { error: unknown };
  if (found.paints.length && found.paints.indexOf(print) < 0) {
    return { error: `${machine} не печатает «${print}». Его краски: ${found.paints.join(', ')}` };
  }
  return { machine, print };
}

// Поля формы → значения строки A–H; G («Тираж») — run, его подставляет вызывающий. Ошибка — { error }.
// categories — Map номер категории → { size, color } с листа «Категории». Категория обязательна;
// размер (D) и цветность (E) берутся из неё, а не из формы: их задаёт категория.
function articleRowValues(input, company, categories, run = '') {
  const value = key => field(input && input[key], ARTICLE_LIMITS[key]);
  const sku = value('sku');
  const name = value('name');
  const category = value('category');
  if (!sku) return articleError('ARTICLE_INVALID', 'Укажите артикул');
  if (/\s/.test(sku)) return articleError('ARTICLE_INVALID', 'В артикуле не должно быть пробелов');
  if (/[_/\\]/.test(sku)) return articleError('ARTICLE_INVALID', 'В артикуле нельзя использовать «_», «/» и «\\»: по артикулу ищется файл макета');
  if (!name) return articleError('ARTICLE_INVALID', 'Укажите наименование');
  if (!category) return articleError('ARTICLE_INVALID', 'Укажите категорию: от неё зависят цена, размер и цветность');
  const own = categories.get(category);
  if (!own) return articleError('ARTICLE_INVALID', `Категории ${category} нет на листе «Категории»`);
  // У каждого заказчика свои категории: артикул компании берёт категорию только своего заказчика.
  if (own.customer && company.customer && own.customer !== company.customer) {
    return articleError('ARTICLE_INVALID', `Категория ${category} другого заказчика. Выберите категорию заказчика компании «${company.name}»`);
  }
  const asNumber = text => (/^\d{1,15}$/.test(text) ? Number(text) : text);
  return {
    values: [asNumber(category), company.layoutPrefix, asNumber(sku), own.size, own.color, name, run, value('layout')]
  };
}

// Компания по коду (префиксу) и лист «Артикулы». Ошибка — { error }.
function articleSheetOf(companyId) {
  let company;
  let sheet;
  try {
    company = readCompanies().find(item => item.id === field(companyId, 20));
    sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(ARTICLES_SHEET);
  } catch (error) {
    return { error: { code: 'ARTICLE_SAVE_FAILED', message: `Не удалось прочитать компании: ${error.message}` } };
  }
  if (!company) return { error: articleError('ARTICLE_INVALID', 'Неизвестная компания').error };
  if (!sheet) return { error: { code: 'ARTICLE_SAVE_FAILED', message: `Нет листа «${ARTICLES_SHEET}»` } };
  return { company, sheet };
}

// Номер строки с артикулом sku компании prefix (кроме skipRow) или 0. Сравнение без учёта регистра.
// withCategory — только строки, где заполнена категория (A).
function articleRowWithSku(sheet, sku, skipRow, withCategory, prefix) {
  const last = sheet.getLastRow();
  if (last < 3) return 0;
  const values = sheet.getRange(3, 1, last - 2, 3).getValues();
  const wanted = layoutKey(sku);
  for (let i = 0; i < values.length; i++) {
    const row = i + 3;
    if (row === skipRow || layoutKey(values[i][2]) !== wanted) continue;
    if (prefix !== undefined && layoutKey(values[i][1]) !== layoutKey(prefix)) continue;
    if (withCategory && !text(values[i][0])) continue;
    return row;
  }
  return 0;
}

// Строка row всё ещё та, что видел сайт: в пределах листа, артикул в C и компания в B совпадают.
function articleRowMatches(sheet, row, sku, prefix) {
  if (!Number.isInteger(row) || row < 3 || row > sheet.getLastRow()) return false;
  const [place, own] = sheet.getRange(row, 2, 1, 2).getValues()[0];
  if (prefix !== undefined && layoutKey(place) !== layoutKey(prefix)) return false;
  return layoutKey(own) === layoutKey(sku);
}

const ARTICLE_CHANGED = {
  code: 'ARTICLE_CHANGED',
  message: 'Строку артикула уже изменили или сдвинули в таблице. Обновите страницу и попробуйте снова'
};

// saveArticle: { company, row?, originalSku?, article: { category, sku, size, color, name, run, layout, machine, print } }.
// Без row — новая строка в конце листа. С row — замена строки целиком.
function saveArticleReply(request, role) {
  if (role !== 'admin') return { error: ADMIN_REQUIRED };
  const target = articleSheetOf(request.company);
  if (target.error) return { error: target.error };
  const { company, sheet } = target;
  const categories = new Map();
  try {
    const spreadsheet = SpreadsheetApp.getActiveSpreadsheet();
    const customerAt = sheetHeader(spreadsheet.getSheetByName('Категории')).indexOf('Заказчик');
    rows(spreadsheet, 'Категории', 1).forEach(row => {
      const id = text(row[0] ?? '');
      if (id) categories.set(id, { size: text(row[1] ?? ''), color: text(row[2] ?? ''), customer: customerAt < 0 ? '' : text(row[customerAt] ?? '') });
    });
  } catch (error) {
    return articleError('ARTICLE_SAVE_FAILED', `Не удалось прочитать категории: ${error.message}`);
  }
  const prepared = articleRowValues(request.article, company, categories);
  if (prepared.error) return prepared;
  // Машина и печать пишутся, только если на листе есть их столбцы и заполнен лист «Машины».
  const columns = articleExtraColumns(sheet);
  let machineInput = null;
  if (columns.machine >= 0 && columns.print >= 0) {
    const spreadsheet = SpreadsheetApp.getActiveSpreadsheet();
    const machines = readMachines(spreadsheet);
    if (machines.length) {
      machineInput = articleMachineInput(request.article, machines, readPicklists(spreadsheet).print);
      if (machineInput.error) return articleError('ARTICLE_INVALID', machineInput.error);
    }
  }
  const sku = text(prepared.values[2]);
  const editing = request.row !== undefined && request.row !== null && request.row !== '';
  const row = editing ? Number(request.row) : 0;

  const lock = LockService.getScriptLock();
  try {
    lock.waitLock(30000);
  } catch (error) {
    return articleError('ARTICLE_SAVE_FAILED', 'Таблица занята другим запросом. Попробуйте через минуту');
  }
  try {
    if (editing && !articleRowMatches(sheet, row, field(request.originalSku, ARTICLE_LIMITS.sku), company.prefix)) return { error: ARTICLE_CHANGED };
    // Повтор артикула проверяется, только если артикул новый или сменился:
    // уже существующие дубли в таблице (как 19743) правке строки не мешают.
    const changedSku = !editing || layoutKey(sku) !== layoutKey(request.originalSku);
    if (changedSku) {
      const twin = articleRowWithSku(sheet, sku, row, false, company.prefix);
      if (twin) return articleError('ARTICLE_DUPLICATE', `Артикул ${company.prefix} ${sku} уже есть на листе «${ARTICLES_SHEET}», строка ${twin}`);
    } else if (text(prepared.values[0])) {
      // Старый дубль (как 19743): калькулятор допускает у компании только одну строку артикула с категорией.
      const twin = articleRowWithSku(sheet, sku, row, true, company.prefix);
      if (twin) return articleError('ARTICLE_DUPLICATE', `Артикул ${company.prefix} ${sku} с категорией уже есть на листе «${ARTICLES_SHEET}», строка ${twin}. Без категории эту строку сохранить можно`);
    }
    const writeRow = editing ? row : Math.max(sheet.getLastRow(), 2) + 1;
    // «Тираж» (G) сайт не показывает, «Макет» (H) пишет только загрузка файла: у правленой строки — как было, у новой — пусто.
    if (editing) prepared.values[6] = sheet.getRange(row, 7).getValue();
    prepared.values[LAYOUT_COLUMN - 1] = editing ? sheet.getRange(row, LAYOUT_COLUMN).getValue() : '';
    sheet.getRange(writeRow, 1, 1, ARTICLE_COLUMNS).setValues([prepared.values]);
    if (machineInput) {
      sheet.getRange(writeRow, columns.machine + 1).setValue(machineInput.machine);
      sheet.getRange(writeRow, columns.print + 1).setValue(machineInput.print);
    }
    SpreadsheetApp.flush();
    const reply = { ok: true, company: company.id, row: writeRow, sku };
    // Макет может уже лежать на Диске (сайт встроили в готовую работу: 184 макета без артикула на листе).
    // У артикула без «Макета» ищем его файлы и прикрепляем. Не вышло — артикул всё равно сохранён.
    if (!text(prepared.values[LAYOUT_COLUMN - 1] ?? '')) {
      const found = attachExistingLayout(company, sku, text(prepared.values[3] ?? ''));
      if (found && found.file) reply.layout = found;
      else if (found && found.error) reply.layoutWarning = found.error;
    }
    return reply;
  } catch (error) {
    console.error(error);
    return articleError('ARTICLE_SAVE_FAILED', `Не удалось сохранить артикул: ${error.message}`);
  } finally {
    lock.releaseLock();
  }
}

// Макет артикула, который уже лежит на Диске: картинка «ГФ_19228_…jpg» в папке макетов (не в «Архиве»), самая новая
// версия. Файлы этой версии переезжают в папку макета артикула, прочие версии там — в «Архив»; имя встаёт в «Макет»
// и «Версию» строк артикула, на «Макеты» — строка версии («Загрузил» — «найден на Диске»), отметка о печати — из
// свойств файла. → { file, version } | { error } | null (файла нет или Диск не настроен).
function attachExistingLayout(company, sku, size) {
  const config = layoutsConfig();
  if (!config.token || config.error) return null;
  try {
    const files = listLayoutFiles(config.root, config.ordersRoot).filter(file => file.path.indexOf(`/${LAYOUT_ARCHIVE_FOLDER}/`) < 0);
    const own = files.filter(file => {
      const parsed = parseLayoutName(file.name);
      return parsed && layoutKey(parsed.prefix) === layoutKey(company.layoutPrefix) && layoutKey(parsed.sku) === layoutKey(sku);
    });
    const pictures = own.filter(file => ['jpg', 'jpeg'].includes(fileExt(file.name))).sort(byPath);
    if (!pictures.length) return null;
    const picture = pictures.reduce((best, file) => (layoutFileVersion(file.name) > layoutFileVersion(best.name) ? file : best));
    const stem = versionStem(picture.name);
    const dir = parentPath(picture.path);
    const siblings = own.filter(file => parentPath(file.path) === dir && layoutKey(versionStem(file.name)) === layoutKey(stem));
    const folder = layoutFolder(config.root, company.prefix, sku);
    ensureDiskFolder(folder);
    if (diskPathKey(dir) !== diskPathKey(folder)) {
      siblings.forEach(file => {
        const reply = diskRequest('post', '/resources/move', { from: file.path, path: `${folder}/${file.name}`, overwrite: 'false' });
        if (reply.code >= 300 && reply.code !== 202) throw new Error(`${file.name} не перенесён в папку макета: ${reply.code}`);
      });
    }
    archiveOlderVersions(folder, stem);
    const version = layoutFileVersion(picture.name);
    const pdf = (siblings.find(file => fileExt(file.name) === 'pdf' && !isSourceFile(file.name)) || {}).name || '';
    const source = (siblings.find(file => isSourceFile(file.name)) || {}).name || '';
    articleRowsWithSku(sku, company.layoutPrefix).forEach(place => {
      place.sheet.getRange(place.row, LAYOUT_COLUMN).setValue(picture.name);
      const versionColumn = articleExtraColumns(place.sheet).version;
      if (versionColumn >= 0) place.sheet.getRange(place.row, versionColumn + 1).setValue(version);
    });
    saveCurrentLayoutRow(Object.assign({
      company: company.layoutPrefix, sku, size, version, file: picture.name, pdf, source,
      by: 'найден на Диске', date: Utilities.formatDate(new Date(), TIME_ZONE, 'dd.MM.yyyy')
    }, splitPrintedMark(printedProperty(`${folder}/${picture.name}`))));
    return { file: picture.name, version };
  } catch (error) {
    console.warn(`Макет ${company.prefix} ${sku} не прикреплён: ${error.message}`);
    return { error: `Макет на Диске не прикреплён: ${error.message}` };
  }
}

// deleteArticle: { company, row, sku }. Строка удаляется целиком, строки ниже сдвигаются вверх.
function deleteArticleReply(request, role) {
  if (role !== 'admin') return { error: ADMIN_REQUIRED };
  const target = articleSheetOf(request.company);
  if (target.error) return { error: target.error };
  const { company, sheet } = target;
  const row = Number(request.row);
  const sku = field(request.sku, ARTICLE_LIMITS.sku);
  const lock = LockService.getScriptLock();
  try {
    lock.waitLock(30000);
  } catch (error) {
    return articleError('ARTICLE_DELETE_FAILED', 'Таблица занята другим запросом. Попробуйте через минуту');
  }
  try {
    if (!sku || !articleRowMatches(sheet, row, sku, company.prefix)) return { error: ARTICLE_CHANGED };
    sheet.deleteRow(row);
    SpreadsheetApp.flush();
    return { ok: true, company: company.id, row, sku };
  } catch (error) {
    console.error(error);
    return articleError('ARTICLE_DELETE_FAILED', `Не удалось удалить артикул: ${error.message}`);
  } finally {
    lock.releaseLock();
  }
}

// ───── Заказчики и компании администратором ─────
// customers — список заказчиков с компаниями; saveCustomer — новый заказчик или новое название;
// setCustomerPassword — пароль, который задал админ: на лист пишутся только соль и хеш;
// saveCompany — новая компания (префикс, название, заказчик) или смена её заказчика.

const PREFIX_PATTERN = /^[A-Za-zА-Яа-яЁё0-9]{1,6}$/;

// [{ id, name }] — для списков «Заказчик» на сайте.
function customerList() {
  return readClients().map(({ id, name }) => ({ id, name }));
}

function customersSheet() {
  const sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(CUSTOMERS_SHEET);
  if (!sheet) throw new Error(`нет листа «${CUSTOMERS_SHEET}»`);
  return sheet;
}

function companiesSheet() {
  const sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(COMPANIES_SHEET);
  if (!sheet) throw new Error(`нет листа «${COMPANIES_SHEET}»`);
  return sheet;
}

// Номер столбца (с 1) по заголовку в строке 1; нет — дописывает заголовок справа.
function headerColumn(sheet, title) {
  const header = sheetHeader(sheet);
  const index = header.indexOf(title);
  if (index >= 0) return index + 1;
  const column = header.length + 1;
  sheet.getRange(1, column).setValue(title).setFontWeight('bold');
  return column;
}

function withScriptLock(code, run) {
  const lock = LockService.getScriptLock();
  try {
    lock.waitLock(30000);
  } catch (error) {
    return articleError(code, 'Таблица занята другим запросом. Попробуйте через минуту');
  }
  try {
    const result = run();
    // Записи в таблицу — до снятия блокировки и до ответа: список, который сайт просит сразу после правки,
    // читает уже новые строки (18.12.2026: после отвязки сайт однажды получил прежний список).
    SpreadsheetApp.flush();
    return result;
  } catch (error) {
    console.error(error);
    return articleError(code, `Не удалось сохранить: ${error.message}`);
  } finally {
    lock.releaseLock();
  }
}

// customers: { customers: [{ id, name, hasPassword, companies: [{ id, name }] }], nextId }.
function customersReply(role) {
  if (role !== 'admin') return { error: ADMIN_REQUIRED };
  try {
    const companies = readCompanies();
    const customers = readClients().map(item => ({
      id: item.id,
      name: item.name,
      hasPassword: Boolean(item.salt && item.hash),
      companies: companies.filter(company => company.customer === item.id).map(({ id, name }) => ({ id, name }))
    }));
    // Номер — следующий после всех строк, системных тоже.
    const nextId = nextCustomerId(readCustomers());
    // Компании без заказчика или с заказчиком, которого нет на листе, — чтобы их не потерять.
    const known = new Set(customers.map(item => item.id));
    const orphans = companies.filter(company => !known.has(company.customer)).map(({ id, name, customer }) => ({ id, name, customer }));
    return { ok: true, customers, nextId: String(nextId), orphans };
  } catch (error) {
    console.error(error);
    return articleError('CUSTOMERS_READ_FAILED', `Не удалось прочитать заказчиков: ${error.message}`);
  }
}

// saveCustomer: { id?, name }. Без id — новый заказчик со следующим номером.
// saveCustomer: { id?, name, companies? }. companies — префиксы компаний заказчика: отмеченные переходят к нему
// (в том числе от другого заказчика), его компании не из списка остаются без заказчика. Нет поля — компании не трогаются.
function saveCustomerReply(request, role) {
  if (role !== 'admin') return { error: ADMIN_REQUIRED };
  const name = field(request.name, 100);
  if (!name) return articleError('CUSTOMER_INVALID', 'Укажите название заказчика');
  const id = field(request.id, 20);
  const wanted = Array.isArray(request.companies) ? request.companies.map(prefix => field(prefix, 20)).filter(Boolean) : null;
  return withScriptLock('CUSTOMER_SAVE_FAILED', () => {
    const sheet = customersSheet();
    const customers = readCustomers();
    if (customers.some(item => item.id !== id && layoutKey(item.name) === layoutKey(name))) {
      return articleError('CUSTOMER_INVALID', `Заказчик «${name}» уже есть`);
    }
    // Компании проверяются до записи: неизвестный префикс — ничего не пишется.
    const companies = wanted ? readCompanies() : [];
    const unknown = (wanted ?? []).filter(prefix => !companies.some(company => layoutKey(company.prefix) === layoutKey(prefix)));
    if (unknown.length) return articleError('CUSTOMER_CHANGED', `Компании ${unknown.join(', ')} уже нет на листе «${COMPANIES_SHEET}». Обновите страницу`);
    const nameColumn = headerColumn(sheet, 'Название');
    let saved = id;
    if (id) {
      const own = customers.find(item => item.id === id && !item.system);
      if (!own) return articleError('CUSTOMER_CHANGED', 'Заказчика уже нет на листе. Обновите страницу');
      sheet.getRange(own.row, nameColumn).setValue(name);
    } else {
      saved = nextCustomerId(customers);
      const row = Math.max(sheet.getLastRow(), 1) + 1;
      sheet.getRange(row, headerColumn(sheet, 'Заказчик')).setNumberFormat('@').setValue(saved);
      sheet.getRange(row, nameColumn).setValue(name);
    }
    const moved = wanted ? assignCompanies(saved, wanted) : 0;
    return { ok: true, id: saved, moved };
  });
}

// Заказчик компаний на листе «Компании»: из prefixes — customerId, прежние его компании не из списка — пусто.
// Возвращает число изменённых строк.
function assignCompanies(customerId, prefixes) {
  const sheet = companiesSheet();
  const last = sheet.getLastRow();
  if (last < 2) return 0;
  const prefixColumn = headerColumn(sheet, 'Префикс');
  const customerColumn = headerColumn(sheet, 'Заказчик');
  const keys = new Set(prefixes.map(layoutKey));
  const prefixesOnSheet = sheet.getRange(2, prefixColumn, last - 1, 1).getValues();
  const range = sheet.getRange(2, customerColumn, last - 1, 1);
  const values = range.getValues();
  let changed = 0;
  const next = values.map(([value], index) => {
    const current = text(value);
    const prefix = text(prefixesOnSheet[index][0]);
    if (!prefix) return [value];
    const target = keys.has(layoutKey(prefix)) ? customerId : current === customerId ? '' : current;
    if (target !== current) changed += 1;
    return [target];
  });
  if (changed) {
    range.setNumberFormat('@').setValues(next);
    companiesCache = null;
  }
  return changed;
}

// setCustomerPassword: { id, newPassword }. Пароль задаёт админ; на лист пишутся соль и хеш, сам пароль — нигде.
// Пароль заказчика узнаётся только по нему самому, поэтому он не может совпадать с паролем другого заказчика
// и с паролями из свойств скрипта.
function setCustomerPasswordReply(request, role) {
  if (role !== 'admin') return { error: ADMIN_REQUIRED };
  const id = field(request.id, 20);
  // Новый пароль — в newPassword: password — пароль самого админа для входа.
  const password = typeof request.newPassword === 'string' ? request.newPassword : '';
  if (password.length < PASSWORD_MIN) return articleError('PASSWORD_INVALID', `Пароль — не короче ${PASSWORD_MIN} знаков`);
  if (password.length > 100) return articleError('PASSWORD_INVALID', 'Пароль — не длиннее 100 знаков');
  if (password !== password.trim()) return articleError('PASSWORD_INVALID', 'Уберите пробелы в начале и в конце пароля');
  const properties = PropertiesService.getScriptProperties();
  if ([properties.getProperty('ADMIN_PASSWORD'), properties.getProperty('ACCESS_PASSWORD')].includes(password)) {
    return articleError('PASSWORD_INVALID', 'Этот пароль уже занят. Придумайте другой');
  }
  return withScriptLock('PASSWORD_SAVE_FAILED', () => {
    const customers = readCustomers();
    const own = customers.find(item => item.id === id && !item.system);
    if (!own) return articleError('CUSTOMER_CHANGED', 'Заказчика уже нет на листе. Обновите страницу');
    const taken = customerByPassword(password, customers.filter(item => item.id !== id));
    if (taken) return articleError('PASSWORD_INVALID', 'Этот пароль уже занят. Придумайте другой');
    const sheet = customersSheet();
    const salt = Utilities.getUuid();
    sheet.getRange(own.row, headerColumn(sheet, 'Соль')).setNumberFormat('@').setValue(salt);
    sheet.getRange(own.row, headerColumn(sheet, 'Хеш пароля')).setNumberFormat('@').setValue(passwordHash(salt, password));
    return { ok: true, id };
  });
}

// saveCompany: { prefix, name, customer, editing }. Новая компания — префикс, название и заказчик.
// Правка — только заказчик: по префиксу названы артикулы и макеты, по названию — заявки.
function saveCompanyReply(request, role) {
  if (role !== 'admin') return { error: ADMIN_REQUIRED };
  // Префикс — заглавными: «гф» и «ГФ» — один префикс, в именах файлов он заглавный.
  const prefix = field(request.prefix, 20).toUpperCase();
  const name = field(request.name, 100);
  const customer = field(request.customer, 20);
  const editing = Boolean(request.editing);
  if (!PREFIX_PATTERN.test(prefix)) return articleError('COMPANY_INVALID', 'Префикс — от 1 до 6 букв или цифр, без пробелов и «_»: им называются артикулы и макеты');
  if (!editing && !name) return articleError('COMPANY_INVALID', 'Укажите название компании');
  return withScriptLock('COMPANY_SAVE_FAILED', () => {
    if (!readClients().some(item => item.id === customer)) return articleError('COMPANY_INVALID', 'Выберите заказчика');
    const sheet = companiesSheet();
    const companies = readCompanies();
    const own = companies.find(item => layoutKey(item.prefix) === layoutKey(prefix));
    const customerColumn = headerColumn(sheet, 'Заказчик');
    // Правка: префикс — номер компании и не меняется; меняются название (если прислано) и заказчик.
    // Название переименовывается везде сразу: на листах заявок, «Артикулы» и «Макеты» стоит префикс.
    if (editing) {
      if (!own) return articleError('COMPANY_CHANGED', 'Компании уже нет на листе. Обновите страницу');
      if (name) {
        const twin = companies.find(item => item !== own && layoutKey(item.name) === layoutKey(name));
        if (twin) return articleError('COMPANY_INVALID', `Компания «${name}» уже есть, её префикс ${twin.prefix}`);
      }
      const prefixes = sheet.getRange(2, headerColumn(sheet, 'Префикс'), Math.max(sheet.getLastRow() - 1, 1), 1).getValues();
      const index = prefixes.findIndex(row => layoutKey(row[0]) === layoutKey(prefix));
      if (name) sheet.getRange(index + 2, headerColumn(sheet, 'Название')).setValue(name);
      sheet.getRange(index + 2, customerColumn).setNumberFormat('@').setValue(customer);
      companiesCache = null;
      return { ok: true, id: own.id };
    }
    if (own) return articleError('COMPANY_INVALID', `Префикс ${prefix} уже у компании «${own.name}»`);
    const twin = companies.find(item => layoutKey(item.name) === layoutKey(name));
    if (twin) return articleError('COMPANY_INVALID', `Компания «${name}» уже есть, её префикс ${twin.prefix}`);
    const row = Math.max(sheet.getLastRow(), 1) + 1;
    sheet.getRange(row, headerColumn(sheet, 'Префикс')).setNumberFormat('@').setValue(prefix);
    sheet.getRange(row, headerColumn(sheet, 'Название')).setValue(name);
    sheet.getRange(row, customerColumn).setNumberFormat('@').setValue(customer);
    companiesCache = null;
    return { ok: true, id: prefix };
  });
}

// ───── Категории администратором ─────
// Лист «Категории»: строка 1 — заголовки, строки категорий подряд, под ними примечания (без номера в A).
// Вводятся руками: A номер, B размер, C цветность, D стоимость, E минимальный тираж, F в роле, G ручьёв,
// J экстренный заказ. Формулами: H кратность (=F*G, бывает и числом), L срочный (=D*1,5),
// N «от» / P «до» — подписи, O сниженный тираж от (=F, бывает и числом), Q до (=E-1), R его цена (=D*1,35).
// Сайт меняет только вводимые ячейки, H и O; L, Q, R остаются формулами таблицы.
// Новые формулы — без дробей (=D5*3/2): в русской таблице десятичный разделитель — запятая.

const CATEGORY_SHEET = 'Категории';
const CATEGORY_WIDTH = 18; // A–R
// Материал и намотка — правее R, ищутся по заголовку в строке 1 (сейчас S и T). Калькулятор их не читает.
const CATEGORY_MATERIAL_TITLE = 'Материал';
const CATEGORY_WINDING_TITLE = 'Намотка';
const WINDING_MAX = 4;

const CATEGORY_CUSTOMER_TITLE = 'Заказчик';

// Номера столбцов «Материал», «Намотка» и «Заказчик» листа «Категории» с нуля; -1 — столбца нет.
function categoryExtraColumns(sheet) {
  const header = headerTitles(sheet, 1);
  return {
    material: header.indexOf(CATEGORY_MATERIAL_TITLE),
    winding: header.indexOf(CATEGORY_WINDING_TITLE),
    customer: header.indexOf(CATEGORY_CUSTOMER_TITLE)
  };
}

function categorySheet() {
  const sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(CATEGORY_SHEET);
  if (!sheet) throw new Error(`нет листа «${CATEGORY_SHEET}»`);
  return sheet;
}

// Номера строк категорий: подряд от строки 2, пока в A есть номер. Примечания ниже не входят.
function categoryRowNumbers(sheet) {
  const last = sheet.getLastRow();
  if (last < 2) return [];
  const ids = sheet.getRange(2, 1, last - 1, 1).getValues();
  const rowsWithId = [];
  for (let i = 0; i < ids.length; i++) {
    if (text(ids[i][0])) rowsWithId.push(i + 2);
  }
  return rowsWithId;
}

// Сколько артикулов в каждой категории: Map 'номер' → [«ГФ 10165», …].
function categoryUsage() {
  const usage = new Map();
  articleEntries().forEach(({ values: row, company }) => {
    const id = text(row[0] ?? '');
    const sku = text(row[2] ?? '');
    if (!id || !sku) return;
    if (!usage.has(id)) usage.set(id, []);
    usage.get(id).push(articleLabel(company.layoutPrefix, sku));
  });
  return usage;
}

// categoryRows: все категории для вкладки «Категории». multipleFormula / reducedFromFormula — ячейка считается формулой.
function categoryRowsReply(role) {
  if (role !== 'admin') return { error: ADMIN_REQUIRED };
  try {
    const sheet = categorySheet();
    const numbers = categoryRowNumbers(sheet);
    const usage = categoryUsage();
    if (!numbers.length) return { ok: true, categories: [], nextId: 1, customers: customerList() };
    const first = numbers[0];
    const count = numbers[numbers.length - 1] - first + 1;
    const values = sheet.getRange(first, 1, count, CATEGORY_WIDTH).getValues();
    const formulas = sheet.getRange(first, 1, count, CATEGORY_WIDTH).getFormulas();
    const optional = value => (value === '' || value === null || value === undefined ? null : value);
    const extra = categoryExtraColumns(sheet);
    const extraWidth = Math.max(extra.material, extra.winding, extra.customer) + 1;
    const extraValues = extraWidth > 0 ? sheet.getRange(first, 1, count, extraWidth).getValues() : [];
    const extraValue = (row, column) => (column < 0 ? null : optional(extraValues[row - first][column]));
    const categories = numbers.map(row => {
      const v = values[row - first];
      const f = formulas[row - first];
      const id = text(v[0]);
      const material = extraValue(row, extra.material);
      return {
        material: material === null ? '' : text(material),
        winding: extraValue(row, extra.winding),
        customer: extra.customer < 0 ? '' : text(extraValue(row, extra.customer) ?? ''),
        row,
        id,
        size: text(v[1]),
        color: text(v[2]),
        price: v[3],
        minimum: v[4],
        roll: optional(v[5]),
        lanes: optional(v[6]),
        multiple: optional(v[7]),
        multipleFormula: Boolean(f[7]),
        emergency: v[9],
        urgent: v[11],
        reducedFrom: optional(v[14]),
        reducedFromFormula: Boolean(f[14]),
        reducedTo: optional(v[16]),
        reducedPrice: optional(v[17]),
        articles: (usage.get(id) || []).length
      };
    });
    const nextId = Math.max(0, ...categories.map(item => Number(item.id)).filter(Number.isFinite)) + 1;
    // Варианты цветности и материала для списков формы категории.
    // Заказчики — для списка «Заказчик» формы категории.
    return { ok: true, categories, nextId, picklists: readPicklists(SpreadsheetApp.getActiveSpreadsheet()), customers: customerList() };
  } catch (error) {
    console.error(error);
    return articleError('CATEGORIES_READ_FAILED', `Не удалось прочитать категории: ${error.message}`);
  }
}

// Число из формы: «1,13» → 1.13, «8 000» → 8000. '' → null. Ошибка — строка с причиной.
function categoryNumber(value, label, { integer = false, optional = false } = {}) {
  const raw = String(value === undefined || value === null ? '' : value).trim().replace(/\s/g, '').replace(',', '.');
  if (!raw) return optional ? { value: null } : { error: `Укажите «${label}»` };
  const number = Number(raw);
  if (!/^\d+(\.\d+)?$/.test(raw) || !(number > 0)) return { error: `«${label}» — нужно число больше нуля` };
  if (integer && !Number.isInteger(number)) return { error: `«${label}» — нужно целое число` };
  return { value: number };
}

// Размер этикетки в одном виде, без пробелов: «80х120» (кириллическая «х», меньшая сторона первой)
// или «D110» у круглой. Понимает старые записи: «80 х 120», «120x80», «d 110». Не размер — ''.
function normalSize(value) {
  const number = '\\d+(?:,\\d+)?';
  const compact = text(value).replace(/\s+/g, '').replace(/[xX×*Х]/g, 'х').replace(/\./g, ',');
  const round = compact.match(new RegExp('^[dDдД][=-]?(' + number + ')$'));
  if (round) return 'D' + round[1];
  const sides = compact.match(new RegExp('^(' + number + ')х(' + number + ')$'));
  if (!sides) return '';
  const value1 = Number(sides[1].replace(',', '.'));
  const value2 = Number(sides[2].replace(',', '.'));
  return value1 <= value2 ? sides[1] + 'х' + sides[2] : sides[2] + 'х' + sides[1];
}

// Поля формы категории → значения. Правила те же, что у калькулятора при чтении каталога:
// иначе одна неверная категория сломала бы каталог у всех клиентов.
function categoryInput(input) {
  const data = input || {};
  const raw = field(data.size, 60);
  const color = field(data.color, 60);
  if (!raw) return { error: 'Укажите размер этикетки' };
  const size = normalSize(raw);
  if (!size) return { error: 'Размер — две стороны в миллиметрах (80х120) или диаметр круглой этикетки (D110)' };
  if (!color) return { error: 'Укажите цветность' };
  const parts = {
    price: categoryNumber(data.price, 'Стоимость'),
    emergency: categoryNumber(data.emergency, 'Экстренный заказ'),
    minimum: categoryNumber(data.minimum, 'Минимальный тираж', { integer: true }),
    roll: categoryNumber(data.roll, 'Кол-во в роле', { integer: true }),
    lanes: categoryNumber(data.lanes, 'Кол-во ручьёв', { integer: true }),
    multiple: categoryNumber(data.multiple, 'Кратность', { integer: true, optional: true }),
    reducedFrom: categoryNumber(data.reducedFrom, 'Сниженный тираж от', { integer: true, optional: true }),
    winding: categoryNumber(data.winding, 'Намотка', { integer: true, optional: true })
  };
  const failed = Object.keys(parts).find(key => parts[key].error);
  if (failed) return { error: parts[failed].error };
  if (parts.winding.value !== null && parts.winding.value > WINDING_MAX) return { error: `«Намотка» — номер от 1 до ${WINDING_MAX}` };
  const out = { size, color, material: field(data.material, 40), customer: field(data.customer, 20) };
  Object.keys(parts).forEach(key => { out[key] = parts[key].value; });
  if (out.multiple === null && (out.roll === null || out.lanes === null)) {
    return { error: 'Укажите кратность или «в роле» и «ручьёв»: без них кратность не посчитать' };
  }
  const from = out.reducedFrom === null ? out.roll : out.reducedFrom;
  if (from === null) return { error: 'Укажите «Сниженный тираж от» или «в роле»: «от» по умолчанию равно «в роле»' };
  if (from > out.minimum - 1) {
    return { error: `Сниженный тираж «от» (${from}) больше, чем «до» (${out.minimum - 1} — минимальный тираж минус один)` };
  }
  return { data: out };
}

// Пишет категорию в строку row. fresh — новая строка: ещё и формулы L, Q, R и подписи N, P.
// Материал и намотка пишутся, если на листе есть их столбцы.
function writeCategoryRow(sheet, row, id, data, fresh) {
  const blank = value => (value === null || value === undefined ? '' : value);
  sheet.getRange(row, 1, 1, 7).setValues([[Number(id), data.size, data.color, data.price, data.minimum, blank(data.roll), blank(data.lanes)]]);
  sheet.getRange(row, 10).setValue(data.emergency);
  const extra = categoryExtraColumns(sheet);
  if (extra.material >= 0) sheet.getRange(row, extra.material + 1).setValue(blank(data.material));
  if (extra.winding >= 0) sheet.getRange(row, extra.winding + 1).setValue(blank(data.winding));
  if (extra.customer >= 0) sheet.getRange(row, extra.customer + 1).setNumberFormat('@').setValue(blank(data.customer));
  if (data.multiple === null) sheet.getRange(row, 8).setFormula(`=F${row}*G${row}`);
  else sheet.getRange(row, 8).setValue(data.multiple);
  if (data.reducedFrom === null) sheet.getRange(row, 15).setFormula(`=F${row}`);
  else sheet.getRange(row, 15).setValue(data.reducedFrom);
  if (fresh) {
    sheet.getRange(row, 12).setFormula(`=D${row}*3/2`);
    sheet.getRange(row, 14).setValue('от');
    sheet.getRange(row, 16).setValue('до');
    sheet.getRange(row, 17).setFormula(`=E${row}-1`);
    sheet.getRange(row, 18).setFormula(`=D${row}*27/20`);
  }
}

// saveCategory: { row?, id?, category: { size, color, price, emergency, minimum, roll, lanes, multiple, reducedFrom, material, winding } }.
// Без row — новая категория со следующим номером, строкой сразу под последней категорией (над примечаниями).
// С row и id — правка строки, если в ней по-прежнему эта категория. Номер категории не меняется.
function saveCategoryReply(request, role) {
  if (role !== 'admin') return { error: ADMIN_REQUIRED };
  const parsed = categoryInput(request.category);
  if (parsed.error) return articleError('CATEGORY_INVALID', parsed.error);
  // Материал и намотка нужны техтаблице: обязательны, если на листе есть их столбцы.
  let extra;
  let picklists;
  try {
    extra = categoryExtraColumns(categorySheet());
    picklists = readPicklists(SpreadsheetApp.getActiveSpreadsheet());
  } catch (error) {
    return articleError('CATEGORY_SAVE_FAILED', `Не удалось сохранить категорию: ${error.message}`);
  }
  // Цветность и материал — только из пиклистов, если лист «Пиклисты» есть.
  const unknown = picklistProblem(picklists.color, 'color', parsed.data.color) ||
    (extra.material >= 0 ? picklistProblem(picklists.material, 'material', parsed.data.material) : '');
  if (unknown) return articleError('CATEGORY_INVALID', unknown);
  if (extra.material >= 0 && !parsed.data.material) return articleError('CATEGORY_INVALID', 'Укажите материал');
  if (extra.winding >= 0 && parsed.data.winding === null) return articleError('CATEGORY_INVALID', 'Укажите намотку');
  // У каждого заказчика свои категории: заказчик обязателен и должен быть на листе «Заказчики».
  if (extra.customer >= 0) {
    if (!parsed.data.customer) return articleError('CATEGORY_INVALID', 'Укажите заказчика');
    if (!readClients().some(item => item.id === parsed.data.customer)) {
      return articleError('CATEGORY_INVALID', `Заказчика ${parsed.data.customer} нет на листе «${CUSTOMERS_SHEET}»`);
    }
  }
  const editing = request.row !== undefined && request.row !== null && request.row !== '';
  const lock = LockService.getScriptLock();
  try {
    lock.waitLock(30000);
  } catch (error) {
    return articleError('CATEGORY_SAVE_FAILED', 'Таблица занята другим запросом. Попробуйте через минуту');
  }
  try {
    const sheet = categorySheet();
    const numbers = categoryRowNumbers(sheet);
    if (editing) {
      const row = Number(request.row);
      const id = field(request.id, 20);
      if (!numbers.includes(row) || text(sheet.getRange(row, 1).getValue()) !== id) {
        return articleError('CATEGORY_CHANGED', 'Строку категории уже изменили или сдвинули в таблице. Обновите страницу и попробуйте снова');
      }
      writeCategoryRow(sheet, row, id, parsed.data, false);
      SpreadsheetApp.flush();
      return { ok: true, row, id };
    }
    const ids = numbers.map(row => Number(sheet.getRange(row, 1).getValue())).filter(Number.isFinite);
    const id = String(Math.max(0, ...ids) + 1);
    const last = numbers.length ? numbers[numbers.length - 1] : 1;
    sheet.insertRowAfter(last);
    const row = last + 1;
    // Оформление (рамки, формат цен) и списки («Материал») — как у строки выше, включая столбцы правее R.
    const width = Math.max(CATEGORY_WIDTH, sheet.getLastColumn());
    if (last > 1) {
      sheet.getRange(last, 1, 1, width).copyTo(sheet.getRange(row, 1, 1, width), SpreadsheetApp.CopyPasteType.PASTE_FORMAT, false);
      sheet.getRange(last, 1, 1, width).copyTo(sheet.getRange(row, 1, 1, width), SpreadsheetApp.CopyPasteType.PASTE_DATA_VALIDATION, false);
    }
    writeCategoryRow(sheet, row, id, parsed.data, true);
    SpreadsheetApp.flush();
    return { ok: true, row, id };
  } catch (error) {
    console.error(error);
    return articleError('CATEGORY_SAVE_FAILED', `Не удалось сохранить категорию: ${error.message}`);
  } finally {
    lock.releaseLock();
  }
}

// deleteCategory: { row, id }. Только категорию без артикулов: иначе они пропадут из калькулятора.
function deleteCategoryReply(request, role) {
  if (role !== 'admin') return { error: ADMIN_REQUIRED };
  const row = Number(request.row);
  const id = field(request.id, 20);
  const lock = LockService.getScriptLock();
  try {
    lock.waitLock(30000);
  } catch (error) {
    return articleError('CATEGORY_DELETE_FAILED', 'Таблица занята другим запросом. Попробуйте через минуту');
  }
  try {
    const sheet = categorySheet();
    if (!categoryRowNumbers(sheet).includes(row) || text(sheet.getRange(row, 1).getValue()) !== id) {
      return articleError('CATEGORY_CHANGED', 'Строку категории уже изменили или сдвинули в таблице. Обновите страницу и попробуйте снова');
    }
    const used = categoryUsage().get(id) || [];
    if (used.length) {
      const shown = limitedList(used, 300);
      return articleError('CATEGORY_IN_USE', `В категории ${id} ${used.length} ${pluralRu(used.length, 'артикул', 'артикула', 'артикулов')}: ${shown}. Сначала перенесите их в другую категорию`);
    }
    sheet.deleteRow(row);
    SpreadsheetApp.flush();
    return { ok: true, row, id };
  } catch (error) {
    console.error(error);
    return articleError('CATEGORY_DELETE_FAILED', `Не удалось удалить категорию: ${error.message}`);
  } finally {
    lock.releaseLock();
  }
}

// ───── Статус заявки с сайта ─────

// setOrderStatus: { number, shipped: true | false }. «Отгружено» в колонке E или пусто («В работе»).
// Меняется самая нижняя строка с этим номером — та же, что показывает сайт.
function setOrderStatusReply(request, role) {
  if (role !== 'admin') return { error: ADMIN_REQUIRED };
  const number = field(request.number, 40);
  if (!/^FB-\d+/.test(number)) return { error: INVALID_ORDER_NUMBER };
  const shipped = request.shipped === true;
  const lock = LockService.getScriptLock();
  try {
    lock.waitLock(30000);
  } catch (error) {
    return articleError('ORDER_STATUS_FAILED', 'Таблица занята другим запросом. Попробуйте через минуту');
  }
  try {
    const sheet = ordersSheet();
    const row = findOrderRow(sheet, number);
    if (!row) return { error: orderNotFound(number) };
    sheet.getRange(row, 5).setValue(shipped ? SHIPPED : '');
    SpreadsheetApp.flush();
    return { ok: true, number, status: shipped ? 'shipped' : '' };
  } catch (error) {
    console.error(error);
    return articleError('ORDER_STATUS_FAILED', `Не удалось сменить статус заявки: ${error.message}`);
  } finally {
    lock.releaseLock();
  }
}

// ───── Письмо заказчику ─────

// Пока письмо уходит только сюда. Тот же адрес назван в окне на сайте (js/customer-email.js).
const CUSTOMER_EMAIL_TO = 'info@fb-print.ru';
// Таблица каждой заявки едет вложением (до 500 КБ), поэтому заявок в письме не больше 20.
const CUSTOMER_EMAIL_MAX = 20;
const WEEKDAYS_RU = ['воскресенье', 'понедельник', 'вторник', 'среда', 'четверг', 'пятница', 'суббота'];
const XLSX_TYPE = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

function htmlText(value) {
  return String(value).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

// «а», «а и б», «а, б и в».
function joinRu(items) {
  if (items.length < 2) return items.join('');
  return `${items.slice(0, -1).join(', ')} и ${items[items.length - 1]}`;
}

// «FB-0022 от 24.11.2026» → { short: 'FB-0022', digits: '0022', date: '24.11.2026' }.
function orderNumberParts(number) {
  const match = String(number).match(/^FB-(\d+)(?:\s+от\s+(\d{2}\.\d{2}\.\d{4}))?/);
  return { short: `FB-${match[1]}`, digits: match[1], date: match[2] || '' };
}

// Номера подряд, как пишет менеджер: первый с «FB-», остальные — только цифры; заявки одного дня — вместе.
// [FB-0022, FB-0023, FB-0024 от 24.11.2026] → «FB-0022, 0023 и 0024 от 24.11.2026».
// Разные дни: «FB-0021 от 23.11.2026 и 0022 от 24.11.2026».
function orderNumbersPhrase(numbers) {
  const groups = [];
  numbers.forEach((number, index) => {
    const parts = orderNumberParts(number);
    const label = index === 0 ? parts.short : parts.digits;
    const last = groups[groups.length - 1];
    if (last && last.date === parts.date) last.labels.push(label);
    else groups.push({ date: parts.date, labels: [label] });
  });
  return joinRu(groups.map(group => `${joinRu(group.labels)}${group.date ? ` от ${group.date}` : ''}`));
}

// Тема: «Заявки_FB-0022, 0023, 0024_от_24.11.26»; одна заявка — «Заявка_FB-0022_от_24.11.26».
function customerEmailSubject(numbers) {
  const parts = numbers.map(orderNumberParts);
  const list = parts.map((item, index) => (index === 0 ? item.short : item.digits)).join(', ');
  const dates = [...new Set(parts.map(item => item.date).filter(Boolean))].map(date => `${date.slice(0, 6)}${date.slice(8)}`);
  return `${numbers.length === 1 ? 'Заявка' : 'Заявки'}_${list}${dates.length ? `_от_${dates.join(', ')}` : ''}`;
}

// '2026-11-27' → '27/11 (пятница)'; неверная дата — ''.
function shipDateText(value) {
  const match = String(value || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return '';
  const date = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
  if (date.getUTCFullYear() !== Number(match[1]) || date.getUTCMonth() !== Number(match[2]) - 1 || date.getUTCDate() !== Number(match[3])) return '';
  return `${match[3]}/${match[2]} (${WEEKDAYS_RU[date.getUTCDay()]})`;
}

// Письмо из заявок [{ number, url, files }] в порядке выбора. files — число файлов в папке или null (не посчитали).
function customerEmail(orders, shipDate, greeting) {
  const numbers = orders.map(order => order.number);
  const many = orders.length > 1;
  const head = `${many ? 'Получены заявки' : 'Получена заявка'} ${orderNumbersPhrase(numbers)} (во вложении).`;
  const confirm = `Заказ подтверждаю. Плановая дата отгрузки ${shipDateText(shipDate)}.`;
  const layoutsHead = order => `Макеты к заявке ${order.number}${order.files === null
    ? ':'
    : `: ${order.files} ${pluralRu(order.files, 'файл', 'файла', 'файлов')}.`}`;
  const body = [`${greeting},`, '', head, confirm]
    .concat(...orders.map(order => ['', layoutsHead(order), order.url]))
    .join('\n');
  const htmlBody = [`<p>${htmlText(greeting)},</p>`, `<p>${htmlText(head)}<br>${htmlText(confirm)}</p>`]
    .concat(orders.map(order => `<p>${htmlText(layoutsHead(order))}<br><a href="${htmlText(order.url)}">${htmlText(order.url)}</a></p>`))
    .join('');
  return { subject: customerEmailSubject(numbers), body, htmlBody };
}

// Настоящий .xlsx (zip, начинается с «PK») до 500 КБ в base64 → Blob с именем name; иначе null.
function xlsxBlob(base64, name) {
  if (typeof base64 !== 'string' || !base64 || base64.length > 700000) return null;
  try {
    const bytes = Utilities.base64Decode(base64);
    if (bytes.length > 500000 || bytes[0] !== 0x50 || bytes[1] !== 0x4b) return null;
    return Utilities.newBlob(bytes, XLSX_TYPE, name);
  } catch (error) {
    console.error(`Файл ${name} не прочитан: ${error.message}`);
    return null;
  }
}

// Сколько файлов в папке заявки на Диске; не получилось (нет токена, нет папки, Диск не ответил) — null.
function orderFolderFileCount(number, sentAt) {
  try {
    const config = layoutsConfig();
    if (!config.token || config.error || dateMs(sentAt) === null) return null;
    const timeText = Utilities.formatDate(sentAt, TIME_ZONE, 'HH.mm.ss');
    const names = listFolderNames(`${config.ordersRoot}/${orderFolderName(number, timeText)}`);
    return names.size || null;
  } catch (error) {
    console.warn(`Файлы папки заявки ${number} не посчитаны: ${error.message}`);
    return null;
  }
}

// sendCustomerEmail: { numbers, shipDate: 'ГГГГ-ММ-ДД', greeting, files: { номер: base64 .xlsx } }. Только администратору.
// Ссылки на папки и время заявок берутся с листа «Заявки», число файлов — из папки заявки на Диске.
function sendCustomerEmailReply(request, role) {
  if (role !== 'admin') return { error: ADMIN_REQUIRED };
  const numbers = Array.isArray(request.numbers)
    ? [...new Set(request.numbers.map(number => field(number, 40)))]
    : [];
  if (!numbers.length || numbers.length > CUSTOMER_EMAIL_MAX || numbers.some(number => !/^FB-\d+/.test(number))) {
    return articleError('EMAIL_INVALID', `Выберите от 1 до ${CUSTOMER_EMAIL_MAX} заявок`);
  }
  if (!shipDateText(request.shipDate)) return articleError('EMAIL_INVALID', 'Укажите плановую дату отгрузки');
  const greeting = field(request.greeting, 60);
  if (!greeting) return articleError('EMAIL_INVALID', 'Укажите, к кому обращаемся в письме');
  const files = request.files && typeof request.files === 'object' ? request.files : {};
  const attachments = numbers.map(number => xlsxBlob(files[number], `${number}.xlsx`));
  const broken = numbers.filter((number, index) => !attachments[index]);
  if (broken.length) return articleError('EMAIL_INVALID', `Не приложилась таблица заявки: ${broken.join(', ')}`);

  let rowsFound;
  try {
    const sheet = ordersSheet();
    const last = sheet.getLastRow();
    const values = last < 2 ? [] : sheet.getRange(2, 1, last - 1, 6).getValues();
    rowsFound = numbers.map(number => {
      // Как у статуса и удаления: самая нижняя строка с этим номером.
      for (let index = values.length - 1; index >= 0; index--) {
        if (text(values[index][0]) === number) return { number, sentAt: values[index][1], url: text(values[index][5] ?? '') };
      }
      return null;
    });
  } catch (error) {
    console.error(error);
    return articleError('EMAIL_SEND_FAILED', `Не удалось прочитать заявки: ${error.message}`);
  }
  const missing = numbers.filter((number, index) => !rowsFound[index]);
  if (missing.length) {
    return { error: { code: 'ORDER_NOT_FOUND', message: `Заявки не найдены — возможно, их уже удалили: ${missing.join(', ')}` } };
  }
  const noFolder = rowsFound.filter(order => !order.url).map(order => order.number);
  if (noFolder.length) return articleError('EMAIL_INVALID', `Папка макетов ещё не готова: ${noFolder.join(', ')}`);

  try {
    if (MailApp.getRemainingDailyQuota() < 1) {
      return articleError('EMAIL_SEND_FAILED', 'На сегодня лимит писем исчерпан. Попробуйте завтра');
    }
    const orders = rowsFound.map(order => ({ number: order.number, url: order.url, files: orderFolderFileCount(order.number, order.sentAt) }));
    const letter = customerEmail(orders, request.shipDate, greeting);
    MailApp.sendEmail({
      to: CUSTOMER_EMAIL_TO, subject: letter.subject, body: letter.body, htmlBody: letter.htmlBody, name: 'FB-print', attachments
    });
    return { ok: true, to: CUSTOMER_EMAIL_TO, numbers };
  } catch (error) {
    console.error(error);
    return articleError('EMAIL_SEND_FAILED', `Письмо не отправлено: ${error.message}`);
  }
}

// ───── Техтаблица ─────
// Сайт собирает техтаблицу из листов каталога (API_CONTRACT.md → «Данные техтаблицы»):
// «Категории» — размер, цветность, шт. в роле, ручьи, материал, намотка;
// листы артикулов — категория, машина и печать артикула;
// «Формы» — раскладка размера на машине: рапорт, ряды, на форме, ширина материала. Размер записан меньшей
// стороной первой, как в категории; обратный порядок сторон («80х70» при категории «70 х 80») — разворот;
// «Машины» — машины по порядку, их краски и пределы: ширина материала, валы, круглые.
// Столбцы «Форм» и «Машин» ищутся по заголовкам: их можно переставлять и добавлять свои.
const TECH_SHEETS = {
  forms: {
    name: 'Формы',
    columns: {
      size: 'Размер', machine: 'Машина', rapport: 'Рапорт, мм',
      lanes: 'Кол-во рядов', perForm: 'Кол-во на форме', width: 'Ширина материала, мм'
    },
    optional: []
  },
  machines: {
    name: MACHINE_SHEET,
    columns: {
      name: 'Машина', paints: 'Краски', widthMin: 'Ширина материала от, мм', widthMax: 'Ширина материала до, мм',
      rapports: 'Валы, мм', round: 'Круглые'
    },
    optional: ['paints', 'widthMin', 'widthMax', 'rapports', 'round']
  }
};

// 247.65, «247,65» → 247.65; пусто или не число → null.
function techNumber(value) {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  const clean = text(value ?? '').replace(/\s/g, '').replace(',', '.');
  if (!clean) return null;
  const number = Number(clean);
  return Number.isFinite(number) ? number : null;
}

// Строки листа объектами { ключ: ячейка }. Первый столбец описания обязателен: строка без него пропускается.
function techRecords(spreadsheet, key) {
  const spec = TECH_SHEETS[key];
  const sheet = spreadsheet.getSheetByName(spec.name);
  if (!sheet) throw new Error(`нет листа «${spec.name}»`);
  const values = sheet.getDataRange().getValues();
  const header = (values[0] || []).map(cell => text(cell).replace(/\s+/g, ' '));
  const names = Object.keys(spec.columns);
  const column = {};
  names.forEach(name => {
    column[name] = header.indexOf(spec.columns[name]);
    if (column[name] < 0 && spec.optional.indexOf(name) < 0) throw new Error(`на листе «${spec.name}» нет столбца «${spec.columns[name]}»`);
  });
  return values.slice(1)
    .map(row => {
      const item = {};
      names.forEach(name => { item[name] = column[name] < 0 ? '' : row[column[name]] ?? ''; });
      return item;
    })
    .filter(item => text(item[names[0]]));
}

// Категории для техтаблицы — с листа «Категории»: A номер, B размер, C цветность, F шт. в роле, G ручьёв,
// «Материал» и «Намотка» по заголовку. Строки без номера категории в A — примечания под таблицей — не берутся.
function techCategories(spreadsheet) {
  const sheet = spreadsheet.getSheetByName(CATEGORY_SHEET);
  if (!sheet) throw new Error(`нет листа «${CATEGORY_SHEET}»`);
  const extra = categoryExtraColumns(sheet);
  return sheet.getDataRange().getValues().slice(1)
    .filter(row => /^\d+$/.test(text(row[0] ?? '')))
    .map(row => ({
      id: text(row[0]),
      size: text(row[1] ?? ''),
      color: text(row[2] ?? ''),
      roll: techNumber(row[5]),
      lanes: techNumber(row[6]),
      material: extra.material < 0 ? '' : text(row[extra.material] ?? ''),
      winding: extra.winding < 0 ? null : techNumber(row[extra.winding])
    }));
}

// Артикулы для техтаблицы: { company: 'Глобал Фуд', sku, category, machine, print }. Категория — колонка A,
// «Машина» и «Печать» — по заголовку в строке 2; столбца нет — пусто. Строки без артикула не берутся.
function techArticles(spreadsheet) {
  const articles = [];
  const columns = articleExtraColumns(articlesSheet(spreadsheet));
  articleEntries(spreadsheet).forEach(({ values: row, company }) => {
    {
      const sku = text(row[2] ?? '');
      if (!sku) return;
      articles.push({
        company: company.name,
        prefix: company.layoutPrefix,
        sku,
        category: text(row[0] ?? ''),
        machine: columns.machine < 0 ? '' : text(row[columns.machine] ?? ''),
        print: columns.print < 0 ? '' : text(row[columns.print] ?? ''),
        // Колонка H «Макет»; файл по правилу подставляет readTechData.
        layout: text(row[LAYOUT_COLUMN - 1] ?? '')
      });
    }
  });
  return articles;
}

function readTechData() {
  const spreadsheet = SpreadsheetApp.getActiveSpreadsheet();
  const answer = value => {
    const word = text(value ?? '').toLowerCase();
    if (word === 'да') return true;
    if (word === 'нет') return false;
    return null;
  };
  return {
    categories: techCategories(spreadsheet),
    forms: techRecords(spreadsheet, 'forms').map(row => ({
      size: text(row.size), machine: text(row.machine), rapport: techNumber(row.rapport),
      lanes: techNumber(row.lanes), perForm: techNumber(row.perForm), width: techNumber(row.width)
    })),
    machines: techRecords(spreadsheet, 'machines').map(row => ({
      name: text(row.name),
      paints: text(row.paints).split(/[,;]/).map(text).filter(Boolean),
      widthMin: techNumber(row.widthMin),
      widthMax: techNumber(row.widthMax),
      // Валы — через «;»: в рапорте бывает запятая («247,65»).
      rapports: text(row.rapports).split(';').map(techNumber).filter(value => value !== null),
      round: answer(row.round)
    })),
    ...techLayouts(techArticles(spreadsheet)),
    printed: readPrinted()
  };
}

// Файл макета каждого артикула — тем же правилом, что при сборке папки заявки (resolveLayout): H или файл
// с артикулом в имени. Диск не настроен или не ответил — остаётся значение H, layoutsChecked: false.
function techLayouts(articles) {
  const config = layoutsConfig();
  let files = null;
  if (config.token && !config.error) {
    try {
      files = listLayoutFiles(config.root, config.ordersRoot);
    } catch (error) {
      console.warn(`Макеты для техтаблицы не прочитаны: ${error.message}`);
    }
  }
  if (!files) return { articles, layoutsChecked: false };
  return {
    articles: articles.map(article => {
      const found = resolveLayout(article.sku, article.layout, files);
      return Object.assign({}, article, { layout: found.file ? found.file.name : '' });
    }),
    layoutsChecked: true
  };
}

// ───── Напечатанные макеты ─────
// Отметка о печати — две колонки строки макета на «Макеты» (с 10.12.2026; раньше — лист «Напечатано»):
// «Напечатан» — заявки первой техтаблицы с этой версией («FB-0041, FB-0042») или «История технолога»; «Дата печати».
// Та же отметка — в пользовательском свойстве JPEG на Диске (LAYOUT_PRINTED_PROPERTY) одной строкой
// «FB-0041, FB-0042 · 10.12.2026» (splitPrintedMark делит её на две колонки): версия, вернувшаяся
// из «Архива», получает её обратно. Отметка есть — макет «Повтор», нет — «Новый»; новая версия — новая строка без неё.
const PRINTED_HISTORY = 'История технолога';
const LAYOUT_PRINTED_PROPERTY = 'fbprint_printed';

// «FB-0041, FB-0042 · 10.12.2026» → ['FB-0041', 'FB-0042']; «История технолога · …» → [].
function printedOrders(mark) {
  const orders = text(mark).split(' · ')[0];
  return !orders || orders === PRINTED_HISTORY ? [] : orders.split(',').map(text).filter(Boolean);
}

// Свойство файла «FB-0041, FB-0042 · 10.12.2026» → { printed: 'FB-0041, FB-0042', printedDate: '10.12.2026' }.
function splitPrintedMark(mark) {
  const value = text(mark);
  const at = value.lastIndexOf(' · ');
  return at < 0 ? { printed: value, printedDate: '' } : { printed: value.slice(0, at), printedDate: value.slice(at + 3) };
}

// [{ layout, orders }] — напечатанные версии: строки «Макетов» с отметкой. Старый лист «Напечатано» скрыт и не читается (11.12.2026).
function readPrinted() {
  return readLayoutRows().filter(item => item.printed).map(item => ({ layout: item.file, orders: printedOrders(item.printed) }));
}

// Отметка в свойстве файла на Диске. Не записалась — только предупреждение: отметка на листе уже есть.
function setPrintedProperty(path, mark) {
  try {
    const reply = diskRequest('patch', '/resources', { path }, { custom_properties: { [LAYOUT_PRINTED_PROPERTY]: mark } });
    if (reply.code >= 300) console.warn(`Отметка о печати не записана в свойства ${path}: ${reply.code}`);
  } catch (error) {
    console.warn(`Отметка о печати не записана в свойства ${path}: ${error.message}`);
  }
}

// Отметка о печати из свойств файла на Диске или ''.
function printedProperty(path) {
  try {
    const reply = diskRequest('get', '/resources', { path, fields: 'custom_properties' });
    return reply.code === 200 ? text((reply.body.custom_properties || {})[LAYOUT_PRINTED_PROPERTY] || '') : '';
  } catch (error) {
    return '';
  }
}

// markPrinted: { orders: ['FB-0041', …], items: [{ company, sku, layout }] } — макеты скачанной техтаблицы.
// Версии без отметки получают её: «Напечатан» на «Макетах» и свойство JPEG на Диске. Уже отмеченные не меняются.
function markPrintedReply(request, role) {
  if (role !== 'admin') return { error: ADMIN_REQUIRED };
  const orders = (Array.isArray(request.orders) ? request.orders : []).map(number => field(number, 40)).filter(Boolean);
  const layouts = new Set((Array.isArray(request.items) ? request.items : []).slice(0, MAX_LINES)
    .map(item => layoutKey(field(item && item.layout, 200))).filter(Boolean));
  if (!orders.length || !layouts.size) return articleError('PRINTED_INVALID', 'Нет заявок или макетов, которые нужно отметить');
  const printed = orders.join(', ');
  const date = Utilities.formatDate(new Date(), TIME_ZONE, 'dd.MM.yyyy');
  const mark = `${printed} · ${date}`;
  const marked = withScriptLock('PRINTED_SAVE_FAILED', () => {
    const sheet = layoutsSheet(true);
    const column = headerColumn(sheet, 'Напечатан');
    const dateColumn = headerColumn(sheet, 'Дата печати');
    const rows = readLayoutRows().filter(item => !item.printed && layouts.has(layoutKey(item.file)));
    rows.forEach(item => {
      sheet.getRange(item.row, column).setNumberFormat('@').setValue(printed);
      sheet.getRange(item.row, dateColumn).setNumberFormat('@').setValue(date);
    });
    return rows.map(item => item.file);
  });
  if (!Array.isArray(marked)) return marked;
  const config = layoutsConfig();
  if (marked.length && config.token) {
    try {
      const files = listLayoutFiles(config.root, config.ordersRoot);
      marked.forEach(name => {
        const file = files.find(item => layoutKey(item.name) === layoutKey(name));
        if (file) setPrintedProperty(file.path, mark);
      });
    } catch (error) {
      console.warn(`Отметки о печати не записаны в свойства файлов: ${error.message}`);
    }
  }
  return { ok: true, added: marked.length };
}

function techDataReply(role) {
  if (role !== 'admin') return { error: ADMIN_REQUIRED };
  try {
    return Object.assign({ ok: true, role }, readTechData());
  } catch (error) {
    console.error(error);
    return articleError('TECH_READ_FAILED', `Не удалось прочитать данные техтаблицы: ${error.message}`);
  }
}

// ───── Загрузка макета с сайта ─────
// Файл кладётся в папку макетов с именем по правилу: «ГФ_19747_80x120.jpg». Имя вписывается в колонку «Макет»
// у всех строк с этим артикулом на обоих листах: один артикул — один макет. Прежние файлы этого артикула
// уходят в корзину Яндекс Диска (их можно восстановить оттуда), чтобы на Диске остался один актуальный.

// Картинка макета — только JPEG: её кладут в заявки и показывают на сайте (решение от 10.12.2026).
const LAYOUT_UPLOAD_TYPES = { 'image/jpeg': 'jpg' };

// Размер для имени файла: «80 х 120» → «80x120», «D80» → «D80». «_» и запрещённые в именах знаки убираются.
function layoutSizePart(size) {
  return String(size === undefined || size === null ? '' : size)
    .trim()
    .replace(/\s*[xхXХ×*]\s*(?=[\d,.]+)/g, 'x')
    .replace(/\s+/g, '')
    .replace(/[\\/:*?"<>|_]/g, '');
}

// Версия макета из имени: третья часть, если это номер до двух цифр («ГФ_10165_3_80x120.jpg» → 3); нет — 1.
function layoutFileVersion(fileName) {
  const part = fileStem(String(fileName === undefined || fileName === null ? '' : fileName).trim()).split('_')[2] || '';
  return /^\d{1,2}$/.test(part.trim()) ? Number(part) : 1;
}

// Адрес загрузки Диска: токен туда не отправляется, но чужой адрес мы и файл не отдаём.
// Яндекс отдаёт его с портом: «https://uploader1d.dst.yandex.net:443/upload-target/…».
function isDiskUploadUrl(url) {
  return /^https:\/\/([a-z0-9-]+\.)*(yandex\.ru|yandex\.net)(:443)?\//.test(String(url || ''));
}

// Строки артикула sku компании с префиксом prefix на листе «Артикулы»: [{ sheet, row }].
// У каждой компании свой файл макета, даже если номер и этикетка те же (ГФ 15053 и СВ 15053).
function articleRowsWithSku(sku, prefix) {
  const sheet = articlesSheet();
  if (sheet.getLastRow() < 3) return [];
  const found = [];
  sheet.getRange(3, 2, sheet.getLastRow() - 2, 2).getValues().forEach((value, index) => {
    if (layoutKey(value[1]) === layoutKey(sku) && layoutKey(value[0]) === layoutKey(prefix)) found.push({ sheet, row: index + 3 });
  });
  return found;
}

// ───── Макеты ─────
// Лист «Макеты»: строка на версию макета. Макет — компания (префикс) и артикул или, если артикула нет, название.
// Файл — картинка для просмотра и печати (имя по правилу: префикс_артикул_версия_размер), спуск — файл дизайнера (может не быть).
// Версии не удаляются: старый файл остаётся на Диске. Какая версия стоит у артикула — колонка «Макет» на «Артикулах».
const LAYOUTS_SHEET = 'Макеты';
// Макет артикула — компания и артикул. Макет без артикула (с 18.12.2026, раньше их не было по решению от 10.12.2026) —
// компания и «Имя» при пустом «Артикуле». «Имя» — имя на Диске: у макета без артикула по нему названы папка и файлы,
// у версии артикула — имя, под которым она вернётся в «Без артикула» при отвязке.
const LAYOUTS_HEADER = ['Компания', 'Артикул', 'Размер', 'Версия', 'Файл', 'Спуск', 'Загрузил', 'Дата', 'PDF', 'Напечатан', 'Дата печати', 'Имя'];

function layoutsSheet(create = false) {
  const spreadsheet = SpreadsheetApp.getActiveSpreadsheet();
  let sheet = spreadsheet.getSheetByName(LAYOUTS_SHEET);
  if (!sheet && create) {
    sheet = spreadsheet.insertSheet(LAYOUTS_SHEET);
    sheet.getRange(1, 1, 1, LAYOUTS_HEADER.length).setValues([LAYOUTS_HEADER]).setFontWeight('bold');
    sheet.setFrozenRows(1);
  }
  return sheet;
}

// Дата из ячейки: Date → «dd.MM.yyyy», остальное — текстом.
function cellDate(value) {
  return Object.prototype.toString.call(value) === '[object Date]' ? Utilities.formatDate(value, TIME_ZONE, 'dd.MM.yyyy') : text(value);
}

// Строки листа «Макеты»: [{ row, company, sku, name, size, version, file, source, pdf, printed, printedDate, by, date }].
// Нет листа — []. Строка без артикула и с «Именем» — макет без артикула (isDraftRow).
function readLayoutRows() {
  const sheet = layoutsSheet();
  if (!sheet || sheet.getLastRow() < 2) return [];
  const header = sheetHeader(sheet);
  const at = title => header.indexOf(title);
  return sheet.getRange(2, 1, sheet.getLastRow() - 1, header.length).getValues()
    .map((row, index) => {
      const cell = title => (at(title) < 0 ? '' : row[at(title)]);
      const date = cell('Дата');
      return {
        row: index + 2,
        company: text(cell('Компания')),
        sku: text(cell('Артикул')),
        name: text(cell('Имя')),
        size: text(cell('Размер')),
        version: Number(cell('Версия')) || layoutFileVersion(text(cell('Файл'))),
        file: text(cell('Файл')),
        source: text(cell('Спуск') || cell('Исходник')),
        pdf: text(cell('PDF')),
        printed: text(cell('Напечатан')),
        printedDate: cellDate(cell('Дата печати')),
        by: text(cell('Загрузил')),
        date: Object.prototype.toString.call(date) === '[object Date]' ? Utilities.formatDate(date, TIME_ZONE, 'dd.MM.yyyy') : text(date)
      };
    })
    .filter(item => item.company && item.file);
}

// Строка актуальной версии макета: прежние строки этого же макета (компания + артикул или название) удаляются,
// на листе «Макеты» по строке на макет (решение от 10.12.2026). Возвращает номер новой строки.
function saveCurrentLayoutRow(item) {
  const same = row => layoutKey(row.company) === layoutKey(item.company)
    && layoutKey(row.sku) === layoutKey(item.sku);
  const old = readLayoutRows().filter(same).map(row => row.row).sort((a, b) => b - a);
  const sheet = layoutsSheet(true);
  old.forEach(row => sheet.deleteRow(row));
  return appendLayoutRow(item);
}

// Новая строка на «Макеты». Лист создаётся сам. Текст — без превращения «60х100» в дату или число.
function appendLayoutRow(item) {
  const sheet = layoutsSheet(true);
  LAYOUTS_HEADER.forEach(title => headerColumn(sheet, title));
  const header = sheetHeader(sheet);
  const values = header.map(title => {
    const key = { 'Компания': 'company', 'Артикул': 'sku', 'Размер': 'size', 'Версия': 'version', 'Файл': 'file', 'Спуск': 'source', 'Загрузил': 'by', 'Дата': 'date', 'PDF': 'pdf', 'Напечатан': 'printed', 'Дата печати': 'printedDate', 'Имя': 'name' }[title];
    return key ? (item[key] ?? '') : '';
  });
  const row = Math.max(sheet.getLastRow(), 1) + 1;
  sheet.getRange(row, 1, 1, values.length).setNumberFormat('@').setValues([values.map(value => (value === '' ? '' : String(value)))]);
  return row;
}

// layouts: макеты для раздела «Макеты». Версии — новые сверху; current — имя файла в «Макете» артикула.
// Файла нет на Диске — path пустой, missing: true.
function layoutsReply(role) {
  if (role !== 'admin') return { error: ADMIN_REQUIRED };
  const config = layoutsConfig();
  if (!config.token) return { error: LAYOUTS_NOT_CONFIGURED };
  try {
    const spreadsheet = SpreadsheetApp.getActiveSpreadsheet();
    // Один проход по Диску: файлы макетов, макетов без артикула и папок заявок (по ним видно, что версия попала в заявку).
    const scan = scanLayoutFiles(config.root, config.ordersRoot, [config.ordersRoot]);
    const files = scan.files.filter(file => !isDraftPath(file.path));
    const draftFiles = new Map(scan.files.filter(file => isDraftPath(file.path)).map(file => [diskPathKey(file.path), file]));
    const inOrders = ordersWithFiles(scan.extra[0]);
    const byName = new Map(files.map(file => [layoutKey(file.name), file]));
    const articles = new Map();
    // Артикулы для «Добавить макет»: компания, номер, наименование и размер (из категории, иначе из «Размера»
    // артикула). Цен здесь нет: окно работает и у роли без расчёта (дизайнер), каталог с ценами ей не отдаётся.
    const categorySizes = new Map(rows(spreadsheet, 'Категории', 1).filter(row => text(row[0])).map(row => [text(row[0]), text(row[1])]));
    const articleList = [];
    articleEntries(spreadsheet).forEach(({ values, company }) => {
      const sku = text(values[2] ?? '');
      if (!sku) return;
      const key = `${layoutKey(company.prefix)}|${layoutKey(sku)}`;
      if (!articles.has(key)) articles.set(key, { name: text(values[5] ?? ''), current: text(values[LAYOUT_COLUMN - 1] ?? '') });
      articleList.push({ companyId: company.id, sku, name: text(values[5] ?? ''), size: categorySizes.get(text(values[0] ?? '')) || text(values[3] ?? '') });
    });
    const groups = new Map();
    readLayoutRows().filter(item => item.sku).forEach(item => {
      const key = `${layoutKey(item.company)}|${layoutKey(item.sku)}`;
      if (!groups.has(key)) {
        const article = articles.get(key);
        groups.set(key, {
          company: item.company,
          sku: item.sku,
          name: article ? article.name : '',
          size: item.size,
          current: article ? article.current : '',
          inArticles: Boolean(article),
          versions: []
        });
      }
      const group = groups.get(key);
      const file = byName.get(layoutKey(item.file));
      const source = item.source ? byName.get(layoutKey(item.source)) : null;
      const pdf = item.pdf ? byName.get(layoutKey(item.pdf)) : null;
      if (item.size) group.size = item.size;
      group.versions.push({
        version: item.version,
        file: item.file,
        name: item.name,
        path: file ? file.path : '',
        missing: !file,
        source: item.source,
        sourcePath: source ? source.path : '',
        pdf: item.pdf,
        pdfPath: pdf ? pdf.path : '',
        by: item.by,
        date: item.date,
        printed: Boolean(item.printed),
        orders: inOrders.get(layoutKey(item.file)) || []
      });
    });
    const layouts = [...groups.values()].map(group => {
      group.versions.sort((a, b) => b.version - a.version);
      return group;
    });
    // Макеты без артикула: файлы — в их папке «Без артикула/<имя>».
    const drafts = readLayoutRows().filter(isDraftRow).map(item => {
      const folder = draftFolder(config.root, item.company, item.name);
      const at = name => (name ? draftFiles.get(diskPathKey(`${folder}/${name}`)) || null : null);
      const [file, pdf, source] = [item.file, item.pdf, item.source].map(at);
      return {
        company: item.company,
        name: item.name,
        file: item.file,
        path: file ? file.path : '',
        missing: !file,
        pdf: item.pdf,
        pdfPath: pdf ? pdf.path : '',
        source: item.source,
        sourcePath: source ? source.path : '',
        by: item.by,
        date: item.date
      };
    });
    return {
      ok: true,
      role,
      companies: readCompanies().map(({ id, name, customer }) => ({ id, name, customer })),
      articles: articleList,
      layouts,
      drafts
    };
  } catch (error) {
    console.error(error);
    const reason = error.kind === 'auth' ? LAYOUT_ALERT_TEXT : error.message;
    return { error: { code: 'LAYOUTS_READ_FAILED', message: `Не удалось прочитать макеты: ${reason}` } };
  }
}

// layoutDownload: { path } → { href } — временная ссылка Яндекса на скачивание файла из папки макетов.
function layoutDownloadReply(request, role) {
  if (role !== 'admin') return { error: ADMIN_REQUIRED };
  const config = layoutsConfig();
  if (!config.token) return { error: LAYOUTS_NOT_CONFIGURED };
  const path = field(request.path, 500);
  if (!path || !insideLayoutsRoot(path, config.root)) return { error: { code: 'LAYOUT_DOWNLOAD_FAILED', message: 'Этого файла нет в папке макетов' } };
  try {
    const reply = diskRequest('get', '/resources/download', { path });
    if (reply.code === 404) return { error: { code: 'LAYOUT_DOWNLOAD_FAILED', message: 'Файла уже нет на Яндекс Диске' } };
    if (reply.code >= 300) diskFail(reply, 'Ссылка на скачивание');
    const href = String(reply.body.href || '');
    if (!isDiskPreviewUrl(href)) return { error: { code: 'LAYOUT_DOWNLOAD_FAILED', message: 'Яндекс Диск вернул неожиданную ссылку' } };
    return { ok: true, href };
  } catch (error) {
    console.error(error);
    const reason = error.kind === 'auth' ? LAYOUT_ALERT_TEXT : error.message;
    return { error: { code: 'LAYOUT_DOWNLOAD_FAILED', message: `Не удалось получить ссылку: ${reason}` } };
  }
}

// layoutImage: { path } → { ok, name, type, data (base64) } — сам JPEG из папки макетов: сайт открывает его
// в новой вкладке в полном качестве. Ссылку Яндекса на скачивание браузер картинкой не покажет: она отдаёт файл
// вложением, а исправленная ссылка — 403 (проверено 11.12.2026). Больше LAYOUT_IMAGE_MAX_BYTES — только скачать.
const LAYOUT_IMAGE_MAX_BYTES = 30 * 1024 * 1024;
function layoutImageReply(request, role) {
  if (role !== 'admin') return { error: ADMIN_REQUIRED };
  const config = layoutsConfig();
  if (!config.token) return { error: LAYOUTS_NOT_CONFIGURED };
  const path = field(request.path, 500);
  const fail = message => ({ error: { code: 'LAYOUT_DOWNLOAD_FAILED', message } });
  if (!path || !insideLayoutsRoot(path, config.root)) return fail('Этого файла нет в папке макетов');
  if (!['jpg', 'jpeg'].includes(fileExt(path))) return fail('Открыть крупно можно только картинку JPEG');
  try {
    const link = diskRequest('get', '/resources/download', { path });
    if (link.code === 404) return fail('Файла уже нет на Яндекс Диске');
    if (link.code >= 300) diskFail(link, 'Ссылка на скачивание');
    const href = String(link.body.href || '');
    if (!isDiskPreviewUrl(href)) return fail('Яндекс Диск вернул неожиданную ссылку');
    const response = UrlFetchApp.fetch(href, { muteHttpExceptions: true, followRedirects: true });
    if (response.getResponseCode() !== 200) return fail(`Файл не получен: Яндекс Диск ответил ${response.getResponseCode()}`);
    const bytes = response.getBlob().getBytes();
    if (bytes.length > LAYOUT_IMAGE_MAX_BYTES) return fail('Файл больше 30 МБ: откройте его кнопкой скачивания');
    return { ok: true, name: path.split('/').pop(), type: 'image/jpeg', data: Utilities.base64Encode(bytes) };
  } catch (error) {
    console.error(error);
    return fail(`Файл не получен: ${error.kind === 'auth' ? LAYOUT_ALERT_TEXT : error.message}`);
  }
}

// ───── Макеты: загрузка, удаление, правка ─────
// Файлы идут из браузера прямо на Яндекс Диск: спуски Illustrator бывают по сотне мегабайт, через скрипт
// их не передать. Скрипт выдаёт адреса загрузки (layoutUploadStart), браузер кладёт файлы, скрипт проверяет,
// что они на месте, и пишет версию (layoutUploadFinish). Спуски лежат в подпапке «Спуски» папки макетов.
const LAYOUT_PICTURE_EXTS = ['jpg', 'jpeg'];
const LAYOUT_SOURCE_EXTS = ['ai', 'eps', 'psd', 'cdr', 'svg', 'tif', 'tiff', 'indd', 'pdf', 'zip', 'rar', '7z'];
// Файлы версии: картинка JPEG (обязательна у новой версии), PDF и спуск. Имя у всех одно, расширения разные.
const LAYOUT_PARTS = [
  { kind: 'layout', field: 'layoutFile', column: 'Файл', title: 'Макет', exts: LAYOUT_PICTURE_EXTS, error: 'Макет должен быть картинкой JPEG' },
  { kind: 'pdf', field: 'pdfFile', column: 'PDF', title: 'PDF', exts: ['pdf'], error: 'PDF должен быть файлом .pdf' },
  { kind: 'source', field: 'sourceFile', column: 'Спуск', title: 'Спуск', exts: LAYOUT_SOURCE_EXTS, error: `Спуск — файл ${LAYOUT_SOURCE_EXTS.join(', ')}` }
];

// Макет из запроса: компания (известная) и артикул. Ошибка — { error }.
function layoutOf(request) {
  const company = findCompany(field(request.company, 20));
  if (!company) return { error: { code: 'LAYOUT_INVALID', message: 'Неизвестная компания' } };
  const sku = field(request.sku, ARTICLE_LIMITS.sku);
  if (!sku) return { error: { code: 'LAYOUT_INVALID', message: 'Укажите артикул' } };
  const same = item => layoutKey(item.company) === layoutKey(company.prefix) && layoutKey(item.sku) === layoutKey(sku);
  const rows = readLayoutRows().filter(same).sort((a, b) => b.version - a.version);
  return { company, sku, rows };
}

// Расширение файла: «Макет.JPG» → «jpg».
const fileExt = name => (String(name || '').match(/\.([A-Za-z0-9]+)$/) || ['', ''])[1].toLowerCase();

function uploadHref(path) {
  const link = diskRequest('get', '/resources/upload', { path, overwrite: 'false' });
  if (link.code >= 300) diskFail(link, 'Адрес загрузки');
  const href = String(link.body.href || '');
  if (!isDiskUploadUrl(href)) throw DiskError('fatal', 'Яндекс Диск вернул неожиданный адрес загрузки');
  return href;
}

// layoutUploadStart: { company, sku?, name?, size?, layoutFile?, pdfFile?, sourceFile? }. Файлы ложатся в папку макета.
// layoutFile — новая версия: номер = старшая версия макета (по листу и по файлам) + 1; pdfFile и sourceFile — к ней.
// Без layoutFile — PDF и спуск к последней версии. Ответ: { version, size, file, pdf, source, uploads: [{ kind, path, href }] }.
function layoutUploadStartReply(request, role) {
  if (role !== 'admin') return { error: ADMIN_REQUIRED };
  const config = layoutsConfig();
  if (!config.token) return { error: LAYOUTS_NOT_CONFIGURED };
  // Без артикула — макет без артикула: компания и имя на Диске (решение от 18.12.2026).
  if (!field(request.sku, ARTICLE_LIMITS.sku)) return draftUploadStartReply(request, config);
  const layout = layoutOf(request);
  if (layout.error) return { error: layout.error };
  // Новая версия — только у артикула с листа «Артикулы» этой компании: своего номера не бывает (решение от 10.12.2026).
  if (request.layoutFile && !articleRowsWithSku(layout.sku, layout.company.layoutPrefix).length) {
    return { error: { code: 'LAYOUT_INVALID', message: `Артикула ${layout.company.prefix} ${layout.sku} нет на листе «Артикулы». Сначала заведите его` } };
  }
  const chosen = LAYOUT_PARTS.filter(part => request[part.field]);
  const wrong = chosen.find(part => !part.exts.includes(fileExt(request[part.field])));
  if (wrong) return { error: { code: 'LAYOUT_INVALID', message: wrong.error } };
  if (!chosen.length) return { error: { code: 'LAYOUT_INVALID', message: 'Выберите макет, PDF или спуск' } };
  // PDF у новой версии — по желанию, как и спуск (решение от 18.12.2026; с 11.12.2026 был обязателен).
  try {
    const files = listLayoutFiles(config.root, config.ordersRoot);
    const taken = new Set(files.map(file => layoutKey(file.name)));
    const middle = layout.sku;
    const folder = layoutFolder(config.root, layout.company.prefix, middle);
    let version;
    let stem;
    const size = normalSize(field(request.size, 60)) || (layout.rows[0] ? layout.rows[0].size : '');
    if (request.layoutFile) {
      ({ version, stem } = nextLayoutVersion(layout, files, size, chosen.map(part => ({ kind: part.kind, upload: request[part.field] }))));
    } else {
      const last = layout.rows[0];
      if (!last) return { error: { code: 'LAYOUT_INVALID', message: 'У макета ещё нет версии: сначала загрузите макет' } };
      version = last.version;
      stem = fileStem(last.file);
      // Файл с таким именем у версии уже есть — не перезаписываем: прежний не должен пропасть молча.
      const twin = chosen.find(part => taken.has(layoutKey(layoutPartName(stem, part.kind, request[part.field]))));
      if (twin) return { error: { code: 'LAYOUT_INVALID', message: `У версии ${version} уже есть ${layoutPartName(stem, twin.kind, request[twin.field])}. Загрузите новую версию макета` } };
    }
    ensureDiskFolder(folder);
    const uploads = chosen.map(part => ({ kind: part.kind, path: `${folder}/${layoutPartName(stem, part.kind, request[part.field])}` }));
    uploads.forEach(item => { item.href = uploadHref(item.path); });
    const name = kind => { const item = uploads.find(upload => upload.kind === kind); return item ? item.path.split('/').pop() : ''; };
    return { ok: true, version, size, file: name('layout'), pdf: name('pdf'), source: name('source'), uploads };
  } catch (error) {
    console.error(error);
    const reason = error.kind === 'auth' ? LAYOUT_ALERT_TEXT : error.message;
    return { error: { code: 'LAYOUT_UPLOAD_FAILED', message: `Не удалось подготовить загрузку: ${reason}` } };
  }
}

// layoutUploadFinish: { company, sku?, name?, size, version, file?, pdf?, source? } — после того как браузер положил файлы.
// Файлы проверяются в папке макета. file — новая версия строкой на «Макеты»; у макета с артикулом она сразу встаёт
// в «Макет» артикула: актуальная версия макета всегда стоит у артикула (решение от 10.12.2026). Без file — PDF и спуск к последней версии.
// «Загрузил» у версии макета: имя пользователя со строки «Заказчиков»; вход паролем ADMIN_PASSWORD — «админ».
function uploaderName(access) {
  return text((access && access.name) || '') || 'админ';
}

function layoutUploadFinishReply(request, role, access = {}) {
  if (role !== 'admin') return { error: ADMIN_REQUIRED };
  const config = layoutsConfig();
  if (!config.token) return { error: LAYOUTS_NOT_CONFIGURED };
  if (!field(request.sku, ARTICLE_LIMITS.sku)) return draftUploadFinishReply(request, config, access);
  const layout = layoutOf(request);
  if (layout.error) return { error: layout.error };
  const names = { layout: field(request.file, 200), pdf: field(request.pdf, 200), source: field(request.source, 200) };
  const version = Number(request.version);
  if (!Number.isInteger(version) || version < 1 || (!names.layout && !names.pdf && !names.source)) return { error: { code: 'LAYOUT_INVALID', message: 'Загрузка заполнена неверно' } };
  // Имя на Диске у новой версии: под ним она вернётся в «Без артикула», если её отвяжут. Пусто — спросят при отвязке.
  const diskName = layoutName(request.name);
  const nameProblem = diskName ? layoutNameProblem(diskName) : '';
  if (nameProblem) return { error: { code: 'LAYOUT_INVALID', message: nameProblem } };
  const folder = layoutFolder(config.root, layout.company.prefix, layout.sku);
  const exists = name => diskRequest('get', '/resources', { path: `${folder}/${name}`, fields: 'name' }).code === 200;
  try {
    const lost = LAYOUT_PARTS.find(part => names[part.kind] && !exists(names[part.kind]));
    if (lost) return { error: { code: 'LAYOUT_UPLOAD_FAILED', message: `${lost.title} ${names[lost.kind]} не дошёл до Яндекс Диска. Загрузите его ещё раз` } };
    return withScriptLock('LAYOUT_UPLOAD_FAILED', () => {
      const today = Utilities.formatDate(new Date(), TIME_ZONE, 'dd.MM.yyyy');
      if (names.layout) {
        saveCurrentLayoutRow({
          company: layout.company.prefix, sku: layout.sku, name: diskName,
          size: normalSize(field(request.size, 60)) || field(request.size, 60), version,
          file: names.layout, pdf: names.pdf, source: names.source, by: uploaderName(access), date: today
        });
        setArticleLayout(layout, names.layout, version);
        if (diskName) setFileProperty(`${folder}/${names.layout}`, LAYOUT_NAME_PROPERTY, diskName);
        // Прежние версии — в «Архив» папки макета. Не перенеслись — версия всё равно записана.
        let archived = [];
        try {
          archived = archiveOlderVersions(folder, fileStem(names.layout));
        } catch (error) {
          console.warn(`Архив макета не обновлён: ${error.message}`);
        }
        return { ok: true, version, file: names.layout, pdf: names.pdf, source: names.source, archived };
      }
      const last = layout.rows[0];
      if (!last || last.version !== version) return { error: { code: 'LAYOUT_CHANGED', message: 'Версии макета уже изменились. Обновите страницу' } };
      const sheet = layoutsSheet();
      LAYOUT_PARTS.filter(part => part.kind !== 'layout' && names[part.kind]).forEach(part => {
        sheet.getRange(last.row, headerColumn(sheet, part.column)).setNumberFormat('@').setValue(names[part.kind]);
      });
      return { ok: true, version, file: last.file, pdf: names.pdf || last.pdf, source: names.source || last.source };
    });
  } catch (error) {
    console.error(error);
    const reason = error.kind === 'auth' ? LAYOUT_ALERT_TEXT : error.message;
    return { error: { code: 'LAYOUT_UPLOAD_FAILED', message: `Не удалось записать версию: ${reason}` } };
  }
}

// deleteLayoutVersion: { company, sku, version } — последняя версия в корзину Диска (макет, PDF и спуск)
// и её строка с листа; у артикула встаёт предыдущая из «Архива». Версию, которая печаталась или попала
// в папку заявки, удалить нельзя (решение от 18.12.2026): поверх неё загружают новую.
function deleteLayoutVersionReply(request, role) {
  if (role !== 'admin') return { error: ADMIN_REQUIRED };
  const config = layoutsConfig();
  if (!config.token) return { error: LAYOUTS_NOT_CONFIGURED };
  const layout = layoutOf(request);
  if (layout.error) return { error: layout.error };
  const last = layout.rows[0];
  if (!last || last.version !== Number(request.version)) return { error: { code: 'LAYOUT_CHANGED', message: 'Удалить можно только последнюю версию. Обновите страницу' } };
  try {
    return withScriptLock('LAYOUT_DELETE_FAILED', () => {
      const scan = scanLayoutFiles(config.root, config.ordersRoot, [config.ordersRoot]);
      const locked = layoutVersionLock(last, ordersWithFiles(scan.extra[0]), 'удалить');
      if (locked) return { error: locked };
      const files = scan.files.filter(file => !isDraftPath(file.path));
      const trash = name => {
        const file = name && files.find(item => layoutKey(item.name) === layoutKey(name));
        if (!file || !insideLayoutsRoot(file.path, config.root)) return '';
        const reply = diskRequest('delete', '/resources', { path: file.path, permanently: 'false' });
        if (reply.code >= 300 && reply.code !== 404) diskFail(reply, `Файл ${file.name}`);
        return file.name;
      };
      const trashed = [trash(last.file), trash(last.pdf), trash(last.source)].filter(Boolean);
      layoutsSheet().deleteRow(last.row);
      const folder = layoutFolder(config.root, layout.company.prefix, layout.sku);
      const previous = restorePreviousVersion(layout, folder, last);
      if (!previous) trashEmptyLayoutFolder(folder);
      return { ok: true, version: last.version, trashed, current: previous ? previous.file : '' };
    });
  } catch (error) {
    console.error(error);
    const reason = error.kind === 'auth' ? LAYOUT_ALERT_TEXT : error.message;
    return { error: { code: 'LAYOUT_DELETE_FAILED', message: `Не удалось удалить версию: ${reason}` } };
  }
}

// ───── Макеты без артикула ─────
// Дизайнер готовит макет раньше, чем заводят артикул (решение от 18.12.2026). У такого макета — компания и имя
// на Диске, версий нет. Файлы — в папке «Без артикула/<имя>» папки компании и называются по имени:
// «Акция весна.jpg», «.pdf», спуск — своё расширение или «_спуск.pdf» (layoutPartName). Назначение на артикул
// переименовывает файлы по правилу артикула и делает их новой версией; отвязка — обратно, под прежним именем.
const LAYOUT_DRAFTS_FOLDER = 'Без артикула';
// Имя на Диске у версии артикула хранится ещё и в свойстве её JPEG: строка листа есть только у актуальной версии,
// а версия, вернувшаяся из «Архива», должна знать своё имя, чтобы её можно было отвязать.
const LAYOUT_NAME_PROPERTY = 'fbprint_name';
const LAYOUT_NAME_MAX = 100;

// Папка макета без артикула: «disk:/ФБ-ПРИНТ/Макеты/ГФ/Без артикула/Акция весна».
function draftFolder(root, prefix, name) {
  return `${root}/${prefix}/${LAYOUT_DRAFTS_FOLDER}/${name}`;
}

// Файл лежит в папке макетов без артикула: такие файлы не ищутся как макеты артикулов.
function isDraftPath(path) {
  return diskPathKey(path).split('/').includes(layoutKey(LAYOUT_DRAFTS_FOLDER));
}

// Строка «Макетов» — макет без артикула: артикула нет, имя есть.
function isDraftRow(row) {
  return !row.sku && Boolean(row.name);
}

// Имя на Диске из запроса: пробелы по краям убраны, подряд идущие — один.
function layoutName(value) {
  return String(value === undefined || value === null ? '' : value).replace(/\s+/g, ' ').trim().slice(0, 300);
}

// Ошибка имени на Диске или ''. Имя — это и папка, и файлы: знаки, запрещённые в именах файлов, не годятся.
// «_спуск» в конце спутал бы картинку со спуском (versionStem).
function layoutNameProblem(name) {
  if (!name) return 'Укажите имя макета на Диске';
  if (name.length > LAYOUT_NAME_MAX) return `Имя на Диске — не длиннее ${LAYOUT_NAME_MAX} знаков`;
  if (/[\\/:*?"<>|]/.test(name)) return 'В имени на Диске нельзя использовать знаки / \\ : * ? " < > |';
  if (/^\.|\.$/.test(name)) return 'Имя на Диске не может начинаться или заканчиваться точкой';
  if (new RegExp(`${LAYOUT_SOURCE_MARK}$`, 'i').test(name)) return `Имя на Диске не может заканчиваться на «${LAYOUT_SOURCE_MARK}»`;
  return '';
}

// Номер новой версии макета артикула и имя её файлов без расширения: самый большой номер из строк «Макетов»
// и файлов на Диске (с «Архивом») + 1. Номер занят каким-то файлом той же части — берётся следующий.
// parts — [{ kind, upload }]: какие части будут у версии и как назывались файлы у пользователя.
function nextLayoutVersion(layout, files, size, parts) {
  const taken = new Set(files.map(file => layoutKey(file.name)));
  const ownFile = file => {
    const parsed = parseLayoutName(file.name);
    return parsed && layoutKey(parsed.prefix) === layoutKey(layout.company.prefix) && layoutKey(parsed.sku) === layoutKey(layout.sku);
  };
  const used = [...layout.rows.map(item => item.version), ...files.filter(ownFile).map(file => layoutFileVersion(file.name))];
  const build = number => [layout.company.layoutPrefix, layout.sku, String(number)].concat(layoutSizePart(size) ? [layoutSizePart(size)] : []).join('_');
  let version = Math.max(0, ...used) + 1;
  let stem = build(version);
  const busy = candidate => parts.some(part => taken.has(layoutKey(layoutPartName(candidate, part.kind, part.upload))));
  while (busy(stem)) stem = build(++version);
  return { version, stem };
}

// «Макет» и «Версия» у всех строк артикула макета. replacing — менять только строки, где сейчас стоит этот файл.
function setArticleLayout(layout, file, version, replacing = null) {
  if (!layout.sku) return;
  articleRowsWithSku(layout.sku, layout.company.layoutPrefix).forEach(place => {
    if (replacing !== null && layoutKey(place.sheet.getRange(place.row, LAYOUT_COLUMN).getValue()) !== layoutKey(replacing)) return;
    place.sheet.getRange(place.row, LAYOUT_COLUMN).setValue(file);
    const column = articleExtraColumns(place.sheet).version;
    if (column >= 0) place.sheet.getRange(place.row, column + 1).setValue(file ? version : '');
  });
}

// Предыдущая версия снова актуальная: её файлы — из «Архива» обратно в папку макета, строка — на «Макеты», она
// встаёт в «Макет» и «Версию» артикула вместо снятой last. Нет её — «Макет» пустой. На листе прежних строк нет,
// поэтому версия ищется по именам файлов в «Архиве» (дата загрузки при этом неизвестна); печаталась ли она и её
// имя на Диске — из свойств её JPEG. Строку last вызывающий уже удалил. Возвращает предыдущую версию или null.
function restorePreviousVersion(layout, folder, last) {
  let previous = null;
  try {
    previous = previousFromArchive(folder, last.version);
    if (previous) {
      restoreFromArchive(folder, previous.stem);
      const properties = fileProperties(`${folder}/${previous.file}`);
      appendLayoutRow({
        company: layout.company.prefix, sku: layout.sku, size: last.size, name: text(properties[LAYOUT_NAME_PROPERTY] || ''),
        version: previous.version, file: previous.file, pdf: previous.pdf, source: previous.source, by: '', date: '',
        ...splitPrintedMark(text(properties[LAYOUT_PRINTED_PROPERTY] || ''))
      });
    }
  } catch (error) {
    console.warn(`Предыдущая версия не возвращена из архива: ${error.message}`);
  }
  setArticleLayout(layout, previous ? previous.file : '', previous ? previous.version : '', last.file);
  return previous;
}

// Какие заявки получили файл: Map имя файла (layoutKey) → номера заявок по папкам «FB-0042 10.20.30».
function ordersWithFiles(orderFiles) {
  const found = new Map();
  (orderFiles || []).forEach(file => {
    const number = text(parentPath(file.path).split('/').pop()).split(' ')[0];
    const key = layoutKey(file.name);
    if (!found.has(key)) found.set(key, []);
    if (number && !found.get(key).includes(number)) found.get(key).push(number);
  });
  return found;
}

// Ошибка, если версию row нельзя снять с артикула (verb — «удалить» или «отвязать»): она печаталась или её файл
// уже лежит в папке заявки — это всё равно что печать (решение от 18.12.2026). Иначе null.
function layoutVersionLock(row, inOrders, verb) {
  const orders = inOrders.get(layoutKey(row.file)) || [];
  const why = row.printed
    ? `уже печаталась (${row.printed})`
    : orders.length ? `уже попала в ${orders.length > 1 ? 'заявки' : 'заявку'} ${limitedList(orders, 80)}` : '';
  if (!why) return null;
  return { code: 'LAYOUT_LOCKED', message: `Версия ${row.version} ${why}: её нельзя ${verb}. Загрузите поверх новую версию` };
}

// Пользовательские свойства файла на Диске: {}; не прочитались — тоже {}.
function fileProperties(path) {
  try {
    const reply = diskRequest('get', '/resources', { path, fields: 'custom_properties' });
    return reply.code === 200 ? reply.body.custom_properties || {} : {};
  } catch (error) {
    return {};
  }
}

// Пишет одно свойство файла. Не записалось — только предупреждение в журнал.
function setFileProperty(path, key, value) {
  try {
    const reply = diskRequest('patch', '/resources', { path }, { custom_properties: { [key]: value } });
    if (reply.code >= 300) console.warn(`Свойство ${key} не записано у ${path}: ${reply.code}`);
  } catch (error) {
    console.warn(`Свойство ${key} не записано у ${path}: ${error.message}`);
  }
}

// Перенос файла на Диске без перезаписи. 202 — Диск переносит сам, считаем перенесённым.
function moveDiskFile(from, to) {
  const reply = diskRequest('post', '/resources/move', { from, path: to, overwrite: 'false' });
  if (reply.code === 201 || reply.code === 202) return;
  const name = from.split('/').pop();
  if (reply.code === 404) throw DiskError('fatal', `файла ${name} уже нет на Диске`);
  if (reply.code === 409) throw DiskError('fatal', `на Диске уже есть ${to.split('/').pop()}`);
  diskFail(reply, `Перенос ${name}`);
}

// Переносит пары { from, to } по порядку. Сбой посередине — перенесённые возвращаются на место, ошибка дальше.
function moveDiskFiles(moves) {
  const done = [];
  try {
    moves.forEach(move => {
      moveDiskFile(move.from, move.to);
      done.push(move);
    });
  } catch (error) {
    done.reverse().forEach(move => {
      try {
        moveDiskFile(move.to, move.from);
      } catch (back) {
        console.warn(`${move.to} не возвращён на место: ${back.message}`);
      }
    });
    throw error;
  }
}

// В корзину Диска (оттуда можно восстановить). Нет такого — не ошибка.
function trashDiskPath(path) {
  const reply = diskRequest('delete', '/resources', { path, permanently: 'false' });
  if (reply.code >= 300 && reply.code !== 404) diskFail(reply, `Удаление ${path.split('/').pop()}`);
}

// Пустая папка — в корзину; в ней что-то есть (файл или папка) или не удалилась — остаётся, это не ошибка.
// Пустота — по числу всего, что внутри, а не только файлов: папка с «Архивом» пустой не считается.
function trashEmptyFolder(path) {
  try {
    const reply = diskRequest('get', '/resources', { path, limit: 1, fields: '_embedded.total' });
    if (reply.code === 404) return;
    if (reply.code >= 300) diskFail(reply, `Папка ${path}`);
    if (Number((reply.body._embedded || {}).total) === 0) trashDiskPath(path);
  } catch (error) {
    console.warn(`Папка ${path} не убрана: ${error.message}`);
  }
}

// У артикула не осталось версий (отвязали или удалили последнюю) — его папка и пустой «Архив» в корзину.
// Файлы в «Архиве» остались — папка остаётся вместе с ними.
function trashEmptyLayoutFolder(folder) {
  trashEmptyFolder(`${folder}/${LAYOUT_ARCHIVE_FOLDER}`);
  trashEmptyFolder(folder);
}

// Размер артикула для имени файла: из его категории, иначе из «Размера» строки. Нет артикула — ''.
function articleLayoutSize(company, sku) {
  const spreadsheet = SpreadsheetApp.getActiveSpreadsheet();
  const entry = articleEntries(spreadsheet).find(({ values, company: own }) => own.id === company.id && layoutKey(values[2]) === layoutKey(sku));
  if (!entry) return '';
  const category = text(entry.values[0] ?? '');
  const categoryRow = category ? rows(spreadsheet, 'Категории', 1).find(row => text(row[0]) === category) : null;
  return normalSize(text((categoryRow && categoryRow[1]) || entry.values[3] || ''));
}

// Макет без артикула компании по имени (строка «Макетов») или null.
function draftRowOf(prefix, name) {
  return readLayoutRows().find(row => isDraftRow(row) && layoutKey(row.company) === layoutKey(prefix) && layoutKey(row.name) === layoutKey(name)) || null;
}

// Имя свободно у компании: нет макета без артикула с таким именем и нет файлов в его папке на Диске.
function draftNameProblem(config, company, name) {
  if (draftRowOf(company.prefix, name)) return `У компании ${company.prefix} уже есть макет без артикула «${name}». Выберите другое имя`;
  if (folderFiles(draftFolder(config.root, company.prefix, name)).length) return `На Диске уже есть папка «${LAYOUT_DRAFTS_FOLDER}/${name}» компании ${company.prefix}. Выберите другое имя`;
  return '';
}

// layoutUploadStart без артикула: { company, name, layoutFile?, pdfFile?, sourceFile? }.
// layoutFile — новый макет без артикула (имя должно быть свободно); без него — PDF и спуск к уже созданному.
function draftUploadStartReply(request, config) {
  const company = findCompany(field(request.company, 20));
  if (!company) return { error: { code: 'LAYOUT_INVALID', message: 'Неизвестная компания' } };
  const name = layoutName(request.name);
  const problem = layoutNameProblem(name);
  if (problem) return { error: { code: 'LAYOUT_INVALID', message: problem } };
  const chosen = LAYOUT_PARTS.filter(part => request[part.field]);
  const wrong = chosen.find(part => !part.exts.includes(fileExt(request[part.field])));
  if (wrong) return { error: { code: 'LAYOUT_INVALID', message: wrong.error } };
  if (!chosen.length) return { error: { code: 'LAYOUT_INVALID', message: 'Выберите макет, PDF или спуск' } };
  try {
    const folder = draftFolder(config.root, company.prefix, name);
    if (request.layoutFile) {
      const taken = draftNameProblem(config, company, name);
      if (taken) return { error: { code: 'LAYOUT_INVALID', message: taken } };
    } else {
      const draft = draftRowOf(company.prefix, name);
      if (!draft) return { error: { code: 'LAYOUT_CHANGED', message: `Макета без артикула «${name}» уже нет. Обновите страницу` } };
      const twin = chosen.find(part => draft[part.kind]);
      if (twin) return { error: { code: 'LAYOUT_INVALID', message: `У макета «${name}» уже есть ${twin.title === 'PDF' ? 'PDF' : 'спуск'}` } };
    }
    ensureDiskFolder(folder);
    const uploads = chosen.map(part => ({ kind: part.kind, path: `${folder}/${layoutPartName(name, part.kind, request[part.field])}` }));
    uploads.forEach(item => { item.href = uploadHref(item.path); });
    const file = kind => { const item = uploads.find(upload => upload.kind === kind); return item ? item.path.split('/').pop() : ''; };
    return { ok: true, draft: true, company: company.prefix, name, file: file('layout'), pdf: file('pdf'), source: file('source'), uploads };
  } catch (error) {
    console.error(error);
    const reason = error.kind === 'auth' ? LAYOUT_ALERT_TEXT : error.message;
    return { error: { code: 'LAYOUT_UPLOAD_FAILED', message: `Не удалось подготовить загрузку: ${reason}` } };
  }
}

// layoutUploadFinish без артикула: { company, name, file?, pdf?, source? } — после того как браузер положил файлы.
// file — новая строка макета без артикула; без него — PDF и спуск в строку уже созданного.
function draftUploadFinishReply(request, config, access) {
  const company = findCompany(field(request.company, 20));
  if (!company) return { error: { code: 'LAYOUT_INVALID', message: 'Неизвестная компания' } };
  const name = layoutName(request.name);
  const problem = layoutNameProblem(name);
  if (problem) return { error: { code: 'LAYOUT_INVALID', message: problem } };
  const names = { layout: field(request.file, 200), pdf: field(request.pdf, 200), source: field(request.source, 200) };
  if (!names.layout && !names.pdf && !names.source) return { error: { code: 'LAYOUT_INVALID', message: 'Загрузка заполнена неверно' } };
  const folder = draftFolder(config.root, company.prefix, name);
  // Имена файлов ставит скрипт: прислали другие — это не наша загрузка.
  const own = LAYOUT_PARTS.every(part => !names[part.kind] || versionStem(names[part.kind]) === name);
  if (!own) return { error: { code: 'LAYOUT_INVALID', message: 'Загрузка заполнена неверно' } };
  try {
    const exists = file => diskRequest('get', '/resources', { path: `${folder}/${file}`, fields: 'name' }).code === 200;
    const lost = LAYOUT_PARTS.find(part => names[part.kind] && !exists(names[part.kind]));
    if (lost) return { error: { code: 'LAYOUT_UPLOAD_FAILED', message: `${lost.title} ${names[lost.kind]} не дошёл до Яндекс Диска. Загрузите его ещё раз` } };
    return withScriptLock('LAYOUT_UPLOAD_FAILED', () => {
      const draft = draftRowOf(company.prefix, name);
      if (names.layout) {
        if (draft) return { error: { code: 'LAYOUT_CHANGED', message: `Макет без артикула «${name}» уже есть. Обновите страницу` } };
        appendLayoutRow({
          company: company.prefix, sku: '', name, file: names.layout, pdf: names.pdf, source: names.source,
          by: uploaderName(access), date: Utilities.formatDate(new Date(), TIME_ZONE, 'dd.MM.yyyy')
        });
        return { ok: true, draft: true, name, file: names.layout, pdf: names.pdf, source: names.source };
      }
      if (!draft) return { error: { code: 'LAYOUT_CHANGED', message: `Макета без артикула «${name}» уже нет. Обновите страницу` } };
      const sheet = layoutsSheet();
      LAYOUT_PARTS.filter(part => part.kind !== 'layout' && names[part.kind]).forEach(part => {
        sheet.getRange(draft.row, headerColumn(sheet, part.column)).setNumberFormat('@').setValue(names[part.kind]);
      });
      return { ok: true, draft: true, name, file: draft.file, pdf: names.pdf || draft.pdf, source: names.source || draft.source };
    });
  } catch (error) {
    console.error(error);
    const reason = error.kind === 'auth' ? LAYOUT_ALERT_TEXT : error.message;
    return { error: { code: 'LAYOUT_UPLOAD_FAILED', message: `Не удалось записать макет: ${reason}` } };
  }
}

// Ответ по сбою Диска внутри действия с макетом: токен не принят — общий текст про токен.
function layoutFailure(code, what, error) {
  console.error(error);
  const reason = error.kind === 'auth' ? LAYOUT_ALERT_TEXT : error.message;
  return { error: { code, message: `${what}: ${reason}` } };
}

// assignLayout: { company, name, sku } — макет без артикула становится новой версией артикула той же компании.
// Номер — как у загрузки (nextLayoutVersion), размер — артикула. Файлы переименовываются по правилу артикула
// и переезжают в его папку, прежняя версия — в «Архив». «Загрузил» — кто создал макет, «Дата» — сегодня.
function assignLayoutReply(request, role) {
  if (role !== 'admin') return { error: ADMIN_REQUIRED };
  const config = layoutsConfig();
  if (!config.token) return { error: LAYOUTS_NOT_CONFIGURED };
  const company = findCompany(field(request.company, 20));
  const name = layoutName(request.name);
  const sku = field(request.sku, ARTICLE_LIMITS.sku);
  if (!company || !name || !sku) return { error: { code: 'LAYOUT_INVALID', message: 'Укажите компанию, макет и артикул' } };
  if (!articleRowsWithSku(sku, company.layoutPrefix).length) {
    return { error: { code: 'LAYOUT_INVALID', message: `Артикула ${company.prefix} ${sku} нет на листе «Артикулы». Сначала заведите его` } };
  }
  try {
    return withScriptLock('LAYOUT_ASSIGN_FAILED', () => {
      const draft = draftRowOf(company.prefix, name);
      if (!draft) return { error: { code: 'LAYOUT_CHANGED', message: `Макета без артикула «${name}» уже нет. Обновите страницу` } };
      const layout = layoutOf({ company: company.prefix, sku });
      if (layout.error) return { error: layout.error };
      const size = articleLayoutSize(company, layout.sku) || (layout.rows[0] ? layout.rows[0].size : '');
      const from = draftFolder(config.root, company.prefix, draft.name);
      const parts = [['layout', draft.file], ['pdf', draft.pdf], ['source', draft.source]]
        .filter(([, file]) => file).map(([kind, upload]) => ({ kind, upload }));
      const { version, stem } = nextLayoutVersion(layout, listLayoutFiles(config.root, config.ordersRoot), size, parts);
      const folder = layoutFolder(config.root, company.prefix, layout.sku);
      const target = part => layoutPartName(stem, part.kind, part.upload);
      ensureDiskFolder(folder);
      moveDiskFiles(parts.map(part => ({ from: `${from}/${part.upload}`, to: `${folder}/${target(part)}` })));
      const file = kind => { const part = parts.find(item => item.kind === kind); return part ? target(part) : ''; };
      // Строку макета без артикула — до записи версии: saveCurrentLayoutRow удаляет и дописывает строки.
      layoutsSheet().deleteRow(draft.row);
      saveCurrentLayoutRow({
        company: company.prefix, sku: layout.sku, name: draft.name, size, version,
        file: file('layout'), pdf: file('pdf'), source: file('source'), by: draft.by,
        date: Utilities.formatDate(new Date(), TIME_ZONE, 'dd.MM.yyyy')
      });
      setArticleLayout(layout, file('layout'), version);
      setFileProperty(`${folder}/${file('layout')}`, LAYOUT_NAME_PROPERTY, draft.name);
      let archived = [];
      try {
        archived = archiveOlderVersions(folder, stem);
      } catch (error) {
        console.warn(`Архив макета не обновлён: ${error.message}`);
      }
      trashEmptyFolder(from);
      return { ok: true, company: company.prefix, sku: layout.sku, version, file: file('layout'), pdf: file('pdf'), source: file('source'), archived };
    });
  } catch (error) {
    return layoutFailure('LAYOUT_ASSIGN_FAILED', 'Не удалось назначить макет', error);
  }
}

// unassignLayout: { company, sku, version, name? } — последняя версия артикула снова становится макетом без артикула
// под своим именем на Диске (name — если имени у версии нет или оно занято). Печаталась или попала в заявку — нельзя.
// У артикула встаёт предыдущая версия из «Архива», как при удалении.
function unassignLayoutReply(request, role) {
  if (role !== 'admin') return { error: ADMIN_REQUIRED };
  const config = layoutsConfig();
  if (!config.token) return { error: LAYOUTS_NOT_CONFIGURED };
  const layout = layoutOf(request);
  if (layout.error) return { error: layout.error };
  const last = layout.rows[0];
  if (!last || last.version !== Number(request.version)) return { error: { code: 'LAYOUT_CHANGED', message: 'Отвязать можно только последнюю версию. Обновите страницу' } };
  try {
    return withScriptLock('LAYOUT_UNASSIGN_FAILED', () => {
      const scan = scanLayoutFiles(config.root, config.ordersRoot, [config.ordersRoot]);
      const locked = layoutVersionLock(last, ordersWithFiles(scan.extra[0]), 'отвязать');
      if (locked) return { error: locked };
      const folder = layoutFolder(config.root, layout.company.prefix, layout.sku);
      const name = layoutName(request.name) || last.name || layoutName(fileProperties(`${folder}/${last.file}`)[LAYOUT_NAME_PROPERTY]);
      if (!name) return { error: { code: 'LAYOUT_NAME_REQUIRED', message: 'У этой версии нет имени на Диске. Укажите, под каким именем она станет макетом без артикула' } };
      const problem = layoutNameProblem(name) || draftNameProblem(config, layout.company, name);
      if (problem) return { error: { code: 'LAYOUT_NAME_REQUIRED', message: problem, name } };
      const parts = [['layout', last.file], ['pdf', last.pdf], ['source', last.source]].filter(([, file]) => file);
      const to = draftFolder(config.root, layout.company.prefix, name);
      const target = ([kind, file]) => layoutPartName(name, kind, file);
      ensureDiskFolder(to);
      moveDiskFiles(parts.map(part => ({ from: `${folder}/${part[1]}`, to: `${to}/${target(part)}` })));
      const file = kind => { const part = parts.find(item => item[0] === kind); return part ? target(part) : ''; };
      layoutsSheet().deleteRow(last.row);
      const previous = restorePreviousVersion(layout, folder, last);
      if (!previous) trashEmptyLayoutFolder(folder);
      appendLayoutRow({
        company: layout.company.prefix, sku: '', name, file: file('layout'), pdf: file('pdf'), source: file('source'),
        by: last.by, date: last.date
      });
      return { ok: true, name, file: file('layout'), current: previous ? previous.file : '' };
    });
  } catch (error) {
    return layoutFailure('LAYOUT_UNASSIGN_FAILED', 'Не удалось отвязать макет', error);
  }
}

// moveLayoutDraft: { company, name, toCompany } — макет без артикула переезжает к другой компании: её артикулы
// потом можно выбрать при назначении. Имя у новой компании должно быть свободно.
function moveLayoutDraftReply(request, role) {
  if (role !== 'admin') return { error: ADMIN_REQUIRED };
  const config = layoutsConfig();
  if (!config.token) return { error: LAYOUTS_NOT_CONFIGURED };
  const company = findCompany(field(request.company, 20));
  const target = findCompany(field(request.toCompany, 20));
  const name = layoutName(request.name);
  if (!company || !target || !name) return { error: { code: 'LAYOUT_INVALID', message: 'Укажите макет и новую компанию' } };
  if (company.prefix === target.prefix) return { error: { code: 'LAYOUT_INVALID', message: `Макет уже у компании ${target.prefix}` } };
  try {
    return withScriptLock('LAYOUT_MOVE_FAILED', () => {
      const draft = draftRowOf(company.prefix, name);
      if (!draft) return { error: { code: 'LAYOUT_CHANGED', message: `Макета без артикула «${name}» уже нет. Обновите страницу` } };
      const taken = draftNameProblem(config, target, draft.name);
      if (taken) return { error: { code: 'LAYOUT_INVALID', message: taken } };
      const from = draftFolder(config.root, company.prefix, draft.name);
      const to = draftFolder(config.root, target.prefix, draft.name);
      ensureDiskFolder(to);
      moveDiskFiles([draft.file, draft.pdf, draft.source].filter(Boolean).map(file => ({ from: `${from}/${file}`, to: `${to}/${file}` })));
      const sheet = layoutsSheet();
      sheet.getRange(draft.row, headerColumn(sheet, 'Компания')).setNumberFormat('@').setValue(target.prefix);
      trashEmptyFolder(from);
      return { ok: true, company: target.prefix, name: draft.name };
    });
  } catch (error) {
    return layoutFailure('LAYOUT_MOVE_FAILED', 'Не удалось сменить компанию', error);
  }
}

// deleteLayoutDraft: { company, name } — файлы макета без артикула и его папка в корзину Диска, строка — с листа.
function deleteLayoutDraftReply(request, role) {
  if (role !== 'admin') return { error: ADMIN_REQUIRED };
  const config = layoutsConfig();
  if (!config.token) return { error: LAYOUTS_NOT_CONFIGURED };
  const company = findCompany(field(request.company, 20));
  const name = layoutName(request.name);
  if (!company || !name) return { error: { code: 'LAYOUT_INVALID', message: 'Укажите макет' } };
  try {
    return withScriptLock('LAYOUT_DELETE_FAILED', () => {
      const draft = draftRowOf(company.prefix, name);
      if (!draft) return { error: { code: 'LAYOUT_CHANGED', message: `Макета без артикула «${name}» уже нет. Обновите страницу` } };
      const folder = draftFolder(config.root, company.prefix, draft.name);
      const trashed = [draft.file, draft.pdf, draft.source].filter(Boolean);
      trashed.forEach(file => trashDiskPath(`${folder}/${file}`));
      layoutsSheet().deleteRow(draft.row);
      trashEmptyFolder(folder);
      return { ok: true, name: draft.name, trashed };
    });
  } catch (error) {
    return layoutFailure('LAYOUT_DELETE_FAILED', 'Не удалось удалить макет', error);
  }
}

// ───── Доступы: роли и разрешения ─────
// Лист «Доступы»: строка на разрешение — «Разрешение» (название), «Код», дальше колонка на роль с флажками.
// Роли «Админ» и «Заказчик» есть всегда: заказчики с листа «Заказчики» входят с ролью «Заказчик».
// Остальные (например «Дизайнер») — системные заказчики: строка на «Заказчиках» с «Системный» = да и своей ролью.
// Пароль ADMIN_PASSWORD из свойств скрипта — запасной вход: у него все разрешения, что бы ни стояло на листе.
// У «Админа» нельзя выключить «Управлять доступами»: иначе никто не сможет вернуть доступы.
const ACCESS_SHEET = 'Доступы';
const ADMIN_ROLE = 'Админ';
const CUSTOMER_ROLE = 'Заказчик';
const FIXED_ROLES = [ADMIN_ROLE, CUSTOMER_ROLE];
const PERMISSIONS = [
  { key: 'calc', group: 'Расчёт и заявки', title: 'Считать и отправлять заявки' },
  { key: 'orders', group: 'Расчёт и заявки', title: 'Видеть заявки' },
  { key: 'allCompanies', group: 'Расчёт и заявки', title: 'Все компании (без него — только свои)' },
  { key: 'orderStatus', group: 'Расчёт и заявки', title: 'Менять статус заявки' },
  { key: 'orderDelete', group: 'Расчёт и заявки', title: 'Удалять заявки' },
  { key: 'orderLayouts', group: 'Расчёт и заявки', title: 'Пересобирать папку макетов заявки' },
  { key: 'techTable', group: 'Расчёт и заявки', title: 'Скачивать техтаблицу' },
  { key: 'customerEmail', group: 'Расчёт и заявки', title: 'Писать письмо заказчику' },
  { key: 'articles', group: 'Артикулы', title: 'Видеть артикулы' },
  { key: 'articleEdit', group: 'Артикулы', title: 'Добавлять и менять артикулы' },
  { key: 'articleDelete', group: 'Артикулы', title: 'Удалять артикулы' },
  { key: 'categories', group: 'Категории', title: 'Видеть категории' },
  { key: 'categoryEdit', group: 'Категории', title: 'Добавлять и менять категории' },
  { key: 'categoryDelete', group: 'Категории', title: 'Удалять категории' },
  { key: 'customers', group: 'Заказчики и компании', title: 'Видеть заказчиков и компании' },
  { key: 'customerEdit', group: 'Заказчики и компании', title: 'Менять заказчиков и компании' },
  { key: 'customerPasswords', group: 'Заказчики и компании', title: 'Задавать пароли заказчикам' },
  { key: 'layouts', group: 'Макеты', title: 'Видеть макеты' },
  { key: 'layoutDownload', group: 'Макеты', title: 'Скачивать макеты и спуски' },
  { key: 'layoutUpload', group: 'Макеты', title: 'Загружать макеты' },
  // Назначение и отвязка — своё право (решение от 18.12.2026): загрузка, удаление и привязка выдаются по отдельности.
  { key: 'layoutAssign', group: 'Макеты', title: 'Назначать и отвязывать макеты' },
  { key: 'layoutDelete', group: 'Макеты', title: 'Удалять макеты' },
  { key: 'access', group: 'Доступы', title: 'Управлять ролями, доступами и пользователями' }
];
const PERMISSION_KEYS = PERMISSIONS.map(item => item.key);
// Что стоит, пока листа «Доступы» нет, и для разрешений, которых на листе ещё нет.
const DEFAULT_GRANTS = {
  [ADMIN_ROLE]: PERMISSION_KEYS,
  [CUSTOMER_ROLE]: ['calc', 'orders'],
  'Дизайнер': ['layouts', 'layoutDownload', 'layoutUpload']
};
// Какое разрешение нужно действию (любое из списка). Нет в списке — проверки нет (catalog: его просит каждый вход).
const ACTION_PERMISSIONS = {
  order: ['calc'],
  orders: ['orders'],
  orderLines: ['orders'],
  setOrderStatus: ['orderStatus'],
  deleteOrder: ['orderDelete'],
  rebuildLayouts: ['orderLayouts'],
  techData: ['techTable'],
  markPrinted: ['techTable'],
  sendCustomerEmail: ['customerEmail'],
  articleLayouts: ['articles'],
  layoutPreviews: ['articles', 'layouts'],
  saveArticle: ['articleEdit'],
  deleteArticle: ['articleDelete'],
  categoryRows: ['categories'],
  saveCategory: ['categoryEdit'],
  deleteCategory: ['categoryDelete'],
  customers: ['customers'],
  saveCustomer: ['customerEdit'],
  saveCompany: ['customerEdit'],
  setCustomerPassword: ['customerPasswords'],
  layouts: ['layouts'],
  layoutDownload: ['layoutDownload'],
  layoutImage: ['layoutDownload'],
  layoutUploadStart: ['layoutUpload'],
  layoutUploadFinish: ['layoutUpload'],
  deleteLayoutVersion: ['layoutDelete'],
  assignLayout: ['layoutAssign'],
  unassignLayout: ['layoutAssign'],
  // Смена компании решает, на чьи артикулы макет можно назначить, — поэтому с привязкой.
  moveLayoutDraft: ['layoutAssign'],
  deleteLayoutDraft: ['layoutDelete'],
  access: ['access'],
  saveAccess: ['access'],
  saveUser: ['access'],
  deleteUser: ['access']
};
const FORBIDDEN = { code: 'ADMIN_REQUIRED', message: 'Нет доступа к этому действию' };

// Отказ по правам с названием недостающего разрешения: «Не хватает доступа: «Скачивать техтаблицу»…».
// needed — коды, любого из которых хватило бы. Код ошибки прежний: сайт по нему понимает, что дело в правах.
function forbidden(needed) {
  const titles = needed.map(key => (PERMISSIONS.find(item => item.key === key) || {}).title).filter(Boolean);
  if (!titles.length) return FORBIDDEN;
  return {
    code: 'ADMIN_REQUIRED',
    message: `Не хватает доступа: «${titles.join('» или «')}». Его выдаёт администратор на странице «Доступы».`,
    permissions: needed
  };
}

const roleKey = name => text(name).toLocaleLowerCase('ru-RU').replace(/ё/g, 'е');

// Роли и их разрешения: { roles: ['Админ', 'Заказчик', …], grants: { роль: Set(коды) } }.
// Нет листа — роли и разрешения по умолчанию. Разрешения, которых нет на листе, — по умолчанию.
function readAccess() {
  const sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(ACCESS_SHEET);
  const grants = {};
  let roles = Object.keys(DEFAULT_GRANTS);
  if (sheet && sheet.getLastRow() >= 1) {
    const header = sheetHeader(sheet);
    const codeAt = header.indexOf('Код');
    roles = header.slice(codeAt + 1).map(text).filter(Boolean);
    const values = sheet.getLastRow() > 1 ? sheet.getRange(2, 1, sheet.getLastRow() - 1, header.length).getValues() : [];
    const onSheet = new Set(values.map(row => text(row[codeAt])));
    roles.forEach((role, index) => {
      const column = codeAt + 1 + index;
      const set = new Set(values.filter(row => row[column] === true || /^(true|да|1)$/i.test(text(row[column]))).map(row => text(row[codeAt])));
      // Разрешение появилось в коде после того, как лист заполнили, — по умолчанию.
      PERMISSION_KEYS.filter(key => !onSheet.has(key) && (DEFAULT_GRANTS[role] || []).includes(key)).forEach(key => set.add(key));
      grants[role] = set;
    });
  } else {
    roles.forEach(role => { grants[role] = new Set(DEFAULT_GRANTS[role]); });
  }
  FIXED_ROLES.filter(role => !roles.includes(role)).forEach(role => {
    roles.unshift(role);
    grants[role] = new Set(DEFAULT_GRANTS[role]);
  });
  grants[ADMIN_ROLE].add('access');
  // Права «Заказчика» постоянные, что бы ни стояло на листе (решение от 18.12.2026): считать и отправлять заявки,
  // видеть свои. Макетов заказчик не видит.
  grants[CUSTOMER_ROLE] = new Set(DEFAULT_GRANTS[CUSTOMER_ROLE]);
  roles = FIXED_ROLES.concat(roles.filter(role => !FIXED_ROLES.includes(role)));
  return { roles, grants };
}

// Пользователи — системные заказчики с листа «Заказчики».
function readUsers() {
  return readCustomers().filter(item => item.system);
}

// Пароль уже у кого-то есть: у админа (свойства) или у заказчика, системного тоже (кроме номера skip).
function passwordTaken(password, skip = '') {
  const properties = PropertiesService.getScriptProperties();
  if ([properties.getProperty('ADMIN_PASSWORD'), properties.getProperty('ACCESS_PASSWORD')].includes(password)) return true;
  return Boolean(customerByPassword(password, readCustomers().filter(item => item.id !== skip)));
}

// Разрешения входа: роль из пароля и флажки этой роли на листе «Доступы».
// access.role — по-старому, для отбора компаний: 'admin' — все компании, 'client' — только свои.
function withPermissions(access) {
  if (access.error) return access;
  if (access.rescue) {
    access.permissions = new Set(PERMISSION_KEYS);
  } else {
    const grants = readAccess().grants;
    access.permissions = new Set(grants[access.roleName] || []);
  }
  access.role = access.permissions.has('allCompanies') ? 'admin' : 'client';
  return access;
}

const can = (access, key) => Boolean(access && access.permissions && access.permissions.has(key));

// Ответ на вход: роль и разрешения для сайта.
function accessFields(access) {
  return { role: access.role, roleName: access.roleName, permissions: PERMISSION_KEYS.filter(key => can(access, key)) };
}

// access: { permissions, roles: [{ name, fixed, users }], grants: { роль: [коды] }, users: [{ id, name, role, hasPassword }] }.
function accessReply() {
  const { roles, grants } = readAccess();
  const users = readUsers();
  return {
    ok: true,
    permissions: PERMISSIONS,
    roles: roles.map(name => ({
      name,
      fixed: FIXED_ROLES.includes(name),
      locked: name === CUSTOMER_ROLE,
      users: name === CUSTOMER_ROLE ? readClients().length : users.filter(user => roleKey(user.role) === roleKey(name)).length
    })),
    grants: Object.fromEntries(roles.map(name => [name, PERMISSION_KEYS.filter(key => grants[name].has(key))])),
    users: users.map(user => ({ id: user.id, name: user.name, role: user.role, hasPassword: Boolean(user.hash) }))
  };
}

// saveAccess: { roles: [{ name, permissions: [коды] }] } — все роли по порядку. Лист «Доступы» переписывается целиком.
// «Админ» и «Заказчик» убрать нельзя; роль, у которой есть пользователи, — тоже.
function saveAccessReply(request) {
  const list = Array.isArray(request.roles) ? request.roles : [];
  const roles = list.map(item => ({
    name: field(item && item.name, 40),
    permissions: new Set((Array.isArray(item && item.permissions) ? item.permissions : []).filter(key => PERMISSION_KEYS.includes(key)))
  }));
  if (roles.some(role => !role.name)) return articleError('ACCESS_INVALID', 'У роли должно быть название');
  const keys = roles.map(role => roleKey(role.name));
  if (new Set(keys).size !== keys.length) return articleError('ACCESS_INVALID', 'Названия ролей не должны повторяться');
  const missing = FIXED_ROLES.find(name => !keys.includes(roleKey(name)));
  if (missing) return articleError('ACCESS_INVALID', `Роль «${missing}» убрать нельзя`);
  roles.forEach(role => {
    const fixed = FIXED_ROLES.find(name => roleKey(name) === roleKey(role.name));
    if (fixed) role.name = fixed;
  });
  roles.find(role => role.name === ADMIN_ROLE).permissions.add('access');
  // Права «Заказчика» не меняются: на лист пишутся постоянные, присланные не учитываются.
  roles.find(role => role.name === CUSTOMER_ROLE).permissions = new Set(DEFAULT_GRANTS[CUSTOMER_ROLE]);
  if (roles.length > 20) return articleError('ACCESS_INVALID', 'Ролей не больше 20');
  return withScriptLock('ACCESS_SAVE_FAILED', () => {
    const users = readUsers();
    const orphan = users.find(user => !keys.includes(roleKey(user.role)));
    if (orphan) return articleError('ACCESS_INVALID', `Роль «${orphan.role || 'без роли'}» есть у пользователя ${orphan.name}. Сначала смените ему роль`);
    const spreadsheet = SpreadsheetApp.getActiveSpreadsheet();
    const sheet = spreadsheet.getSheetByName(ACCESS_SHEET) || spreadsheet.insertSheet(ACCESS_SHEET);
    sheet.clear();
    sheet.getDataRange().clearDataValidations();
    const header = ['Разрешение', 'Код'].concat(roles.map(role => role.name));
    const rows = PERMISSIONS.map(item => [item.title, item.key].concat(roles.map(role => role.permissions.has(item.key))));
    sheet.getRange(1, 1, 1, header.length).setValues([header]).setFontWeight('bold');
    sheet.getRange(2, 1, rows.length, header.length).setValues(rows);
    sheet.getRange(2, 3, rows.length, roles.length).insertCheckboxes();
    sheet.setFrozenRows(1);
    return Object.assign(accessReply(), { ok: true });
  });
}

// saveUser: { id (номер; пусто — новый), name, role, newPassword }. Пользователь — системный заказчик на листе
// «Заказчики»: отрицательный номер (−1, −2…), «Системный» = да, своя роль. Пароль нового — обязателен; пустой при правке — не меняется.
function saveUserReply(request) {
  const id = field(request.id, 20);
  const name = field(request.name, 100);
  const role = field(request.role, 40);
  const password = typeof request.newPassword === 'string' ? request.newPassword : '';
  if (!name) return articleError('USER_INVALID', 'Укажите имя');
  const { roles } = readAccess();
  const roleName = roles.find(item => roleKey(item) === roleKey(role));
  if (!roleName) return articleError('USER_INVALID', 'Выберите роль');
  if (roleName === CUSTOMER_ROLE) return articleError('USER_INVALID', 'Заказчиков заводят в разделе «Заказчики»: у них свои компании');
  if (!id && !password) return articleError('USER_INVALID', 'Задайте пароль');
  if (password) {
    if (password.length < PASSWORD_MIN) return articleError('PASSWORD_INVALID', `Пароль — не короче ${PASSWORD_MIN} знаков`);
    if (password.length > 100) return articleError('PASSWORD_INVALID', 'Пароль — не длиннее 100 знаков');
    if (password !== password.trim()) return articleError('PASSWORD_INVALID', 'Уберите пробелы в начале и в конце пароля');
    if (passwordTaken(password, id)) return articleError('PASSWORD_INVALID', 'Этот пароль уже занят. Придумайте другой');
  }
  return withScriptLock('USER_SAVE_FAILED', () => {
    const customers = readCustomers();
    const own = id ? customers.find(item => item.id === id && item.system) : null;
    if (id && !own) return articleError('USER_CHANGED', 'Пользователя уже нет на листе. Обновите страницу');
    // Имена не повторяются среди всех строк листа: и заказчиков, и пользователей.
    if (customers.some(item => item !== own && layoutKey(item.name) === layoutKey(name))) return articleError('USER_INVALID', `«${name}» уже есть на листе «${CUSTOMERS_SHEET}»`);
    const sheet = customersSheet();
    const saved = own ? own.id : nextSystemId(customers);
    const row = own ? own.row : Math.max(sheet.getLastRow(), 1) + 1;
    sheet.getRange(row, headerColumn(sheet, 'Заказчик')).setNumberFormat('@').setValue(saved);
    sheet.getRange(row, headerColumn(sheet, 'Название')).setValue(name);
    sheet.getRange(row, headerColumn(sheet, 'Роль')).setNumberFormat('@').setValue(roleName);
    sheet.getRange(row, headerColumn(sheet, 'Системный')).setNumberFormat('@').setValue('да');
    if (password) {
      const salt = Utilities.getUuid();
      sheet.getRange(row, headerColumn(sheet, 'Соль')).setNumberFormat('@').setValue(salt);
      sheet.getRange(row, headerColumn(sheet, 'Хеш пароля')).setNumberFormat('@').setValue(passwordHash(salt, password));
    }
    return Object.assign(accessReply(), { ok: true, id: saved });
  });
}

// deleteUser: { id } — строка системного заказчика с листа «Заказчики». Обычного заказчика так не удалить.
function deleteUserReply(request) {
  const id = field(request.id, 20);
  return withScriptLock('USER_SAVE_FAILED', () => {
    const own = readUsers().find(user => user.id === id);
    if (!own) return articleError('USER_CHANGED', 'Пользователя уже нет на листе. Обновите страницу');
    customersSheet().deleteRow(own.row);
    return Object.assign(accessReply(), { ok: true });
  });
}

// ───── Меню таблицы ─────

function onOpen() {
  try {
    SpreadsheetApp.getUi()
      .createMenu('FB Print')
      .addItem('Собрать макеты для выделенной заявки', 'rebuildLayoutsForSelectedRow')
      .addItem('Собрать очередь макетов сейчас', 'buildLayoutsNow')
      .addToUi();
  } catch (error) {
    console.error(`Меню FB Print не добавлено: ${error.message}`);
  }
}

// Пункт меню: выделите строку заявки на листе «Заявки» — её макеты соберутся заново прямо сейчас.
function rebuildLayoutsForSelectedRow() {
  const ui = SpreadsheetApp.getUi();
  const sheet = SpreadsheetApp.getActiveSheet();
  if (!sheet || sheet.getName() !== ORDERS_SHEET) {
    ui.alert(`Выделите строку заявки на листе «${ORDERS_SHEET}».`);
    return;
  }
  const row = sheet.getActiveRange().getRow();
  const number = row >= 2 ? text(sheet.getRange(row, 1).getValue()) : '';
  if (!/^FB-\d+/.test(number)) {
    ui.alert('В выделенной строке нет номера заявки.');
    return;
  }
  if (!layoutsConfig().token) {
    ui.alert(LAYOUTS_NOT_CONFIGURED.message);
    return;
  }
  rebuildLayouts(number);
  ui.alert(layoutQueueSummary(runLayoutQueue({ deadline: Date.now() + LAYOUT_RUN_MS })));
}

// Пункт меню: собрать всё, что ждёт в очереди, не дожидаясь триггера.
function buildLayoutsNow() {
  SpreadsheetApp.getUi().alert(layoutQueueSummary(runLayoutQueue({ deadline: Date.now() + LAYOUT_RUN_MS })));
}

// Запустите один раз в редакторе после того, как добавили YANDEX_DISK_TOKEN:
// проверяет токен и папки, показывает примеры файлов, ставит ежечасный запуск очереди и заголовки F–H на «Заявках».
function setupLayouts() {
  const properties = PropertiesService.getScriptProperties();
  const admin = properties.getProperty('ADMIN_PASSWORD');
  if (!admin) console.warn('ADMIN_PASSWORD не задан — на сайте нет администратора: удалять заявки и собирать макеты заново некому.');
  else if (admin === properties.getProperty('ACCESS_PASSWORD')) console.warn('ADMIN_PASSWORD совпадает с ACCESS_PASSWORD — с таким паролем входят как клиент. Задайте другой пароль.');

  setupLayoutHeaders(ordersSheet());
  const config = layoutsConfig();
  if (!config.token) {
    console.log('Не задан YANDEX_DISK_TOKEN — сборка макетов выключена.');
    return;
  }
  if (config.error) {
    console.error(config.error);
    return;
  }

  const oneOff = properties.getProperty('LAYOUT_TRIGGER_ID');
  const hourly = ScriptApp.getProjectTriggers()
    .some(trigger => trigger.getHandlerFunction() === LAYOUT_HANDLER && trigger.getUniqueId() !== oneOff);
  if (!hourly) {
    ScriptApp.newTrigger(LAYOUT_HANDLER).timeBased().everyHours(1).create();
    console.log('Поставлен ежечасный запуск очереди макетов.');
  }

  const disk = diskRequest('get', '');
  if (disk.code !== 200) {
    console.error(`Яндекс Диск не принял токен: ответ ${disk.code}. Получите новый токен и замените YANDEX_DISK_TOKEN.`);
    return;
  }
  console.log('Токен Яндекс Диска принят.');
  const files = listLayoutFiles(config.root, config.ordersRoot);
  console.log(`Папка макетов ${config.root}: файлов ${files.length}. Примеры: ${files.slice(0, 20).map(file => file.name).join(', ')}`);
  ensureDiskFolder(config.ordersRoot);
  console.log(`Папки заявок создаются в ${config.ordersRoot}.`);
}
