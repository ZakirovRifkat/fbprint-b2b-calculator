// Техтаблица: машина из артикула, форма по размеру категории и машине, разворот галочкой, проверки, расчёты и файл.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import {
  blockTitle, buildTechWorkbook, formProblems, groupTechLines, labelSides, machineFits, rotatedKey, setTechRotation,
  sizeKey, techArticles, techBlockers, techCategories, techFileName, techForms, techIssues, techMachines, techModel, techRowValues
} from '../js/tech-table.js';

// ExcelJS из assets — тот же файл, что грузит сайт.
function loadExcelJs() {
  const module = { exports: {} };
  const context = { module, exports: module.exports, self: {}, window: {}, setTimeout, clearTimeout, setImmediate, console, TextEncoder, TextDecoder, Buffer, process, Promise, Uint8Array, ArrayBuffer, DataView };
  context.globalThis = context;
  vm.runInNewContext(readFileSync(new URL('../assets/vendor/exceljs.min.js', import.meta.url), 'utf8'), context);
  return module.exports;
}
globalThis.window ??= {};
globalThis.window.ExcelJS = loadExcelJs();

const line = (sku, size, quantity, company = 'Глобал Фуд') => ({ company, sku, name: `ЭТИКЕТКА ${sku}`, size, quantity });

// Ответ techData: категории, формы, машины и артикулы — как отдаёт сервер.
const category = (id, size, roll, lanes, material, winding, color = 'Цветная') => ({ id, size, color, roll, lanes, material, winding });
const form = (size, machine, [rapport, lanes, perForm, width]) => ({ size, machine, rapport, lanes, perForm, width });
const article = (company, sku, categoryId, machine, print) => ({ company, sku, category: categoryId, machine, print });
const TECH = {
  categories: [
    category('1', '60 х 210', 500, 2, 'Термо Топ', 2),
    category('2', '80 х 120', 1400, 3, 'Термо Топ', 2),
    category('3', '87 х 117', 1000, 2, 'Термо Топ', 2),
    category('4', '70 х 80', 1800, 3, 'Термо Топ', 3, 'Ч/Б'),
    category('5', '40,5 х 95,6', 1000, 2, '', null),
    category('6', 'D70', 1800, 2, 'п/гл', 2),
    category('7', '60 х 330', 500, 2, '', null),
    category('8', '70 х 80', 2000, 2, 'п/гл', 4),
    category('9', '87 х 117', null, 2, 'Термо Топ', 2)
  ],
  forms: [
    form('60х210', 'Gallus', [247.65, 2, 2, 135]),
    form('80х120', 'Gallus', [247.65, 2, 4, 170]),
    form('80х120', 'Nilpeter', [238.125, 3, 6, 255]),
    form('87х117', 'Nilpeter', [238.125, 2, 4, 190]),
    form('70х80', 'Nilpeter', [295.275, 3, 12, 260]),
    form('70х80', 'Gallus', [355.6, 2, 10, 170]),
    form('80х70', 'Gallus', [247.65, 2, 6, 155]),
    form('40,5х95,6', 'Gallus', [298.45, 2, 6, 100]),
    form('D=70', 'Gallus', [298.45, 2, 8, 155]),
    form('60х330', '', [null, null, null, null])
  ],
  machines: [
    { name: 'Nilpeter', paints: ['Pantones', '2706', '351', '698', '7694', 'Черн.'], widthMin: 165, widthMax: 260, rapports: [234.95, 238.125, 254, 279.4, 295.275, 304.8, 311.15], round: true },
    { name: 'Gallus', paints: ['CMYK', 'CMYK+P', 'Pantones', '698', 'Черн.'], widthMin: 85, widthMax: 170, rapports: [247.65, 279.4, 298.45, 323.85, 355.6], round: true }
  ],
  articles: [
    article('Глобал Фуд', '19505', '3', 'Nilpeter', 'Pantones'),
    article('Студия Вкуса', '19018', '4', 'Nilpeter', 'Черн.'),
    article('Глобал Фуд', '19018', '4', 'Gallus', 'CMYK'),
    article('Глобал Фуд', '19999', '2', 'Gallus', ''),
    article('Глобал Фуд', '12937', '2', 'Nilpeter', '698'),
    article('Глобал Фуд', '19600', '3', 'Gallus', 'CMYK'),
    article('Глобал Фуд', '19700', '7', 'Gallus', 'CMYK'),
    article('Глобал Фуд', '19800', '8', 'Gallus', 'CMYK'),
    article('Глобал Фуд', '19801', '9', 'Nilpeter', 'Pantones'),
    article('Глобал Фуд', '19802', '4', '', ''),
    article('Глобал Фуд', '19803', '', 'Gallus', 'CMYK'),
    article('Глобал Фуд', '19804', '2', 'Gallus', '7694'),
    article('Глобал Фуд', '18575', '1', 'Gallus', 'CMYK')
  ]
};
const FORMS = techForms(TECH);
const parts = () => ({ forms: FORMS, categories: techCategories(TECH), articles: techArticles(TECH.articles) });

