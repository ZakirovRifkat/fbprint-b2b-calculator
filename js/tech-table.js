// Техническая таблица для производства: позиции нескольких заявок, собранные по размерам этикеток.
// Вид — как листы таблицы «Глобал Фуд_Заказы»: те же столбцы, формулы, цвета и рамки.
// Откуда что берётся (действие techData):
//   артикул — категория, машина (обязательна) и печать;
//   категория — размер, шт. в роле, ручьи, материал, намотка;
//   «Формы» — раскладка размера на машине: рапорт, ряды, на форме, ширина материала;
//   «Машины» — краски машины и её пределы.
// Форма строки — по размеру категории и машине артикула. Размер формы записан меньшей стороной первой, как
// в категории; форма с обратным порядком сторон на той же машине — разворот, его включает галочка на странице.
// В таблицу Google ничего не пишется — сайт отдаёт файл .xlsx.
import { loadExcelJs } from './excel.js';

const THERMO = 'Термо Топ';
// Числа формы, без которых её взять нельзя: рапорт, ряды, на форме, ширина материала.
const FORM_NUMBERS = ['rapport', 'lanes', 'perForm', 'width'];

const filled = value => value !== null && value !== undefined && String(value).trim() !== '' && Number.isFinite(Number(value));
const numberOrNull = value => (filled(value) ? Number(value) : null);
const label = value => String(value ?? '').trim();

// Ключ размера: по нему размер категории сходится с размером формы. Порядок сторон важен, написание — нет:
// «80 х 120», «80*120», «80x120» → «80х120»; «D80», «d-80», «D=80» → «D=80».
export function sizeKey(size) {
  const compact = String(size ?? '').toLowerCase().replace(/\s+/g, '').replace(/[x×*]/g, 'х').replace(/\.0+$/, '');
  const round = compact.match(/^d[=-]?(\d+(?:,\d+)?)$/);
  return round ? `D=${round[1]}` : compact;
}

// Ключ той же этикетки, повёрнутой на 90°: «70х80» → «80х70». У круглой и у неразборчивого размера — null.
export function rotatedKey(key) {
  const sides = String(key ?? '').match(/^(\d+(?:,\d+)?)х(\d+(?:,\d+)?)$/);
  if (!sides || sides[1] === sides[2]) return null;
  return `${sides[2]}х${sides[1]}`;
}

// Лист «Формы» → формы в порядке строк: { size, key, machine, params }. Форма без размера, машины или чисел
// не берётся.
export function techForms(tech = {}) {
  return (tech.forms ?? []).flatMap(form => {
    const size = label(form.size);
    const key = sizeKey(size);
    const machine = label(form.machine);
    if (!key || !machine || !FORM_NUMBERS.every(field => filled(form[field]))) return [];
    return [{ size, key, machine, params: FORM_NUMBERS.map(field => Number(form[field])) }];
  });
}

// Лист «Машины» → по имени, в порядке строк: краски, пределы ширины материала, валы, круглые.
export function techMachines(tech = {}) {
  return new Map((tech.machines ?? []).filter(machine => label(machine.name)).map(machine => [label(machine.name), {
    name: label(machine.name),
    paints: (machine.paints ?? []).map(label).filter(Boolean),
    widthMin: numberOrNull(machine.widthMin),
    widthMax: numberOrNull(machine.widthMax),
    rapports: (machine.rapports ?? []).map(numberOrNull).filter(value => value !== null),
    round: typeof machine.round === 'boolean' ? machine.round : null
  }]));
}

// Категории → по номеру: размер, цветность, шт. в роле, ручьи, материал, намотка.
export function techCategories(tech = {}) {
  return new Map((tech.categories ?? []).filter(category => label(category.id)).map(category => [label(category.id), {
    id: label(category.id),
    size: label(category.size),
    color: label(category.color),
    roll: numberOrNull(category.roll),
    lanes: numberOrNull(category.lanes),
    material: label(category.material),
    winding: numberOrNull(category.winding)
  }]));
}

const articleKey = (company, sku) => `${String(company ?? '').trim()}\u0000${String(sku ?? '').trim()}`;

// Артикулы каталога → Map «компания + артикул» → { category, machine, print }. Повтор артикула — берётся первый.
export function techArticles(articles = []) {
  const map = new Map();
  articles.forEach(({ company, sku, category, machine, print, layout }) => {
    const key = articleKey(company, sku);
    if (!map.has(key)) map.set(key, { category: label(category), machine: label(machine), print: label(print), layout: label(layout) });
  });
  return map;
}

// Что не так со строкой, из-за чего у неё нет параметров печати. '' — форма найдена.
// noArticle — артикула нет в каталоге; noCategory — у артикула нет категории (или её нет на листе);
// noMachine — у артикула не указана машина; noForm — у машины нет формы под размер.
function rowIssue(row) {
  if (!row.inCatalog) return 'noArticle';
  if (!row.category) return 'noCategory';
  if (!row.machine) return 'noMachine';
  if (!row.normal && !row.rotated) return 'noForm';
  return '';
}

// Позиции выбранных заявок → строки техтаблицы, разложенные по блокам. Один артикул компании — одна строка,
// тиражи складываются. Блок — размер этикетки; блоки идут в порядке первых форм размера на листе «Формы»,
// размеры без форм — в конце. У строки: машина и печать — из артикула; размер, шт. в роле, ручьи, материал
// и намотка — из категории; normal — форма размера на машине артикула, rotated — её разворот, form — выбранная.
export function groupTechLines(lines, { forms = [], categories = new Map(), articles = new Map() } = {}) {
  const rows = new Map();
  lines.forEach(line => {
    const quantity = Number(line.quantity) || 0;
    const key = articleKey(line.company, line.sku);
    const row = rows.get(key);
    // Заявки строки — номера заявок позиций (line.order), без повторов, в порядке позиций.
    const order = label(line.order);
    if (row) {
      row.quantity += quantity;
      if (order && !row.orders.includes(order)) row.orders.push(order);
      return;
    }
    const own = articles.get(key);
    const category = own ? categories.get(own.category) ?? null : null;
    const size = category?.size || label(line.size);
    const sizeId = sizeKey(size);
    const machine = own?.machine ?? '';
    const flip = rotatedKey(sizeId);
    const normal = machine ? forms.find(form => form.key === sizeId && form.machine === machine) ?? null : null;
    const rotated = machine && flip ? forms.find(form => form.key === flip && form.machine === machine) ?? null : null;
    const item = {
      company: label(line.company), sku: label(line.sku), name: String(line.name ?? ''), quantity, orders: order ? [order] : [],
      inCatalog: Boolean(own), category: category?.id ?? '', size, sizeKey: sizeId,
      machine, articleMachine: machine, print: own?.print ?? '', layout: own?.layout ?? '', color: category?.color ?? '',
      roll: category?.roll ?? null, lanes: category?.lanes ?? null,
      material: category?.material ?? '', winding: category?.winding ?? null,
      normal, rotated, form: normal, turned: false
    };
    item.issue = rowIssue(item);
    rows.set(key, item);
  });
  const order = [];
  forms.forEach(form => { if (!order.includes(form.key)) order.push(form.key); });
  const groups = new Map();
  rows.forEach(row => {
    const key = row.sizeKey || '—';
    if (!groups.has(key)) {
      const blockForms = forms.filter(form => form.key === key);
      groups.set(key, {
        block: { key, label: blockForms[0]?.size ?? (row.size || '—'), size: row.size || '—', forms: blockForms, unknown: !blockForms.length },
        rows: []
      });
    }
    groups.get(key).rows.push(row);
  });
  const rank = key => (order.includes(key) ? order.indexOf(key) : order.length);
  return [...groups.values()].sort((a, b) => rank(a.block.key) - rank(b.block.key));
}