test('sizeKey: порядок сторон важен, написание — нет; rotatedKey — та же этикетка повёрнутой', () => {
  assert.equal(sizeKey('80 х 120'), '80х120');
  assert.equal(sizeKey('80*120'), '80х120');
  assert.equal(sizeKey('120x80'), '120х80');
  assert.equal(sizeKey('40,5 x 95,6'), '40,5х95,6');
  assert.equal(sizeKey('D80'), 'D=80');
  assert.equal(sizeKey('d-80'), 'D=80');
  assert.equal(sizeKey('D=110'), 'D=110');
  assert.equal(sizeKey(''), '');
  assert.equal(rotatedKey('70х80'), '80х70');
  assert.equal(rotatedKey('D=80'), null);
  assert.equal(rotatedKey('60х60'), null);
});

test('techForms, techMachines, techCategories, techArticles: формы без машины и чисел не берутся', () => {
  assert.equal(FORMS.length, 9);
  assert.deepEqual(FORMS[6], { size: '80х70', key: '80х70', machine: 'Gallus', params: [247.65, 2, 6, 155] });
  const machines = techMachines(TECH);
  assert.deepEqual(machines.get('Gallus').paints, ['CMYK', 'CMYK+P', 'Pantones', '698', 'Черн.']);
  assert.equal(machines.get('Nilpeter').widthMax, 260);
  assert.deepEqual(techCategories(TECH).get('8'), { id: '8', size: '70 х 80', color: 'Цветная', roll: 2000, lanes: 2, material: 'п/гл', winding: 4 });
  assert.deepEqual(techArticles(TECH.articles).get('Студия Вкуса\u000019018'), { category: '4', machine: 'Nilpeter', print: 'Черн.', layout: '' });
});

test('groupTechLines: блоки в порядке «Форм», один артикул компании — одна строка, форма по размеру категории и машине', () => {
  const groups = groupTechLines([
    line('19018', '70 х 80', 5400),
    line('18575', '60 х 210', 6000),
    line('19018', '70 х 80', 5400),
    line('19018', '70 х 80', 1800, 'Студия Вкуса'),
    line('19800', '70 х 80', 2000),
    line('19700', '60 х 330', 1000)
  ], parts());
  assert.deepEqual(groups.map(group => group.block.label), ['60х210', '70х80', '60 х 330']);
  const [, square, unknown] = groups;
  assert.deepEqual(square.rows.map(row => [row.company, row.quantity, row.machine, row.form.machine, row.form.size]),
    [['Глобал Фуд', 10800, 'Gallus', 'Gallus', '70х80'], ['Студия Вкуса', 1800, 'Nilpeter', 'Nilpeter', '70х80'], ['Глобал Фуд', 2000, 'Gallus', 'Gallus', '70х80']]);
  // Свойства категории: у 19018 категория 4, у 19800 — 8, размер тот же.
  assert.deepEqual([square.rows[0].roll, square.rows[0].lanes, square.rows[0].material, square.rows[0].winding], [1800, 3, 'Термо Топ', 3]);
  assert.deepEqual([square.rows[2].roll, square.rows[2].lanes, square.rows[2].material, square.rows[2].winding], [2000, 2, 'п/гл', 4]);
  // Разворот есть только у Gallus.
  assert.equal(square.rows[0].rotated.size, '80х70');
  assert.equal(square.rows[1].rotated, null);
  assert.equal(unknown.block.unknown, true);
  assert.equal(unknown.rows[0].issue, 'noForm');
});

test('строка без формы: нет артикула, нет категории, нет машины, у машины нет формы размера', () => {
  const rows = groupTechLines([
    line('777', '60 х 150', 1000),
    line('19803', '80 х 120', 1000),
    line('19802', '70 х 80', 1000),
    line('19600', '87 х 117', 1000),
    line('19505', '87 х 117', 1000)
  ], parts()).flatMap(group => group.rows);
  const bySku = Object.fromEntries(rows.map(row => [row.sku, row]));
  assert.equal(bySku['777'].issue, 'noArticle');
  assert.equal(bySku['777'].size, '60 х 150');
  assert.equal(bySku['19803'].issue, 'noCategory');
  assert.equal(bySku['19802'].issue, 'noMachine');
  assert.equal(bySku['19600'].issue, 'noForm');
  assert.equal(bySku['19600'].form, null);
  assert.equal(bySku['19505'].issue, '');
  assert.equal(bySku['19505'].form.machine, 'Nilpeter');
});

test('setTechRotation: включает разворот, если он есть; выключает обратно', () => {
  const [square] = groupTechLines([line('19018', '70 х 80', 5400)], parts());
  const row = square.rows[0];
  assert.equal(setTechRotation(row, true).size, '80х70');
  assert.equal(row.turned, true);
  assert.deepEqual(row.form.params, [247.65, 2, 6, 155]);
  assert.equal(setTechRotation(row, false).size, '70х80');
  assert.equal(row.turned, false);
  const [, nil] = groupTechLines([line('19018', '70 х 80', 5400), line('19018', '70 х 80', 5400, 'Студия Вкуса')], parts()).flatMap(group => group.rows);
  assert.equal(setTechRotation(nil, true).size, '70х80');
  assert.equal(nil.turned, false);
});