// Включает или выключает разворот у строки. Разворота нет — ничего не меняется. Возвращает выбранную форму.
export function setTechRotation(row, on) {
  if (on && row.rotated) {
    row.form = row.rotated;
    row.turned = true;
  } else {
    row.form = row.normal;
    row.turned = false;
  }
  return row.form;
}

// Меняет машину строки на странице: форма — этого размера на новой машине, разворот снимается.
// Артикул в каталоге не меняется: машина из артикула остаётся в articleMachine. Возвращает выбранную форму.
export function setTechMachine(row, machine, forms = []) {
  const name = label(machine);
  const flip = rotatedKey(row.sizeKey);
  row.machine = name;
  row.normal = name ? forms.find(form => form.key === row.sizeKey && form.machine === name) ?? null : null;
  row.rotated = name && flip ? forms.find(form => form.key === flip && form.machine === name) ?? null : null;
  row.form = row.normal;
  row.turned = false;
  row.issue = rowIssue(row);
  return row.form;
}

// Пункты списка «Машина» строки, по порядку листа «Машины»: только машины, у которых есть форма этого размера
// (или её разворот) и которые печатают «Печать» артикула. Краски машины не заданы или «Печать» пуста —
// краска не проверяется. Текущая машина строки и машина артикула остаются в списке, даже если не подходят,
// чтобы их не потерять молча: hasForm и printsColor говорят, чего не хватает.
export function techMachineOptions(row, model) {
  const names = [...(model.machines?.keys() ?? [])];
  (model.forms ?? []).forEach(form => { if (!names.includes(form.machine)) names.push(form.machine); });
  [row.articleMachine, row.machine].forEach(name => { if (name && !names.includes(name)) names.push(name); });
  const flip = rotatedKey(row.sizeKey);
  return names
    .map(name => {
      const paints = model.machines?.get(name)?.paints ?? [];
      return {
        value: name,
        hasForm: (model.forms ?? []).some(form => form.machine === name && (form.key === row.sizeKey || (flip && form.key === flip))),
        printsColor: !row.print || !paints.length || paints.includes(row.print)
      };
    })
    .filter(item => (item.hasForm && item.printsColor) || item.value === row.machine || item.value === row.articleMachine);
}

// Стороны этикетки по размеру: [a, b] у прямоугольной, [d, d] и round у круглой.
export function labelSides(size) {
  const key = sizeKey(size);
  const round = key.match(/^D=(\d+(?:,\d+)?)$/);
  if (round) {
    const diameter = Number(round[1].replace(',', '.'));
    return { round: true, sides: [diameter, diameter] };
  }
  const sides = key.match(/^(\d+(?:,\d+)?)х(\d+(?:,\d+)?)$/);
  return sides ? { round: false, sides: [Number(sides[1].replace(',', '.')), Number(sides[2].replace(',', '.'))] } : null;
}

// Может ли машина в принципе печатать размер — по её пределам, без формы: этикетка при каком-нибудь повороте
// влезает поперёк в наибольшую ширину материала и вдоль — в самый большой вал; круглую машина печатает.
// Предел не задан — по нему не проверяется.
export function machineFits(machine, size) {
  const shape = labelSides(size);
  if (!shape) return true;
  if (shape.round && machine.round === false) return false;
  const longest = machine.rapports.length ? Math.max(...machine.rapports) : Infinity;
  const [a, b] = shape.sides;
  return [[a, b], [b, a]].some(([across, along]) => along <= longest + 1e-9 && (machine.widthMax === null || across <= machine.widthMax + 1e-9));
}

const mm = (value, digits = 2) => String(Math.round(value * 10 ** digits) / 10 ** digits).replace('.', ',');

// Проверка формы: влезает ли этикетка в вал и в ширину материала при каком-нибудь повороте, есть ли такой вал
// у машины, укладывается ли ширина в её пределы. Возвращает тексты проблем.
export function formProblems(form, machine) {
  const problems = [];
  const [rapport, lanes, perForm, width] = form.params;
  const around = perForm / lanes;
  const pitch = rapport / around;
  const where = `Форма ${form.size}, ${form.machine}`;
  const shape = labelSides(form.size);
  if (shape) {
    const [a, b] = shape.sides;
    const turns = shape.round ? [[a, b]] : [[a, b], [b, a]];
    const wide = turns.filter(([across]) => lanes * across <= width);
    const fits = wide.filter(([, along]) => along <= pitch + 1e-9);
    if (!wide.length) problems.push(`${where}: ${lanes} ряда по ${mm(Math.min(a, b))} мм не влезают в ширину ${mm(width)} мм`);
    else if (!fits.length) problems.push(`${where}: этикетка не влезает в шаг вала ${mm(pitch)} мм (рапорт ${mm(rapport, 3)} на ${mm(around)} шт.)`);
    if (shape.round && machine?.round === false) problems.push(`${where}: ${form.machine} не печатает круглые этикетки`);
  }
  if (machine) {
    if (machine.rapports.length && !machine.rapports.some(value => Math.abs(value - rapport) < 0.01)) problems.push(`${where}: вала с рапортом ${mm(rapport, 3)} мм у ${form.machine} нет`);
    if ((machine.widthMin !== null && width < machine.widthMin) || (machine.widthMax !== null && width > machine.widthMax)) {
      problems.push(`${where}: ширина ${mm(width)} мм вне пределов ${form.machine} ${mm(machine.widthMin ?? 0)}–${mm(machine.widthMax ?? width)} мм`);
    }
  } else problems.push(`${where}: машины ${form.machine} нет на листе «Машины»`);
  return [...new Set(problems)];
}

const unique = list => [...new Set(list)];

// Сводки по строкам модели — для предупреждений над таблицей. Пересчитываются после смены разворота.
export function techIssues(model) {
  const rows = model.groups.flatMap(group => group.rows);
  const pick = test => unique(rows.filter(test).map(row => row.sku));
  // Нет формы у машины артикула: «60 х 330 на Gallus: 19761».
  const noForm = new Map();
  rows.filter(row => row.issue === 'noForm').forEach(row => {
    const key = `${row.size} на ${row.machine}`;
    if (!noForm.has(key)) noForm.set(key, []);
    noForm.get(key).push(row.sku);
  });
  // Размер без форм вовсе: какие машины могли бы его печатать по своим пределам.
  const sizeCandidates = model.groups.filter(group => group.block.unknown).map(group => ({
    size: group.block.size,
    machines: [...model.machines.values()].filter(machine => machineFits(machine, group.block.size)).map(machine => machine.name)
  }));
  const used = unique(rows.map(row => row.form).filter(Boolean));
  return {
    // Ошибки: без них по строке не собрать параметры печати, скачать файл нельзя.
    noArticle: pick(row => row.issue === 'noArticle'),
    noCategory: pick(row => row.issue === 'noCategory'),
    noMachine: pick(row => row.issue === 'noMachine'),
    // Предупреждения: файл собирается.
    noForm: [...noForm.entries()].map(([where, skus]) => `${where}: ${unique(skus).join(', ')}`),
    sizeCandidates,
    unknownSizes: model.groups.filter(group => group.block.unknown).map(group => group.block.size),
    noPrint: pick(row => row.inCatalog && row.machine && !row.print),
    // Файла макета нет — «Новый/Повтор» не определить.
    noLayout: pick(row => row.inCatalog && !row.layout),
    paintMismatch: unique(rows
      .filter(row => row.machine && row.print && model.machines.get(row.machine)?.paints.length && !model.machines.get(row.machine).paints.includes(row.print))
      .map(row => `${row.sku} (${row.print} на ${row.machine})`)),
    unknownMachine: unique(rows.filter(row => row.machine && !model.machines.has(row.machine)).map(row => `${row.sku} (${row.machine})`)),
    formProblems: unique(used.flatMap(form => formProblems(form, model.machines.get(form.machine)))),
    lanesMismatch: unique(rows
      .filter(row => row.form && row.lanes !== null && row.form.params[1] !== row.lanes)
      .map(row => `${row.sku} (в категории ${row.lanes}, в форме ${row.form.params[1]})`)),
    mixedMaterials: model.groups
      .map(group => ({ label: group.block.label, materials: unique(group.rows.map(row => row.material || THERMO)) }))
      .filter(item => item.materials.length > 1)
      .map(item => `${item.label}: ${item.materials.join(', ')}`),
    noRoll: pick(row => row.category && row.form && !row.roll),
    noMaterial: pick(row => row.category && !row.material),
    noWinding: pick(row => row.category && row.winding === null)
  };
}

// Версия макета из имени файла: «ГФ_10165_3_80x120.jpg» → 3 — третья часть имени, если это номер до двух цифр;
// номера нет («ГФ_10338_D80.jpg») — 1. Файла нет — null.
export function layoutVersion(fileName) {
  const name = String(fileName ?? '').trim();
  if (!name) return null;
  const stem = name.includes('.') ? name.slice(0, name.lastIndexOf('.')) : name;
  const part = stem.split('_')[2] ?? '';
  return /^\d{1,2}$/.test(part) ? Number(part) : 1;
}

// Номер заявки без даты: «FB-0041 от 07.11.2026» → «FB-0041».
export const orderNumber = value => String(value ?? '').split(' от ')[0].trim();

// «Новый» или «Повтор» для файла макета. Повтор — макет уже печатался: у него есть отметка на листе «Макеты» из истории
// технолога или из техтаблицы по другим заявкам. Запись только по этим же заявкам (скачали ту же техтаблицу
// ещё раз) повтором не считается. Файла макета нет — '' (в файле «Повтор/Новый?», решит технолог).
// printed — [{ layout, orders }] из techData, orders — заявки этой техтаблицы.
export function printedStatus(layout, printed = [], orders = []) {
  const key = String(layout ?? '').trim().toLowerCase().replace(/ё/g, 'е');
  if (!key) return '';
  const current = new Set(orders.map(orderNumber));
  const earlier = printed.some(item => String(item.layout ?? '').trim().toLowerCase().replace(/ё/g, 'е') === key
    && (!item.orders?.length || item.orders.some(number => !current.has(orderNumber(number)))));
  return earlier ? REPEAT : NEW;
}

const REPEAT = 'Повтор';
const NEW = 'Новый';

// Модель техтаблицы для страницы и файла. orders — номера заявок этой техтаблицы: по ним «Новый/Повтор».
export function techModel(lines, tech = {}, { orders = [] } = {}) {
  const forms = techForms(tech);
  const machines = techMachines(tech);
  const groups = groupTechLines(lines, { forms, categories: techCategories(tech), articles: techArticles(tech.articles) });
  groups.forEach(group => group.rows.forEach(row => {
    row.repeat = printedStatus(row.layout, tech.printed, orders);
    row.version = layoutVersion(row.layout);
  }));
  const model = { tech, forms, machines, groups, orders: orders.map(orderNumber), layoutsChecked: tech.layoutsChecked !== false };
  return Object.assign(model, techIssues(model));
}

// Версии макетов модели — для отметки «Напечатан» после скачивания: [{ company, sku, layout }]. Все, а не только
// «Новый»: технолог мог поправить «Новый/Повтор» вручную, а скрипт сам отмечает только ещё не отмеченные версии.
export function layoutsToMark(model) {
  const seen = new Set();
  return model.groups.flatMap(group => group.rows)
    .filter(row => row.layout)
    .filter(row => !seen.has(row.layout) && seen.add(row.layout))
    .map(row => ({ company: row.company, sku: row.sku, layout: row.layout }));
}

// Машины строк модели для фильтра: в порядке листа «Машины», остальные — по алфавиту; '' — машина не указана.
// rows — сколько строк на машине.
export function techMachineCounts(model) {
  const counts = new Map();
  model.groups.forEach(group => group.rows.forEach(row => counts.set(row.machine, (counts.get(row.machine) ?? 0) + 1)));
  const order = [...(model.machines?.keys() ?? [])];
  const rank = name => (name === '' ? Infinity : order.includes(name) ? order.indexOf(name) : order.length);
  return [...counts.entries()]
    .sort(([a], [b]) => rank(a) - rank(b) || a.localeCompare(b, 'ru'))
    .map(([machine, rows]) => ({ machine, rows }));
}