test('techModel: ошибки и предупреждения', () => {
  const model = techModel([
    line('777', '60 х 150', 1000),
    line('19803', '80 х 120', 1000),
    line('19802', '70 х 80', 1000),
    line('19600', '87 х 117', 2000),
    line('19999', '80 х 120', 1400),
    line('19804', '80 х 120', 1400),
    line('12937', '80 х 120', 1000),
    line('19018', '70 х 80', 1800),
    line('19800', '70 х 80', 4000),
    line('19801', '87 х 117', 3800),
    line('19700', '60 х 330', 1000)
  ], TECH);
  assert.deepEqual(model.noArticle, ['777']);
  assert.deepEqual(model.noCategory, ['19803']);
  assert.deepEqual(model.noMachine, ['19802']);
  assert.deepEqual(techBlockers(model), ['777', '19803', '19802']);
  assert.deepEqual(model.noForm, ['87 х 117 на Gallus: 19600', '60 х 330 на Gallus: 19700']);
  assert.deepEqual(model.unknownSizes, ['60 х 150', '60 х 330']);
  // 60 х 330 по пределам — только Gallus: у Nilpeter нет вала длиннее 330 мм.
  assert.deepEqual(model.sizeCandidates.find(item => item.size === '60 х 330').machines, ['Gallus']);
  assert.deepEqual(model.noPrint, ['19999']);
  assert.deepEqual(model.paintMismatch, ['19804 (7694 на Gallus)']);
  // Форма 80х120 Nilpeter из листа: этикетка 120 мм не влезает в шаг 119,06 мм.
  assert.ok(model.formProblems.includes('Форма 80х120, Nilpeter: этикетка не влезает в шаг вала 119,06 мм (рапорт 238,125 на 2 шт.)'));
  // Категория 2 — 3 ручья, форма Gallus — 2 ряда; категория 4 — 3 ручья, форма Gallus 70х80 — 2 ряда.
  assert.ok(model.lanesMismatch.includes('19999 (в категории 3, в форме 2)'));
  assert.ok(model.lanesMismatch.includes('19018 (в категории 3, в форме 2)'));
  assert.ok(!model.lanesMismatch.some(item => item.startsWith('12937')));
  assert.deepEqual(model.mixedMaterials, ['70х80: Термо Топ, п/гл']);
  assert.deepEqual(model.noRoll, ['19801']);
  assert.deepEqual(model.noMaterial, ['19700']);
  assert.deepEqual(model.noWinding, ['19700']);
});

test('techIssues пересчитывается после разворота: ряды и проблемы формы — по выбранной форме', () => {
  const model = techModel([line('19800', '70 х 80', 4000)], TECH);
  assert.deepEqual(model.lanesMismatch, []);
  setTechRotation(model.groups[0].rows[0], true);
  Object.assign(model, techIssues(model));
  assert.deepEqual(model.lanesMismatch, []);
  assert.equal(model.groups[0].rows[0].form.size, '80х70');
});

test('machineFits: может ли машина печатать размер по своим пределам, без формы', () => {
  const machines = techMachines(TECH);
  assert.equal(machineFits(machines.get('Gallus'), '60 х 330'), true);
  assert.equal(machineFits(machines.get('Nilpeter'), '60 х 330'), false);
  assert.equal(machineFits(machines.get('Nilpeter'), '75 х 87'), true);
  assert.equal(machineFits(machines.get('Gallus'), '180 х 200'), false);
  assert.equal(machineFits({ ...machines.get('Gallus'), round: false }, 'D90'), false);
  assert.equal(machineFits({ name: 'Новая', widthMin: null, widthMax: null, rapports: [], round: null }, '500 х 500'), true);
});

test('formProblems: не влезает в вал или в ширину, вала нет у машины, ширина вне пределов, машины нет', () => {
  const machines = techMachines(TECH);
  const check = (size, machine, params, machineData = machines.get(machine)) => formProblems({ size, machine, params }, machineData);
  assert.deepEqual(check('65х125', 'Gallus', [247.65, 2, 4, 150]), ['Форма 65х125, Gallus: этикетка не влезает в шаг вала 123,83 мм (рапорт 247,65 на 2 шт.)']);
  assert.deepEqual(check('65х125', 'Nilpeter', [254, 3, 6, 215]), []);
  assert.deepEqual(check('40,5х95,6', 'Nilpeter', [304.8, 3, 6, 100]), [
    'Форма 40,5х95,6, Nilpeter: 3 ряда по 40,5 мм не влезают в ширину 100 мм',
    'Форма 40,5х95,6, Nilpeter: ширина 100 мм вне пределов Nilpeter 165–260 мм'
  ]);
  assert.deepEqual(check('60х80', 'Gallus', [300, 2, 6, 135]), ['Форма 60х80, Gallus: вала с рапортом 300 мм у Gallus нет']);
  assert.deepEqual(check('60х80', 'Xerox', [247.65, 2, 6, 135], undefined), ['Форма 60х80, Xerox: машины Xerox нет на листе «Машины»']);
});