// Модель без строк скрытых машин (hidden — Set имён, '' — без машины). Блок, где не осталось строк,
// пропадает целиком. Строки — те же объекты: развороты сохраняются. Сводки пересчитываются по оставшимся строкам.
export function filterTechModel(model, hidden = new Set()) {
  if (!hidden.size) return model;
  const groups = model.groups
    .map(group => ({ ...group, rows: group.rows.filter(row => !hidden.has(row.machine)) }))
    .filter(group => group.rows.length);
  const filtered = { ...model, groups };
  return Object.assign(filtered, techIssues(filtered));
}

// Позиции заявок, чьи строки остались в модели: по ним файл называет компании в шапке.
export function techModelLines(lines, model) {
  const kept = new Set(model.groups.flatMap(group => group.rows.map(row => `${row.company}\u0000${row.sku}`)));
  return lines.filter(line => kept.has(articleKey(line.company, line.sku)));
}

// Ошибки, из-за которых файл не собирается: позиции без артикула в каталоге, без категории, без машины.
export function techBlockers(model) {
  return [...(model.noArticle ?? []), ...(model.noCategory ?? []), ...(model.noMachine ?? [])];
}

const ceil = value => Math.ceil(value - 1e-9);

// То же, что считают формулы строки шаблона: погонные метры, рулоны.
// P «шт. в роле»: «полный рулон / остаток» или только остаток; R — то же в погонных метрах.
// Нет формы — пусто. Нет шт. в роле — только погонные метры.
export function techRowValues(quantity, params, roll) {
  const empty = { meters: '', rollMeters: '', fullSet: '', whole: 0, part: 0, rest: 0, restMeters: 0, rollText: '', rollMetersText: '' };
  if (!params) return empty;
  const [rapport, rows, perForm] = params;
  const meters = quantity * (rapport / 1000) / perForm;
  if (!roll) return { ...empty, meters };
  const fullSet = roll * rows;
  const whole = Math.floor(quantity / fullSet);
  const part = quantity / fullSet - whole;
  const rest = ceil((quantity - fullSet * whole) / rows);
  const restMeters = ceil(rest * (rapport / 1000) / (perForm / rows));
  const rollMeters = ceil(roll * (rapport / 1000) / (perForm / rows));
  const pick = (full, remainder) => (quantity >= fullSet ? `${full} / ${remainder}` : part > 0 ? remainder : '');
  return { meters, rollMeters, fullSet, whole, part, rest, restMeters, rollText: pick(roll, rest), rollMetersText: pick(rollMeters, restMeters) };
}

// ───── Оформление, снятое с листов таблицы ─────

const BLACK = { argb: 'FF000000' };
const side = style => (style ? { style, color: BLACK } : undefined);
const box = (left, right, top, bottom) => {
  const border = {};
  if (left) border.left = side(left);
  if (right) border.right = side(right);
  if (top) border.top = side(top);
  if (bottom) border.bottom = side(bottom);
  return border;
};
const fill = argb => ({ type: 'pattern', pattern: 'solid', fgColor: { argb }, bgColor: { argb } });
const GREY = fill('FF999999');
const WHITE = fill('FFFFFFFF');
const BLUE_SOFT = fill('FFCFE2F3');
const BLUE = fill('FF5B9BD5');
const GREEN = fill('FF92D050');
const YELLOW = fill('FFFFFF00');
const arial = (size = 10, extra = {}) => ({ name: 'Arial', size, color: BLACK, ...extra });
const times = (size = 9, extra = {}) => ({ name: 'Times New Roman', size, color: BLACK, ...extra });
const center = (vertical = 'bottom') => ({ horizontal: 'center', vertical });
const MONEY = '#,##0.00';

const HEADER_STYLE = {
  A: { font: arial(10, { color: { argb: 'FFFFFFFF' } }), fill: GREY, alignment: center('middle') },
  B: { font: arial(10), fill: GREY, border: box('thick', 'thin', 'thick', 'thick'), alignment: center('middle') },
  C: { font: arial(10), fill: GREY, border: box('thin', 'thin', 'thick', 'thick'), alignment: center('middle') },
  E: { font: arial(9, { bold: true, color: { argb: 'FF1A1A1A' } }), fill: GREY, border: box('thin', 'thin', 'thick', 'thick'), alignment: center('middle') },
  F: { font: { name: 'Times', size: 9, bold: true, color: { argb: 'FF2C2D2E' } }, fill: GREY, border: box('thin', 'thin', 'thick', 'thick'), alignment: center('middle') },
  G: { font: times(9), fill: GREY, border: box('thin', 'thin', 'thick', 'thick'), alignment: center('middle') },
  P: { font: arial(9, { bold: true, color: { argb: 'FF2C2D2E' } }), fill: GREY, border: box(null, 'thin', 'thick', 'thick'), alignment: center('middle'), numFmt: MONEY },
  Q: { font: arial(9, { bold: true }), fill: GREY, border: box(null, 'thin', 'thick', 'thick'), alignment: center('middle') },
  S: { font: arial(9, { bold: true }), fill: GREY, border: box('thin', 'thick', 'thick', 'thick'), alignment: center('middle') },
  U: { font: arial(10), alignment: center('middle') }
};
['H', 'I', 'J', 'K', 'L', 'M', 'N', 'O'].forEach(column => { HEADER_STYLE[column] = HEADER_STYLE.G; });
HEADER_STYLE.D = HEADER_STYLE.F;
HEADER_STYLE.R = HEADER_STYLE.Q;
HEADER_STYLE.T = HEADER_STYLE.S;
['V', 'W', 'X'].forEach(column => { HEADER_STYLE[column] = HEADER_STYLE.U; });

const HIDDEN_LABEL = { font: arial(8, { color: { argb: 'FFFFFFFF' } }), fill: WHITE };
const BLOCK_STYLE = {
  A: HIDDEN_LABEL,
  B: { font: arial(10, { bold: true, color: { argb: 'FF1A1A1A' } }), fill: BLUE_SOFT, border: box('thick', null, 'thick', 'thick'), alignment: center() },
  E: { border: box(null, null, 'thick', 'thick') },
  J: { border: box(null, 'thick', 'thick', 'thick') },
  K: { font: times(9, { bold: true }), fill: BLUE_SOFT, border: box(null, 'thin', 'thick', 'thick'), alignment: center() },
  P: { font: arial(10), fill: BLUE_SOFT, border: box(null, 'thin', 'thick', 'thick'), numFmt: MONEY },
  Q: { font: arial(10), fill: BLUE_SOFT, border: box(null, null, 'thick', 'thick') },
  S: { font: arial(10), fill: BLUE_SOFT, border: box(null, 'thick', 'thick', 'thick') }
};
['F', 'G', 'H', 'I'].forEach(column => { BLOCK_STYLE[column] = BLOCK_STYLE.E; });
['L', 'M', 'N', 'O'].forEach(column => { BLOCK_STYLE[column] = BLOCK_STYLE.K; });
BLOCK_STYLE.C = BLOCK_STYLE.E;
BLOCK_STYLE.D = BLOCK_STYLE.E;
BLOCK_STYLE.R = BLOCK_STYLE.Q;
BLOCK_STYLE.T = BLOCK_STYLE.S;