test('techRowValues считает как формулы листа', () => {
  // Лист 26/11/26: 87х117, 3 800 шт. → 226,22 п/м, «1000 / 900» шт., «120 / 108» п/м.
  const big = techRowValues(3800, [238.125, 2, 4, 190], 1000);
  assert.equal(Math.round(big.meters * 100) / 100, 226.22);
  assert.equal(big.rollText, '1000 / 900');
  assert.equal(big.rollMetersText, '120 / 108');
  assert.equal(big.rollMeters, 120);
  const small = techRowValues(1000, [323.85, 2, 2, 135], 500);
  assert.equal(small.rollText, '500 / 0');
  const part = techRowValues(600, [323.85, 2, 2, 135], 500);
  assert.equal(part.rollText, 300);
  assert.equal(techRowValues(1000, null, null).rollText, '');
  assert.equal(techRowValues(1000, null, 500).meters, '');
  const noRoll = techRowValues(3800, [238.125, 2, 4, 190], null);
  assert.equal(Math.round(noRoll.meters * 100) / 100, 226.22);
  assert.equal(noRoll.rollText, '');
});

test('labelSides и blockTitle', () => {
  assert.deepEqual(labelSides('65 х 125'), { round: false, sides: [65, 125] });
  assert.deepEqual(labelSides('40,5 х 95,6'), { round: false, sides: [40.5, 95.6] });
  assert.deepEqual(labelSides('D110'), { round: true, sides: [110, 110] });
  assert.equal(labelSides('без размера'), null);
  const title = label => blockTitle({ label });
  assert.equal(title('60х210'), '60 Х 210');
  assert.equal(title('D=80'), 'D=80');
  assert.equal(title('26,6x60'), '26,6 Х 60');
  assert.equal(title('40,5х95,6'), '40,5 Х 95,6');
});

test('buildTechWorkbook: блоки, машина из артикула, параметры формулой от машины, разворот числами', async () => {
  const lines = [
    line('19505', '87 х 117', 3800),
    line('19018', '70 х 80', 5400, 'Студия Вкуса'),
    line('19018', '70 х 80', 1800),
    line('19700', '60 х 330', 1000),
    line('19999', '80 х 120', 1400)
  ];
  const model = techModel(lines, TECH);
  // У Gallus в блоке 70х80 включён разворот.
  setTechRotation(model.groups.find(group => group.block.key === '70х80').rows.find(row => row.machine === 'Gallus'), true);
  const { book } = await buildTechWorkbook(lines, { date: new Date(2026, 10, 27), model });
  const sheet = book.worksheets[0];
  const cell = address => sheet.getCell(address);
  assert.equal(sheet.name, '27.11.26');
  assert.equal(cell('E1').value, 'ГЛОБАЛ ФУД_СТУДИЯ ВКУСА заказ от 27.11.2026');

  // 80х120: заголовок 2, позиция 3, итог 4. «Печати» нет — «Указать!».
  assert.equal(cell('B2').value, 'Этикетки 80 Х 120');
  assert.equal(cell('L2').value, 247.65);
  assert.equal(cell('C3').value, '19999');
  assert.equal(cell('H3').value, 'Gallus');
  assert.equal(cell('I3').value, 'Указать!');
  assert.equal(cell('J3').value, '80х120');
  assert.equal(cell('K3').value, 2);
  assert.equal(cell('L3').value.formula, 'IF(H3="Gallus",247.65,238.125)');
  assert.equal(cell('R3').value, 1400);

  // 87х117: одна форма — числа.
  assert.equal(cell('B6').value, 'Этикетки 87 Х 117');
  assert.equal(cell('H7').value, 'Nilpeter');
  assert.equal(cell('I7').value, 'Pantones');
  assert.equal(cell('L7').value, 238.125);
  assert.equal(cell('Q7').value.result, '1000 / 900');
  assert.equal(cell('G8').value.result, 'Итого Термо Топ 190 мм:');

  // 70х80: Студия Вкуса на Nilpeter — формула от H; Глобал Фуд на Gallus разворотом — числа и размер «80х70».
  assert.equal(cell('B10').value, 'Этикетки 70 Х 80');
  assert.equal(cell('H11').value, 'Nilpeter');
  assert.equal(cell('L11').value.formula, 'IF(H11="Nilpeter",295.275,355.6)');
  assert.equal(cell('C11').fill.fgColor.argb, 'FFFF00FF');
  assert.equal(cell('H12').value, 'Gallus');
  assert.equal(cell('J12').value, '80х70');
  assert.equal(cell('L12').value, 247.65);
  assert.equal(cell('O12').value, 155);
  assert.equal(cell('K12').value, 3);
  // Две ширины в блоке — итог п/м по каждой своей строкой; тираж блока — только в первой.
  assert.match(cell('G13').value, /^Итого .+ 260 мм:$/);
  assert.equal(cell('P13').value.formula, 'SUMIF(O11:O12,260,P11:P12)');
  assert.match(cell('G14').value, /^Итого .+ 155 мм:$/);
  assert.equal(cell('P14').value.formula, 'SUMIF(O11:O12,155,P11:P12)');
  assert.equal(cell('F14').value, null);
  assert.equal(cell('P14').border.right.style, 'thick');

  // 60 х 330: формы нет — в конце, без параметров печати, машина из артикула.
  assert.equal(cell('B16').value, 'Этикетки 60 Х 330');
  assert.equal(cell('H17').value, 'Gallus');
  assert.equal(cell('J17').value, '60 х 330');
  assert.equal(cell('L17').value, null);
  assert.equal(cell('R17').value, null);

  assert.equal(cell('E20').value, 'Общий тираж:');
  assert.equal(cell('F20').value.formula, 'F4+F8+F13+F18');
  assert.equal(cell('F20').value.result, 13400);
  assert.equal(cell('H3').dataValidation.formulae[0], '"Nilpeter,Gallus"');
  assert.equal(cell('I3').dataValidation.formulae[0], '"Pantones,2706,351,698,7694,Черн.,CMYK,CMYK+P,Указать!"');
  // Рамки: H и I позиции — со всех сторон; у итога блока P:S (T скрыт), правый край виден и у соседа T.
  assert.deepEqual(['left', 'right', 'top', 'bottom'].map(side => cell('I3').border[side]?.style), ['thin', 'thin', 'thin', 'thin']);
  assert.equal(cell('P4').border.right.style, 'thick');
  assert.equal(cell('P4').border.left.style, 'thin');
  assert.equal(cell('T4').border.left.style, 'thick');
  assert.equal(sheet.getCell('S4').isMerged, true);
  assert.equal(sheet.getCell('T4').isMerged, false);
  // Машины и краски красятся по значению, как цветные списки технолога.
  const colors = Object.fromEntries(sheet.conditionalFormattings.map(item => [item.ref, item.rules]));
  const gallus = colors['H2:H20'].find(rule => rule.formulae[0] === 'H2&""="Gallus"');
  assert.equal(gallus.style.fill.fgColor.argb, 'FFBFE1F6');
  const black = colors['I2:I20'].find(rule => rule.formulae[0] === 'I2&""="Черн."');
  assert.deepEqual([black.style.fill.fgColor.argb, black.style.font.color.argb], ['FF3D3D3D', 'FFFFFFFF']);
  assert.ok(colors['I2:I20'].some(rule => rule.formulae[0] === 'I2&""="698"'));
  assert.ok((await book.xlsx.writeBuffer()).byteLength > 0);
});