const ITEM_STYLE = {
  A: HIDDEN_LABEL,
  B: { font: arial(8, { color: { argb: 'FF1A1A1A' } }), fill: WHITE, border: box('thick', 'thin', null, 'thin'), alignment: { vertical: 'middle', wrapText: true } },
  C: { font: arial(8, { color: { argb: 'FF1A1A1A' } }), fill: WHITE, border: box('thin', 'thin', null, 'thin') },
  E: { font: arial(8, { color: { argb: 'FF1A1A1A' } }), fill: WHITE, border: box(null, 'thin', null, 'thin') },
  F: { font: arial(8, { color: { argb: 'FF1A1A1A' } }), fill: WHITE, border: box(null, 'thin', 'thin', 'thin'), alignment: center() },
  G: { font: arial(8, { bold: true, color: { argb: 'FF1A1A1A' } }), fill: WHITE, border: box(null, 'thin', 'thin') },
  // H и I (машина и печать) — с рамкой со всех сторон: у технолога её рисуют цветные списки, в Excel их нет.
  G: { font: times(9, { bold: true }), fill: WHITE, border: box('thin', 'thin', 'thin', 'thin'), alignment: center() },
  I: { font: times(9, { bold: true }), fill: WHITE, border: box('thin', 'thin', 'thin', 'thin'), alignment: center() },
  J: { font: times(9, { bold: true }), fill: BLUE, border: box('thin', 'thin', 'thin', 'thin'), alignment: center() },
  K: { font: times(9, { bold: true }), border: box('thin', 'thin', 'thin', 'thin'), alignment: center() },
  L: { font: times(9, { bold: true }), fill: GREEN, border: box('thin', 'thin', 'thin', 'thin'), alignment: center() },
  P: { font: arial(10), border: box('thin', 'thin', null, 'thin'), numFmt: MONEY },
  Q: { font: arial(10), border: box('thin', null, null, 'thin'), alignment: center() },
  R: { font: arial(10), border: box('thin', null, null, 'thin') },
  S: { font: arial(10), border: box('thin', 'thick', null, 'thin'), alignment: center(), numFmt: '0' },
  T: { font: arial(10), border: box(null, 'thick', null, 'thin'), numFmt: '0' },
  U: { font: arial(10) },
  X: { font: arial(10), numFmt: MONEY }
};
['M', 'N', 'O'].forEach(column => { ITEM_STYLE[column] = ITEM_STYLE.L; });
// D «Версия» — крупно и по центру: по ней печатник берёт форму.
ITEM_STYLE.D = { font: arial(10, { bold: true }), fill: WHITE, border: box('thin', 'thin', 'thin', 'thin'), alignment: center('middle') };
['V', 'W'].forEach(column => { ITEM_STYLE[column] = ITEM_STYLE.U; });

const TOTAL_STYLE = {
  A: HIDDEN_LABEL,
  B: { font: arial(10), fill: WHITE, border: box('thick', null, 'thick', 'thick'), alignment: { horizontal: 'right', vertical: 'bottom' } },
  E: { border: box(null, 'thick', 'thick', 'thick') },
  F: { font: arial(9, { bold: true }), fill: YELLOW, border: box('thick', 'thick', 'thick', 'thick'), alignment: center() },
  G: { font: arial(10), border: box('thick', null, 'thick', 'thick'), alignment: { horizontal: 'right', vertical: 'bottom' } },
  H: { border: box(null, null, 'thick', 'thick') },
  P: { font: arial(10), border: box('thin', null, 'thick', 'thick'), alignment: { horizontal: 'left', vertical: 'bottom' }, numFmt: MONEY },
  T: { border: box(null, 'thick', 'thick', 'thick') },
  W: { font: arial(10) },
  X: { font: arial(10), numFmt: MONEY }
};
['I', 'J', 'K', 'L', 'M', 'N', 'O', 'Q', 'R', 'S'].forEach(column => { TOTAL_STYLE[column] = TOTAL_STYLE.H; });
TOTAL_STYLE.C = TOTAL_STYLE.H;
TOTAL_STYLE.D = TOTAL_STYLE.H;

const GAP_STYLE = {
  A: HIDDEN_LABEL,
  C: HIDDEN_LABEL,
  E: { font: arial(10), fill: WHITE, alignment: { horizontal: 'right', vertical: 'bottom' } },
  F: { font: arial(9, { bold: true }), fill: WHITE, alignment: center() }
};

const FINAL_STYLE = {
  A: { font: arial(10, { color: { argb: 'FFFFFFFF' } }), fill: WHITE },
  E: { font: arial(10), alignment: { horizontal: 'right', vertical: 'bottom' } },
  F: { font: arial(10, { bold: true }) }
};
FINAL_STYLE.C = FINAL_STYLE.A;

// «Заявки» (B) — номера заявок, из которых строка (решение от 18.12.2026). В строку столбца помещаются две
// заявки «FB-0041, FB-0043»; больше — строка выше, заявки переносятся.
const ORDERS_WIDTH = 17;
const ORDERS_PER_LINE = 2;
const ORDER_LINE_HEIGHT = 11.5;

const HEADER_TEXT = {
  B: 'Заявки', C: 'Арт.', D: 'Версия', F: 'Кол-во', G: 'Новый/\nПовтор', H: 'Печатная\nмашина', I: 'Цветность', J: 'Размер',
  K: 'Вариант\n намотки', L: 'Рапорт', M: 'Кол-во\n рядов', N: 'Кол-во \n на форме', O: 'Ширина\n материала',
  P: 'Кол-во\nп/м', Q: 'шт.\nв роле', R: 'шт.\nв роле', S: 'п/м в \nроле', T: 'п/м в \nроле',
  U: 'Gallus', V: 'Nilpeter', W: 'Метры\nGallus', X: 'Метры\nNilpeter'
};

// Ширина столбцов как на листах таблицы. Скрыты те же, что там (со сдвигом: перед шаблоном — «Заявки» в B,
// после «Арт.» — «Версия»): A, R, T, U–X и служебные Y–AC.
const COLUMN_WIDTHS = { A: 6.88, B: ORDERS_WIDTH, C: 5.88, D: 7.5, E: 66.88, F: 10.75, G: 18.63, H: 9.5, I: 9.75, J: 8.38, K: 6.88, L: 7.75, M: 7.25, N: 7.5, O: 8.13, P: 9.13, Q: 8.63, R: 8.63, S: 10.13, T: 10.13, U: 7.5, V: 8, W: 7.5, X: 8.13, Y: 12.63, Z: 12.63, AA: 12.63, AB: 12.63, AC: 12.63 };
const HIDDEN_COLUMNS = ['A', 'R', 'T', 'U', 'V', 'W', 'X', 'Y', 'Z', 'AA', 'AB', 'AC'];
const COLUMNS = Object.keys(COLUMN_WIDTHS);
const BORDERED = ['B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J', 'K', 'L', 'M', 'N', 'O', 'P', 'Q', 'R', 'S', 'T'];