test('buildTechWorkbook без данных техтаблицы: все размеры без параметров, списки по умолчанию', async () => {
  const { book } = await buildTechWorkbook([line('19505', '87 х 117', 3800)], { date: new Date(2026, 10, 27) });
  const sheet = book.worksheets[0];
  assert.equal(sheet.getCell('L3').value, null);
  assert.equal(sheet.getCell('H3').value, 'Указать!');
  assert.equal(sheet.getCell('H3').dataValidation.formulae[0], '"Gallus,Nilpeter,CDS"');
});

test('techErrors и techWarnings: по строке на тему', async () => {
  const { techErrors, techWarnings } = await import('../js/tech-page.js');
  assert.deepEqual(techErrors({}), []);
  assert.deepEqual(techErrors({ noArticle: ['777'], noCategory: ['19803'], noMachine: ['19802'] }), [
    'У артикулов 19802 не указана машина. Выберите её в строке таблицы или укажите на вкладке «Артикулы».',
    'У артикулов 19803 нет категории или её нет на листе «Категории». Укажите её на вкладке «Артикулы».',
    'Артикулов 777 нет в каталоге: их удалили или сменили номер.'
  ]);
  assert.deepEqual(techWarnings({}, []), []);
  assert.deepEqual(techWarnings({
    noForm: ['87 х 117 на Gallus: 19600'],
    unknownSizes: ['60 х 330', 'D500'],
    sizeCandidates: [{ size: '60 х 330', machines: ['Gallus'] }, { size: 'D500', machines: [] }],
    noPrint: ['19999'], paintMismatch: ['19804 (7694 на Gallus)'], unknownMachine: ['19900 (Xerox)'],
    formProblems: ['Форма 65х125, Gallus: этикетка не влезает в шаг вала 123,83 мм (рапорт 247,65 на 2 шт.)'],
    lanesMismatch: ['19999 (в категории 3, в форме 2)'],
    mixedMaterials: ['70х80: Термо Топ, п/гл'], noRoll: ['19801'], noMaterial: ['19700'], noWinding: ['19700']
  }, ['FB-0042']), [
    'Нет формы у машины артикула: 87 х 117 на Gallus: 19600. Параметры этих строк в файле пустые — добавьте форму на лист «Формы» или смените машину артикула.',
    'Форм этих размеров нет ни на одной машине: 60 х 330 — по пределам подходит Gallus; D500 — по пределам не подходит ни одна машина. В файле они в конце листа.',
    'У артикулов 19999 не заполнена «Печать»: в файле «Указать!».',
    'Машина не печатает краску артикула: 19804 (7694 на Gallus).',
    'Машины нет на листе «Машины»: 19900 (Xerox).',
    'Проверьте формы. Форма 65х125, Gallus: этикетка не влезает в шаг вала 123,83 мм (рапорт 247,65 на 2 шт.).',
    'Ручьи категории не совпадают с рядами формы: 19999 (в категории 3, в форме 2). Кратность тиража посчитана под другое число рядов — рулоны могут выйти неполными.',
    'В одном блоке разные материалы: 70х80: Термо Топ, п/гл. В итоге по ширине названы все материалы этой ширины.',
    'У категории артикулов 19801 не заполнено «Кол-во в роле»: метры посчитаны, рулоны — нет.',
    'У категории артикулов 19700 не заполнен «Материал»: в итоге блока назван «Термо Топ».',
    'У категории артикулов 19700 не заполнена «Намотка»: в файле она пустая.',
    'Без позиций: FB-0042.'
  ]);
});