const NEW_OR_REPEAT = 'Повтор/Новый?';
const COLOR_DEFAULT = 'Указать!';
// Списки H и I, если листы «Машины» и «Формы» пусты.
const MACHINE_LIST = ['Gallus', 'Nilpeter', 'CDS'];
const COLOR_LIST = ['2706', '351', '698', 'Черн.', 'CMYK', 'Pantones', '7694', 'CMYK+P'];
// Цвета машин (H) и красок (I) — как у выпадающих списков на листах технолога: [заливка, текст].
// Значение без цвета остаётся белым.
export const MACHINE_COLORS = {
  Gallus: ['FFBFE1F6', 'FF000000'],
  Nilpeter: ['FFFFC8AA', 'FF000000'],
  CDS: ['FFE8EAED', 'FF000000']
};
export const PAINT_COLORS = {
  2706: ['FFE6CFF2', 'FF000000'],
  351: ['FFD4EDBC', 'FF000000'],
  698: ['FFFFCFC9', 'FF000000'],
  'Черн.': ['FF3D3D3D', 'FFFFFFFF'],
  CMYK: ['FFE6E6E6', 'FF000000'],
  Pantones: ['FF5A3286', 'FFFFFFFF'],
  7694: ['FF11734B', 'FFFFFFFF'],
  'CMYK+P': ['FFCFF1F2', 'FF000000'],
  'Указать!': ['FFB10202', 'FFFFFFFF']
};
// Как на листах таблицы: артикулы «Студии Вкуса» — розовые.
const PINK_COMPANIES = ['Студия Вкуса'];
const PINK = fill('FFFF00FF');

// Рамка объединённых ячеек. ExcelJS даёт всем ячейкам диапазона один стиль, поэтому рамка последней ячейки
// затирает рамку первой. Здесь — одна рамка на весь диапазон, а соседу справа — левая линия того же вида:
// так край виден в любой программе.
function frameMerge(sheet, range, border) {
  const [from, to] = range.split(':');
  sheet.getCell(from).border = border;
  if (!border.right) return;
  const last = sheet.getCell(to);
  const neighbour = sheet.getRow(last.row).getCell(last.col + 1);
  neighbour.border = { ...(neighbour.border || {}), left: border.right };
}

function styleRow(sheet, rowNumber, styles, columns = COLUMNS) {
  const row = sheet.getRow(rowNumber);
  columns.forEach(column => {
    const style = styles[column];
    if (!style) return;
    const cell = row.getCell(column);
    if (style.font) cell.font = style.font;
    if (style.fill) cell.fill = style.fill;
    if (style.border) cell.border = style.border;
    if (style.alignment) cell.alignment = style.alignment;
    if (style.numFmt) cell.numFmt = style.numFmt;
  });
}

const round2 = value => Math.round(value * 100) / 100;
const formula = (text, result) => ({ formula: text, result });

// Параметр формы в строке. Если у машин размера он разный — формула от столбца H: смена машины в файле
// меняет и параметры. В формулу идут формы размера, по одной на машину. У разворота столбец H тот же,
// что у обычной формы, поэтому его параметры — числами.
function formValue(block, form, pick, row) {
  if (!form) return null;
  const value = pick(form);
  const main = block.forms;
  const byMachine = main.filter((item, index) => main.findIndex(other => other.machine === item.machine) === index);
  const values = byMachine.map(pick);
  if (!byMachine.includes(form) || byMachine.length < 2 || values.every(other => other === values[0])) return value;
  const last = byMachine.length - 1;
  const text = byMachine.slice(0, last)
    .reduceRight((rest, other) => `IF(H${row}="${other.machine}",${pick(other)},${rest})`, String(pick(byMachine[last])));
  return formula(text, value);
}

const PARAM_COLUMNS = [
  ['L', form => form.params[0]],
  ['M', form => form.params[1]],
  ['N', form => form.params[2]],
  ['O', form => form.params[3]]
];

function writeItem(sheet, rowNumber, block, item) {
  const r = rowNumber;
  const form = item.form;
  const name = item.machine;
  // Шт. в роле и намотка — свойства категории, от машины они не зависят.
  const roll = form ? item.roll ?? null : null;
  const values = techRowValues(item.quantity, form?.params ?? null, roll);
  const row = sheet.getRow(r);
  row.height = 15.75;
  const set = (column, value) => { if (value !== null && value !== undefined) row.getCell(column).value = value; };
  set('A', block.label);
  const orders = item.orders ?? [];
  set('B', orders.length ? orders.join(', ') : null);
  if (orders.length > ORDERS_PER_LINE) row.height = Math.max(15.75, ORDER_LINE_HEIGHT * Math.ceil(orders.length / ORDERS_PER_LINE) + 3);
  set('C', item.sku);
  set('D', item.version ?? null);
  set('E', item.name);
  set('F', item.quantity);
  set('G', item.repeat || NEW_OR_REPEAT);
  set('H', name || COLOR_DEFAULT);
  set('I', item.print || COLOR_DEFAULT);
  // Размер — как у формы строки: у разворота стороны в обратном порядке («80х70»), как в шаблоне технолога.
  set('J', form ? form.size : block.unknown ? block.size : block.label);
  set('K', item.winding ?? null);
  PARAM_COLUMNS.forEach(([column, pick]) => set(column, formValue(block, form, pick, r)));
  set('R', roll);
  set('P', formula(`IFERROR(F${r}*(L${r}/1000)/(N${r}),"")`, values.meters));
  set('Q', formula(`IF(F${r}="","",IF(F${r}>=Y${r},R${r}&" / "&AB${r},IF(AA${r}>0,AB${r},"")))`, values.rollText));
  set('S', formula(`IF(F${r}="","",IF(F${r}>=Y${r},T${r}&" / "&AC${r},IF(AA${r}>0,AC${r},"")))`, values.rollMetersText));
  set('T', formula(`IFERROR(ROUNDUP((R${r}*(L${r}/1000)/(N${r}/M${r})),0),"")`, values.rollMeters));
  set('U', formula(`IF(H${r}="Gallus",1,0)`, name === 'Gallus' ? 1 : 0));
  set('V', formula(`IF(H${r}="Nilpeter",1,0)`, name === 'Nilpeter' ? 1 : 0));
  const meters = Number(values.meters) || 0;
  set('W', formula(`IFERROR(P${r}*U${r},0)`, name === 'Gallus' ? meters : 0));
  set('X', formula(`IFERROR(P${r}*V${r},0)`, name === 'Nilpeter' ? meters : 0));
  // Служебные столбцы для Q и S — те же расчёты, что в столбцах AI–AN шаблона.
  set('Y', formula(`IFERROR(R${r}*M${r},0)`, values.fullSet || 0));
  set('Z', formula(`IFERROR(ROUNDDOWN(F${r}/Y${r},0),0)`, values.whole));
  set('AA', formula(`IFERROR(F${r}/Y${r}-Z${r},0)`, values.part));
  set('AB', formula(`IFERROR(ROUNDUP((F${r}-(Y${r}*Z${r}))/M${r},0),0)`, values.rest));
  set('AC', formula(`IFERROR(ROUNDUP((AB${r}*(L${r}/1000)/(N${r}/M${r})),0),0)`, values.restMeters));
  styleRow(sheet, r, ITEM_STYLE);
  if (PINK_COMPANIES.includes(item.company)) row.getCell('C').fill = PINK;
  return { meters, machine: name };
}