test('адрес страницы техтаблицы: заявки в адресе и обратно, мусор отбрасывается', async () => {
  const { isTechHash, techHash, techHashOrders } = await import('../js/tech-page.js');
  assert.equal(techHash(['FB-0041', 'FB-0043']), '#tech?orders=FB-0041,FB-0043');
  assert.deepEqual(techHashOrders('#tech?orders=FB-0041,FB-0043'), ['FB-0041', 'FB-0043']);
  assert.deepEqual(techHashOrders('#tech?orders=FB-0041,,FB-0041,%3Cb%3E'), ['FB-0041']);
  const real = ['FB-0039 от 05.11.2026', 'FB-0040 от 06.11.2026'];
  assert.deepEqual(techHashOrders(techHash(real)), real);
  assert.deepEqual(techHashOrders('#tech'), []);
  assert.deepEqual(techHashOrders('#orders'), []);
  assert.equal(isTechHash('#tech?orders=FB-0041'), true);
  assert.equal(isTechHash('#tech'), true);
  assert.equal(isTechHash('#technology'), false);
});

test('смена машины строки: форма и параметры новой машины, разворот снимается, машина артикула помнится', async () => {
  const { setTechMachine, techMachineOptions } = await import('../js/tech-table.js');
  const model = techModel([line('19505', '87 х 117', 3800), line('19018', '70 х 80', 1800), line('19802', '70 х 80', 1000)], TECH);
  const rows = model.groups.flatMap(group => group.rows);
  const gallus = rows.find(row => row.sku === '19018');
  setTechRotation(gallus, true);
  assert.equal(gallus.form.size, '80х70');
  // Gallus → Nilpeter: форма 70х80 Nilpeter, разворота у Nilpeter нет.
  setTechMachine(gallus, 'Nilpeter', model.forms);
  assert.deepEqual([gallus.machine, gallus.articleMachine, gallus.form.params, gallus.turned, gallus.rotated, gallus.issue],
    ['Nilpeter', 'Gallus', [295.275, 3, 12, 260], false, null, '']);
  // Машина без формы этого размера — noForm, параметров нет.
  const nilpeter = rows.find(row => row.sku === '19505');
  setTechMachine(nilpeter, 'Gallus', model.forms);
  assert.deepEqual([nilpeter.form, nilpeter.issue], [null, 'noForm']);
  // Машина не указана в артикуле — выбрали на странице, ошибка уходит.
  const empty = rows.find(row => row.sku === '19802');
  assert.equal(empty.issue, 'noMachine');
  setTechMachine(empty, 'Gallus', model.forms);
  assert.deepEqual([empty.issue, empty.form.size, empty.rotated.size], ['', '70х80', '80х70']);
  assert.deepEqual(techIssues(model).noMachine, []);
  // Пункты списка: машины листа по порядку, у которых есть форма размера (или разворот) и краска артикула.
  // Текущая машина и машина артикула остаются, даже если не подходят.
  assert.deepEqual(techMachineOptions(nilpeter, model), [
    { value: 'Nilpeter', hasForm: true, printsColor: true },
    { value: 'Gallus', hasForm: false, printsColor: true }
  ]);
  // «Печать» пуста — краска не проверяется.
  assert.deepEqual(techMachineOptions(empty, model).map(item => item.value), ['Nilpeter', 'Gallus']);
  // CMYK у Gallus: Nilpeter стоит (текущая), но не печатает CMYK; Gallus — машина артикула.
  assert.deepEqual(techMachineOptions(gallus, model), [
    { value: 'Nilpeter', hasForm: true, printsColor: false },
    { value: 'Gallus', hasForm: true, printsColor: true }
  ]);
  // 87 х 117 в CMYK: у Nilpeter форма есть, но CMYK он не печатает — его в списке нет.
  const cmyk = techModel([line('19600', '87 х 117', 1000)], TECH).groups[0].rows[0];
  assert.deepEqual(techMachineOptions(cmyk, model).map(item => item.value), ['Gallus']);
});

test('techFileName — «Техтаблица ДД.ММ.ГГГГ.xlsx», по фильтру — с машинами', () => {
  assert.equal(techFileName(new Date(2026, 10, 7)), 'Техтаблица 07.11.2026.xlsx');
  assert.equal(techFileName(new Date(2026, 10, 7), ['Gallus', '']), 'Техтаблица 07.11.2026 Gallus, без машины.xlsx');
});

test('фильтр по машинам: счёт строк, блок без строк пропадает, развороты и позиции сохраняются', async () => {
  const { filterTechModel, techMachineCounts, techModelLines } = await import('../js/tech-table.js');
  const lines = [
    line('19505', '87 х 117', 3800),
    line('19018', '70 х 80', 5400, 'Студия Вкуса'),
    line('19018', '70 х 80', 1800),
    line('19999', '80 х 120', 1400)
  ];
  const model = techModel(lines, TECH);
  const machines = techMachineCounts(model);
  assert.ok(machines.every(item => item.rows > 0));
  assert.equal(machines.reduce((sum, item) => sum + item.rows, 0), model.groups.flatMap(group => group.rows).length);
  // Порядок — как на листе «Машины».
  const order = [...model.machines.keys()];
  assert.deepEqual(machines.map(item => item.machine), order.filter(name => machines.some(item => item.machine === name)));

  // Без фильтра — та же модель.
  assert.equal(filterTechModel(model, new Set()), model);
  const gallus = filterTechModel(model, new Set(['Gallus']));
  const rows = gallus.groups.flatMap(group => group.rows);
  assert.ok(rows.length && rows.every(row => row.machine !== 'Gallus'));
  assert.ok(gallus.groups.every(group => group.rows.length));
  // 80 х 120 был только на Gallus — блока нет.
  assert.equal(gallus.groups.some(group => group.block.key === '80х120'), false);
  // Строки — те же объекты: разворот не теряется. Модель страницы не меняется.
  assert.ok(rows.every(row => model.groups.some(group => group.rows.includes(row))));
  assert.ok(model.groups.some(group => group.block.key === '80х120'));
  // Позиции для шапки файла — только оставшихся строк.
  const kept = techModelLines(lines, gallus).map(item => `${item.company} ${item.sku}`);
  assert.equal(kept.includes('Глобал Фуд 19999'), false);
  assert.ok(kept.length < lines.length);
  // Всё скрыто — блоков нет.
  assert.deepEqual(filterTechModel(model, new Set(machines.map(item => item.machine))).groups, []);
});

test('techOrderNumbers: выбранные заявки от старых к новым, как позиции идут в таблицу', async () => {
  const { techOrderNumbers } = await import('../js/tech-dialog.js');
  const list = [{ number: 'FB-0045' }, { number: 'FB-0044' }, { number: 'FB-0043' }];
  assert.deepEqual(techOrderNumbers(list, new Set(['FB-0045', 'FB-0043', 'FB-0001'])), ['FB-0043', 'FB-0045']);
});

test('techErrorText: причина сервера, старый скрипт без techData, нет ответа', async () => {
  const { techErrorText } = await import('../js/tech-page.js');
  const reason = 'Не удалось прочитать данные техтаблицы: на листе «Формы» нет столбца «Машина»';
  assert.equal(techErrorText({ code: 'TECH_READ_FAILED', reason }), reason);
  assert.match(techErrorText({ code: 'UNKNOWN_ACTION', reason: 'Неизвестное действие' }), /обновить развёртывание/);
  assert.equal(techErrorText(new TypeError('Failed to fetch')), 'Не удалось загрузить данные техтаблицы. Попробуйте ещё раз');
});

test('Новый/Повтор: по файлу макета и отметкам о печати; та же техтаблица ещё раз — снова «Новый»', async () => {
  const { layoutsToMark, printedStatus } = await import('../js/tech-table.js');
  const printed = [
    { layout: 'ГФ_10165_3_80x120.jpg', orders: [] },
    { layout: 'ГФ_19505_87x117.jpg', orders: ['FB-0041', 'FB-0043'] }
  ];
  // История технолога — всегда повтор; регистр и «ё» не важны.
  assert.equal(printedStatus('гф_10165_3_80X120.JPG', printed, ['FB-0050']), 'Повтор');
  // Новая версия файла — новый макет.
  assert.equal(printedStatus('ГФ_10165_4_80x120.jpg', printed, ['FB-0050']), 'Новый');
  // Печатался по другим заявкам — повтор; только по этим же — новый (скачали ту же техтаблицу ещё раз).
  assert.equal(printedStatus('ГФ_19505_87x117.jpg', printed, ['FB-0050 от 01.12.2026']), 'Повтор');
  assert.equal(printedStatus('ГФ_19505_87x117.jpg', printed, ['FB-0041 от 07.11.2026', 'FB-0043']), 'Новый');
  assert.equal(printedStatus('', printed, []), '');

  const tech = {
    ...TECH,
    articles: TECH.articles.map(item => item.sku === '19505' ? { ...item, layout: 'ГФ_19505_87x117.jpg' } : item.sku === '19999' ? { ...item, layout: 'ГФ_19999_80x120.jpg' } : item),
    printed
  };
  const lines = [line('19505', '87 х 117', 1000), line('19999', '80 х 120', 2000), line('12937', '80 х 120', 500)];
  const model = techModel(lines, tech, { orders: ['FB-0050 от 01.12.2026'] });
  const rows = Object.fromEntries(model.groups.flatMap(group => group.rows).map(row => [row.sku, row.repeat]));
  assert.deepEqual(rows, { 19505: 'Повтор', 19999: 'Новый', 12937: '' });
  assert.deepEqual(model.orders, ['FB-0050']);
  assert.deepEqual(model.noLayout, ['12937']);
  // Отмечаются все версии таблицы: и «Новый», и «Повтор» (скрипт сам пропустит уже отмеченные).
  assert.deepEqual(layoutsToMark(model).map(item => item.sku).sort(), ['19505', '19999']);

  // В файле E — «Новый»/«Повтор», без файла макета — «Повтор/Новый?».
  const { book } = await buildTechWorkbook(lines, { model });
  const values = [];
  book.worksheets[0].eachRow(row => { if (['19505', '19999', '12937'].includes(row.getCell('C').value)) values.push([row.getCell('C').value, row.getCell('G').value]); });
  assert.deepEqual(Object.fromEntries(values), { 19505: 'Повтор', 19999: 'Новый', 12937: 'Повтор/Новый?' });
  // Технолог поправил «Новый/Повтор» на странице — в файле его выбор.
  model.groups.flatMap(group => group.rows).find(row => row.sku === '19505').repeat = 'Новый';
  const edited = await buildTechWorkbook(lines, { model });
  let fixed = '';
  edited.book.worksheets[0].eachRow(row => { if (row.getCell('C').value === '19505') fixed = row.getCell('G').value; });
  assert.equal(fixed, 'Новый');

  const { techWarnings } = await import('../js/tech-page.js');
  assert.ok(techWarnings({ noLayout: ['12937'] }).some(note => note.startsWith('У артикулов 12937 не найден файл макета')));
  assert.ok(techWarnings({ layoutsChecked: false })[0].startsWith('Яндекс Диск не ответил'));
});