// Подпись блока: «60 Х 210», «40,5 Х 95,6», «D=80».
export function blockTitle(block) {
  const label = String(block.label ?? '');
  const sides = label.match(/^(\d+(?:,\d+)?)\s*[хxХX]\s*(\d+(?:,\d+)?)$/);
  return sides ? `${sides[1]} Х ${sides[2]}` : label;
}

// Один блок: заголовок «Этикетки …», позиции, итог блока и пустая строка. Возвращает номер строки итога.
function writeBlock(sheet, start, { block, rows }) {
  const header = sheet.getRow(start);
  header.height = 15.75;
  header.getCell('A').value = block.label;
  header.getCell('B').value = `Этикетки ${blockTitle(block)}`;
  // В заголовке — намотка первой позиции и параметры формы по умолчанию, как в шаблоне.
  const main = block.forms[0];
  const winding = rows[0].winding ?? null;
  if (main) {
    if (winding !== null) header.getCell('K').value = winding;
    ['L', 'M', 'N', 'O'].forEach((column, index) => { header.getCell(column).value = main.params[index]; });
  }
  sheet.mergeCells(`B${start}:J${start}`);
  styleRow(sheet, start, BLOCK_STYLE);
  frameMerge(sheet, `B${start}:J${start}`, box('thick', 'thick', 'thick', 'thick'));

  const first = start + 1;
  const written = rows.map((item, index) => writeItem(sheet, first + index, block, item));
  const last = first + rows.length - 1;
  const totalRow = last + 1;
  const total = sheet.getRow(totalRow);
  const quantity = rows.reduce((sum, item) => sum + item.quantity, 0);
  const sumOf = machineName => round2(written.filter(item => item.machine === machineName).reduce((sum, item) => sum + item.meters, 0));
  const lead = rows[0].form ?? main;
  const material = rows[0].material || THERMO;
  total.getCell('A').value = block.label;
  total.getCell('B').value = `Общий тираж этикеток ${block.label}:`;
  total.getCell('F').value = formula(`SUM(F${first}:F${last})`, quantity);
  total.getCell('G').value = formula(`"Итого ${material} "&O${first}&" мм:"`, `Итого ${material} ${lead?.params[3] ?? ''} мм:`);
  total.getCell('P').value = formula(`SUM(P${first}:P${last})`, round2(written.reduce((sum, item) => sum + item.meters, 0)));
  total.getCell('W').value = formula(`SUM(W${first}:W${last})`, sumOf('Gallus'));
  total.getCell('X').value = formula(`SUM(X${first}:X${last})`, sumOf('Nilpeter'));
  sheet.mergeCells(`B${totalRow}:E${totalRow}`);
  sheet.mergeCells(`G${totalRow}:O${totalRow}`);
  // До S, а не до T: T скрыт, и Excel не рисует правый край объединения по скрытой ячейке.
  sheet.mergeCells(`P${totalRow}:S${totalRow}`);
  styleRow(sheet, totalRow, TOTAL_STYLE);
  frameMerge(sheet, `B${totalRow}:E${totalRow}`, box('thick', 'thick', 'thick', 'thick'));
  frameMerge(sheet, `G${totalRow}:O${totalRow}`, box('thick', null, 'thick', 'thick'));
  frameMerge(sheet, `P${totalRow}:S${totalRow}`, box('thin', 'thick', 'thick', 'thick'));

  // В блоке несколько ширин материала (разные машины или разворот) — итог п/м по каждой ширине своей строкой:
  // «Итого Термо Топ 170 мм: …», под ним «Итого Термо Топ 255 мм: …». Сумма — SUMIF по ширине (M) позиций.
  const widths = materialWidths(rows, written);
  let end = totalRow;
  if (widths.length > 1) {
    widths.forEach((item, index) => {
      const r = totalRow + index;
      const target = sheet.getRow(r);
      const label = `Итого ${item.material} ${item.width} мм:`;
      const sum = formula(`SUMIF(O${first}:O${last},${item.width},P${first}:P${last})`, round2(item.meters));
      if (index === 0) {
        total.getCell('G').value = label;
        total.getCell('P').value = sum;
        return;
      }
      target.getCell('A').value = block.label;
      target.getCell('G').value = label;
      target.getCell('P').value = sum;
      ['B:E', 'G:O', 'P:S'].forEach(span => sheet.mergeCells(span.replace(/([A-Z]+)/g, `$1${r}`)));
      styleRow(sheet, r, TOTAL_STYLE);
      // Тираж блока — только в первой строке итога.
      target.getCell('F').fill = WHITE;
      frameMerge(sheet, `B${r}:E${r}`, box('thick', 'thick', 'thick', 'thick'));
      frameMerge(sheet, `G${r}:O${r}`, box('thick', null, 'thick', 'thick'));
      frameMerge(sheet, `P${r}:S${r}`, box('thin', 'thick', 'thick', 'thick'));
      end = r;
    });
  }

  sheet.getRow(end + 1).getCell('A').value = block.label;
  styleRow(sheet, end + 1, GAP_STYLE);
  return { totalRow, next: end + 2, quantity, firstItem: first, lastItem: last };
}

// Ширины материала строк блока в порядке строк: { width, material, meters }. Материал — строк этой ширины
// («Термо Топ / п/гл», если разные). Строки без формы не входят: у них нет ширины.
export function materialWidths(rows, written) {
  const widths = new Map();
  rows.forEach((row, index) => {
    const width = row.form?.params[3];
    if (width === undefined || width === null) return;
    if (!widths.has(width)) widths.set(width, { width, materials: [], meters: 0 });
    const item = widths.get(width);
    const material = row.material || THERMO;
    if (!item.materials.includes(material)) item.materials.push(material);
    item.meters += written[index]?.meters ?? 0;
  });
  return [...widths.values()].map(({ width, materials, meters }) => ({ width, material: materials.join(' / '), meters }));
}