test('версия макета: из имени файла, в файле — столбец C «Версия» после «Арт.»', async () => {
  const { layoutVersion } = await import('../js/tech-table.js');
  assert.equal(layoutVersion('ГФ_10165_3_80x120.jpg'), 3);
  assert.equal(layoutVersion('СВ_19018_12_80x120.pdf'), 12);
  assert.equal(layoutVersion('ГФ_10338_D80.jpg'), 1);
  assert.equal(layoutVersion('ГФ_15053.jpg'), 1);
  assert.equal(layoutVersion(''), null);
  const tech = { ...TECH, articles: TECH.articles.map(item => (item.sku === '19505' ? { ...item, layout: 'ГФ_19505_4_87x117.jpg' } : item)) };
  const lines = [line('19505', '87 х 117', 1000), line('12937', '80 х 120', 500)];
  const model = techModel(lines, tech);
  const { book } = await buildTechWorkbook(lines, { model });
  const sheet = book.worksheets[0];
  assert.equal(sheet.getCell('D1').value, 'Версия');
  const versions = {};
  sheet.eachRow(row => { if (['19505', '12937'].includes(row.getCell('C').value)) versions[row.getCell('C').value] = row.getCell('D').value; });
  assert.deepEqual(versions, { 19505: 4, 12937: null });
});

test('«Заявки»: у строки — номера заявок её позиций без повторов; в файле — видимый столбец B, A по-прежнему скрыт', async () => {
  const order = (item, number) => ({ ...item, order: number });
  const lines = [
    order(line('19505', '87 х 117', 3800), 'FB-0041'),
    order(line('19505', '87 х 117', 200), 'FB-0043'),
    order(line('19505', '87 х 117', 100), 'FB-0041'),
    order(line('19505', '87 х 117', 100), 'FB-0047'),
    order(line('19999', '80 х 120', 1400), 'FB-0043')
  ];
  const model = techModel(lines, TECH);
  const rows = model.groups.flatMap(group => group.rows);
  assert.deepEqual(rows.find(row => row.sku === '19505').orders, ['FB-0041', 'FB-0043', 'FB-0047']);
  assert.deepEqual(rows.find(row => row.sku === '19999').orders, ['FB-0043']);
  // Позиции без номера заявки (старые вызовы) — пустой список, а не ошибка.
  assert.deepEqual(techModel([line('19999', '80 х 120', 1400)], TECH).groups[0].rows[0].orders, []);

  const { book } = await buildTechWorkbook(lines, { date: new Date(2026, 10, 27), model });
  const sheet = book.worksheets[0];
  assert.equal(sheet.getCell('B1').value, 'Заявки');
  assert.equal(sheet.getCell('C1').value, 'Арт.');
  assert.equal(sheet.getColumn('A').hidden, true);
  assert.equal(sheet.getColumn('B').hidden, false);
  const byArticle = {};
  sheet.eachRow((row, number) => { if (['19505', '19999'].includes(row.getCell('C').value)) byArticle[row.getCell('C').value] = { orders: row.getCell('B').value, height: row.height, number }; });
  assert.equal(byArticle['19505'].orders, 'FB-0041, FB-0043, FB-0047');
  assert.equal(byArticle['19999'].orders, 'FB-0043');
  // Три заявки не помещаются в строку — строка выше и с переносом; одна — обычной высоты.
  assert.ok(byArticle['19505'].height > 15.75);
  assert.equal(byArticle['19999'].height, 15.75);
  assert.equal(sheet.getCell(`B${byArticle['19505'].number}`).alignment.wrapText, true);
  // Таблица по-прежнему начинается толстой рамкой: теперь у «Заявок», у «Арт.» — тонкая.
  assert.equal(sheet.getCell(`B${byArticle['19505'].number}`).border.left.style, 'thick');
  assert.equal(sheet.getCell(`C${byArticle['19505'].number}`).border.left.style, 'thin');
});