// «27.11.2026» по дате на устройстве.
export function techDate(date = new Date()) {
  return [date.getDate(), date.getMonth() + 1, date.getFullYear()].map(part => String(part).padStart(2, '0')).join('.');
}

// Книга с одним листом. lines — позиции всех выбранных заявок (company, sku, name, quantity, size);
// tech — ответ techData: листы «Формы» и «Машины», категории и артикулы каталога.
// model — готовая модель со страницы техтаблицы (techModel) с разворотами, которые отметил админ.
export async function buildTechWorkbook(lines, { date = new Date(), tech = {}, model = techModel(lines, tech) } = {}) {
  const ExcelJS = await loadExcelJs();
  const book = new ExcelJS.Workbook();
  book.calcProperties.fullCalcOnLoad = true;
  const day = techDate(date);
  const sheet = book.addWorksheet(day.replace(/\.(\d{2})(\d{2})$/, '.$2'), {
    views: [{ state: 'frozen', ySplit: 1, topLeftCell: 'A2', activeCell: 'B2' }],
    properties: { defaultRowHeight: 15.75, defaultColWidth: 12.63 },
    pageSetup: {
      paperSize: 9, orientation: 'landscape', fitToPage: false, showGridLines: true, horizontalCentered: true,
      margins: { left: 0.25, right: 0.25, top: 0.75, bottom: 0.75, header: 0, footer: 0 }
    }
  });
  COLUMNS.forEach(column => {
    const col = sheet.getColumn(column);
    col.width = COLUMN_WIDTHS[column];
    if (HIDDEN_COLUMNS.includes(column)) col.hidden = true;
  });

  const companies = [...new Set(lines.map(line => String(line.company ?? '').trim()).filter(Boolean))];
  const header = sheet.getRow(1);
  Object.entries(HEADER_TEXT).forEach(([column, text]) => { header.getCell(column).value = text; });
  header.getCell('E').value = `${companies.map(name => name.toUpperCase()).join('_')} заказ от ${day}`;
  header.height = 30;
  styleRow(sheet, 1, HEADER_STYLE);
  BORDERED.concat(['U', 'V', 'W', 'X']).forEach(column => {
    const cell = header.getCell(column);
    cell.alignment = { ...cell.alignment, wrapText: true };
  });

  const { groups } = model;
  let row = 2;
  const totals = [];
  const itemRanges = [];
  let quantity = 0;
  groups.forEach(group => {
    const block = writeBlock(sheet, row, group);
    totals.push(block.totalRow);
    itemRanges.push([block.firstItem, block.lastItem]);
    quantity += block.quantity;
    row = block.next;
  });

  const final = sheet.getRow(row);
  final.getCell('A').value = 'Итого';
  final.getCell('C').value = 'Итого';
  final.getCell('E').value = 'Общий тираж:';
  final.getCell('F').value = formula(totals.length ? totals.map(total => `F${total}`).join('+') : '0', quantity);
  styleRow(sheet, row, FINAL_STYLE);

  // Списки и цвета столбца «Новый/Повтор» — как на листах таблицы. Машины и краски — с листа «Машины»
  // (нет его — машины из «Форм» и списки по умолчанию).
  const listOf = values => `"${values.join(',')}"`;
  const machines = [...(model.machines?.values() ?? [])];
  const formMachines = [...new Set((model.forms ?? []).map(form => form.machine))];
  const machineList = listOf(machines.length ? machines.map(machine => machine.name) : formMachines.length ? formMachines : MACHINE_LIST);
  const paints = [...new Set(machines.flatMap(machine => machine.paints))];
  const colorList = listOf([...(paints.length ? paints : COLOR_LIST), COLOR_DEFAULT]);
  itemRanges.forEach(([first, last]) => {
    for (let r = first; r <= last; r++) {
      sheet.getCell(`G${r}`).dataValidation = { type: 'list', allowBlank: true, showErrorMessage: true, formulae: ['"Повтор,Новый,Повтор/Новый?,Перевывод повтора"'] };
      sheet.getCell(`H${r}`).dataValidation = { type: 'list', allowBlank: true, showErrorMessage: true, formulae: [machineList] };
      sheet.getCell(`I${r}`).dataValidation = { type: 'list', allowBlank: true, showErrorMessage: true, formulae: [colorList] };
    }
  });
  const solid = argb => ({ type: 'pattern', pattern: 'solid', bgColor: { argb }, fgColor: { argb } });
  sheet.addConditionalFormatting({
    ref: `G1:G${row}`,
    rules: [
      { type: 'cellIs', operator: 'equal', formulae: ['"Повтор"'], priority: 1, style: { fill: solid('FF00FF00') } },
      { type: 'cellIs', operator: 'equal', formulae: ['"Новый"'], priority: 2, style: { fill: solid('FFFFFF00') } },
      { type: 'cellIs', operator: 'equal', formulae: ['"Повтор/Новый?"'], priority: 3, style: { fill: solid('FFFBBC04') } },
      { type: 'containsText', operator: 'containsText', text: 'Перевывод повтора', priority: 4, style: { fill: solid('FFD9D2E9') } }
    ]
  });

  // Машина и краска красятся по значению, как цветные списки технолога. Условным форматированием — чтобы цвет
  // менялся, если технолог выберет другое значение. «&""» — краска «698» может стать числом после выбора из списка.
  const colorRules = (column, colors, start) => Object.entries(colors).map(([value, [background, text]], index) => ({
    type: 'expression', priority: start + index,
    formulae: [`${column}2&""="${value}"`],
    style: { fill: solid(background), font: { color: { argb: text }, bold: true } }
  }));
  if (itemRanges.length) {
    sheet.addConditionalFormatting({ ref: `H2:H${row}`, rules: colorRules('H', MACHINE_COLORS, 10) });
    sheet.addConditionalFormatting({ ref: `I2:I${row}`, rules: colorRules('I', PAINT_COLORS, 20) });
  }

  return { book, unknownSizes: model.unknownSizes, noPrint: model.noPrint };
}

// Имя файла: «Техтаблица 27.11.2026.xlsx»; только часть машин — «Техтаблица 27.11.2026 Gallus, CDS.xlsx».
export function techFileName(date = new Date(), machines = []) {
  const names = machines.map(name => name || 'без машины').join(', ');
  return `Техтаблица ${techDate(date)}${names ? ` ${names}` : ''}.xlsx`;
}
