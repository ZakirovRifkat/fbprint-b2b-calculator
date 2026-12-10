// Разделы «Заказчики» и «Компании» у администратора: листы «Заказчики» и «Компании», один запрос customers.
// Заказчик входит на сайт своим паролем и видит только свои компании. Пароль задаёт админ: скрипт хеширует его
// и пишет в таблицу только соль и хеш. Компания — префикс (её номер: им называются артикулы и макеты), название
// и заказчик; префикс и название не повторяются. Префикс после создания не меняется, название и заказчик — да.
import { $ } from './format.js';
import { adminErrorText, can, postAction } from './admin.js';
import { toast } from './toast.js';

export const customersRequest = () => postAction('customers', {}, 30000);
export const saveCustomerRequest = fields => postAction('saveCustomer', fields, 30000);
export const setCustomerPasswordRequest = fields => postAction('setCustomerPassword', fields, 30000);
export const saveCompanyRequest = fields => postAction('saveCompany', fields, 30000);

// Префикс компании: 1–6 букв или цифр, без пробелов и «_».
export const PREFIX_PATTERN = /^[A-Za-zА-Яа-яЁё0-9]{1,6}$/;
export const PASSWORD_MIN = 8;

// Проблема пароля, которую видно ещё до запроса; '' — можно отправлять. Занятость проверяет скрипт.
export function passwordProblem(value) {
  const password = String(value ?? '');
  if (password.length < PASSWORD_MIN) return `Пароль — не короче ${PASSWORD_MIN} знаков`;
  if (password !== password.trim()) return 'Уберите пробелы в начале и в конце пароля';
  return '';
}

// Префикс пишется заглавными: «гф» и «ГФ» — один префикс, в именах файлов он заглавный.
export const normalPrefix = value => String(value ?? '').trim().toLocaleUpperCase('ru-RU');

// Ключ сравнения префиксов и названий: без пробелов по краям, без регистра, «ё» = «е» — как на сервере.
const sameKey = value => String(value ?? '').trim().toLocaleLowerCase('ru-RU').replace(/ё/g, 'е');

// Проблема компании до запроса; '' — можно отправлять. companies — уже известные компании [{ id, name }].
// У правки префикс не проверяется (он не меняется), а название не должно совпасть с чужим.
export function companyProblem({ prefix, name, customer }, editing = false, companies = []) {
  if (!editing) {
    if (!PREFIX_PATTERN.test(String(prefix ?? '').trim())) return 'Префикс — от 1 до 6 букв или цифр, без пробелов и «_»';
    const own = companies.find(item => sameKey(item.id) === sameKey(prefix));
    if (own) return `Префикс ${own.id} уже у компании «${own.name}»`;
  }
  if (!String(name ?? '').trim()) return 'Укажите название компании';
  const twin = companies.find(item => sameKey(item.name) === sameKey(name) && !(editing && sameKey(item.id) === sameKey(prefix)));
  if (twin) return `Компания «${twin.name}» уже есть, её префикс ${twin.id}`;
  if (!customer) return 'Выберите заказчика';
  return '';
}

// Все компании для раздела «Компании»: [{ id, name, customer, customerName }] по префиксу.
export function companyRows(customers, orphans) {
  const rows = (customers ?? []).flatMap(customer => (customer.companies ?? []).map(company => ({ ...company, customer: customer.id, customerName: customer.name })));
  (orphans ?? []).forEach(company => rows.push({ ...company, customerName: '' }));
  return rows.sort((a, b) => a.id.localeCompare(b.id, 'ru'));
}

// Статус пароля на карточке.
export const passwordText = customer => (customer.hasPassword ? 'Пароль задан' : 'Пароль не задан');

const view = { list: [], orphans: [], loaded: false, loading: null, error: '' };
let dialogTarget = null;
let refreshCatalog = null;

function node(tag, className, text) {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (text !== undefined && text !== null && text !== '') element.textContent = text;
  return element;
}

function button(text, className, label, onClick) {
  const element = node('button', className, text);
  element.type = 'button';
  if (label) element.setAttribute('aria-label', label);
  element.addEventListener('click', onClick);
  return element;
}

// Оба раздела живут на одном ответе customers.
export const isCustomersHash = hash => hash === '#customers' || hash === '#companies';

export async function loadCustomers({ force = false } = {}) {
  if (!can('customers') || !isCustomersHash(location.hash)) return;
  if (view.loading) return view.loading;
  if (view.loaded && !force) {
    renderCustomers();
    return;
  }
  view.error = '';
  view.loading = (async () => {
    await Promise.resolve();
    try {
      const payload = await customersRequest();
      view.list = Array.isArray(payload.customers) ? payload.customers : [];
      view.orphans = Array.isArray(payload.orphans) ? payload.orphans : [];
      view.loaded = true;
    } catch (error) {
      console.warn('Заказчики не загружены:', error);
      view.error = error?.code === 'UNKNOWN_ACTION'
        ? 'Сервер пока не знает заказчиков: нужно обновить развёртывание Apps Script'
        : adminErrorText(error, 'Заказчики не загрузились');
    } finally {
      view.loading = null;
      renderCustomers();
    }
  })();
  renderCustomers();
  return view.loading;
}

export function renderCustomers() {
  $('#add-customer').hidden = !can('customerEdit');
  if ($('#add-company')) $('#add-company').hidden = !can('customerEdit');
  const list = $('#customer-list');
  if (!list) return;
  ['customers', 'companies'].forEach(name => {
    $(`#${name}-view`).ariaBusy = String(Boolean(view.loading));
    $(`#${name}-error`).hidden = !view.error;
    $(`#${name}-error`).textContent = view.error;
  });
  if (!view.loaded) {
    list.replaceChildren();
    $('#company-list').replaceChildren();
    return;
  }
  list.replaceChildren(...view.list.map(customerCard));
  renderCompanies();
}

function companyChip(company) {
  const chip = node('li', 'company-chip');
  chip.append(node('strong', '', company.id), node('span', '', company.name));
  return chip;
}

// Раздел «Компании»: строка на компанию — префикс, название, заказчик и «Изменить».
function renderCompanies() {
  const rows = companyRows(view.list, view.orphans);
  const items = rows.map(company => {
    const row = node('li', 'company-row');
    const customer = node('span', 'company-customer', company.customerName || 'Без заказчика');
    if (!company.customerName) customer.dataset.state = 'missing';
    row.append(node('strong', 'company-prefix', company.id), node('span', 'company-title', company.name), customer);
    if (can('customerEdit')) row.append(button('Изменить', 'text-button company-edit', `Изменить компанию ${company.name}`, () => openCompanyForm(company)));
    return row;
  });
  if (!items.length) items.push(node('li', 'company-empty', 'Компаний пока нет.'));
  $('#company-list').replaceChildren(...items);
}

function customerCard(customer) {
  const card = node('li', 'customer-card');
  const head = node('div', 'customer-head');
  const title = node('h2', 'customer-name', customer.name);
  const number = node('span', 'customer-number', `№ ${customer.id}`);
  const status = node('span', 'customer-password', passwordText(customer));
  status.dataset.state = customer.hasPassword ? 'ok' : 'missing';
  head.append(title, number, status);

  const companies = node('ul', 'company-chips');
  companies.setAttribute('aria-label', `Компании заказчика ${customer.name}`);
  // Компании меняются в окне «Изменить»; новые компании создаются в разделе «Компании».
  if (customer.companies.length) companies.append(...customer.companies.map(companyChip));
  else companies.append(node('li', 'company-empty', 'Компаний нет: заказчик не увидит ни одного артикула.'));

  const actions = node('div', 'customer-actions');
  if (can('customerPasswords')) actions.append(button(customer.hasPassword ? 'Сменить пароль' : 'Задать пароль', 'secondary-button', `Пароль заказчика ${customer.name}`, () => openPasswordForm(customer)));
  if (can('customerEdit')) actions.append(button('Изменить', 'text-button', `Изменить заказчика ${customer.name}`, () => openCustomerForm(customer)));
  card.append(head, companies, actions);
  return card;
}

// ───── Окна ─────

function showError(id, text) {
  $(id).textContent = text;
  $(id).hidden = !text;
}

function setBusy(submit, busy, idle) {
  const element = $(submit);
  element.disabled = busy;
  element.ariaBusy = String(busy);
  element.querySelector('[data-label]').textContent = busy ? 'Сохраняем…' : idle;
}

function openCustomerForm(customer = null) {
  dialogTarget = customer;
  const form = $('#customer-form');
  form.reset();
  $('#customer-form-title').textContent = customer ? `Заказчик № ${customer.id}` : 'Новый заказчик';
  form.elements.name.value = customer?.name ?? '';
  // Все компании листа в выпадающем списке: отмечены компании этого заказчика, у чужих подписан их заказчик.
  const options = companyRows(view.list, view.orphans).map(company => {
    const mine = Boolean(customer) && company.customer === customer.id;
    const label = node('label');
    const box = node('input');
    box.type = 'checkbox';
    box.name = 'companies';
    box.value = company.id;
    box.checked = mine;
    const owner = node('small', '', mine ? '' : company.customerName ? `у «${company.customerName}»` : 'без заказчика');
    if (!mine && company.customerName) owner.dataset.state = 'other';
    label.append(box, node('span', '', `${company.id} · ${company.name}`), owner);
    return label;
  });
  if (!options.length) options.push(node('p', 'company-empty', 'Компаний пока нет: добавьте их в разделе «Компании».'));
  $('#customer-companies').replaceChildren(...options);
  $('#customer-company-select').open = false;
  renderCompanySummary();
  showError('#customer-form-error', '');
  $('#customer-dialog').showModal();
  form.elements.name.focus();
}

// Строка выбора компаний: префиксы выбранных через запятую или «не выбраны».
function renderCompanySummary() {
  const chosen = [...document.querySelectorAll('#customer-companies input:checked')].map(box => box.value);
  $('#customer-companies-summary').textContent = chosen.length ? chosen.join(', ') : 'не выбраны';
}

function openPasswordForm(customer) {
  dialogTarget = customer;
  const form = $('#password-form');
  form.reset();
  showPassword(false);
  $('#password-form-title').textContent = `Пароль: ${customer.name}`;
  showError('#password-form-error', '');
  $('#password-dialog').showModal();
  form.elements.newPassword.focus();
}

function showPassword(shown) {
  $('#customer-password').type = shown ? 'text' : 'password';
  $('#toggle-customer-password').setAttribute('aria-pressed', String(shown));
  $('#toggle-customer-password').setAttribute('aria-label', shown ? 'Скрыть пароль' : 'Показать пароль');
}

// company — { id?, name?, customer }: с id — правка (меняется только заказчик), без — новая компания.
function openCompanyForm(company) {
  dialogTarget = company;
  const editing = Boolean(company.id);
  const form = $('#company-form');
  form.reset();
  $('#company-form-title').textContent = editing ? `Компания ${company.id}` : 'Новая компания';
  form.elements.prefix.value = company.id ?? '';
  form.elements.name.value = company.name ?? '';
  form.elements.prefix.readOnly = editing;
  const options = [new Option('Выберите заказчика', ''), ...view.list.map(item => new Option(item.name, item.id))];
  form.elements.customer.replaceChildren(...options);
  // Новая компания при единственном заказчике — сразу он.
  const preset = company.customer ?? (view.list.length === 1 ? view.list[0].id : '');
  form.elements.customer.value = view.list.some(item => item.id === preset) ? preset : '';
  showError('#company-form-error', '');
  $('#company-dialog').showModal();
  (editing ? form.elements.name : form.elements.prefix).focus();
}

async function submit({ event, dialog, submitId, idle, errorId, problem, request, done }) {
  event.preventDefault();
  const text = problem();
  showError(errorId, text);
  if (text) return;
  setBusy(submitId, true, idle);
  try {
    const reply = await request();
    $(dialog).close();
    toast(done(reply));
    await loadCustomers({ force: true });
    refreshCatalog?.();
  } catch (error) {
    showError(errorId, adminErrorText(error, 'Не сохранилось'));
  } finally {
    setBusy(submitId, false, idle);
  }
}

export function initCustomers({ onCatalogChange } = {}) {
  refreshCatalog = onCatalogChange;
  $('#add-customer').addEventListener('click', () => openCustomerForm());
  $('#add-company').addEventListener('click', () => openCompanyForm({}));
  // Выбор компаний: строка обновляется на каждую галочку; список закрывается кликом мимо и по Esc,
  // причём Esc закрывает только список, а не всё окно.
  $('#customer-companies').addEventListener('change', renderCompanySummary);
  $('#customer-dialog').addEventListener('click', event => {
    const select = $('#customer-company-select');
    if (select.open && !select.contains(event.target)) select.open = false;
  });
  $('#customer-company-select').addEventListener('keydown', event => {
    if (event.key !== 'Escape' || !$('#customer-company-select').open) return;
    event.preventDefault();
    event.stopPropagation();
    $('#customer-company-select').open = false;
    $('#customer-company-select summary').focus();
  });

  $('#customer-form').addEventListener('submit', event => {
    const name = $('#customer-form').elements.name.value.trim();
    const editing = dialogTarget;
    const companies = [...document.querySelectorAll('#customer-companies input[name=companies]:checked')].map(box => box.value);
    submit({
      event, dialog: '#customer-dialog', submitId: '#customer-submit', idle: 'Сохранить', errorId: '#customer-form-error',
      problem: () => (name ? '' : 'Укажите название заказчика'),
      request: () => saveCustomerRequest(editing ? { id: editing.id, name, companies } : { name, companies }),
      done: reply => (editing ? `Заказчик ${name} сохранён.` : `Заказчик ${name} добавлен, № ${reply.id}. Задайте ему пароль.`)
    });
  });

  $('#password-form').addEventListener('submit', event => {
    const value = $('#customer-password').value;
    const customer = dialogTarget;
    submit({
      event, dialog: '#password-dialog', submitId: '#password-submit', idle: 'Задать пароль', errorId: '#password-form-error',
      problem: () => passwordProblem(value),
      request: () => setCustomerPasswordRequest({ id: customer.id, newPassword: value }),
      done: () => `Пароль заказчика ${customer.name} задан. Старый больше не работает.`
    });
  });
  $('#toggle-customer-password').addEventListener('click', () => {
    showPassword($('#customer-password').type === 'password');
    $('#customer-password').focus();
  });

  $('#company-form').addEventListener('submit', event => {
    const form = $('#company-form');
    const editing = Boolean(dialogTarget?.id);
    const fields = { prefix: editing ? dialogTarget.id : normalPrefix(form.elements.prefix.value), name: form.elements.name.value.trim(), customer: form.elements.customer.value };
    submit({
      event, dialog: '#company-dialog', submitId: '#company-submit', idle: 'Сохранить', errorId: '#company-form-error',
      problem: () => companyProblem(fields, editing, companyRows(view.list, view.orphans)),
      request: () => saveCompanyRequest({ ...fields, editing }),
      done: () => (editing ? `Компания ${fields.prefix} «${fields.name}» сохранена.` : `Компания ${fields.prefix} «${fields.name}» добавлена.`)
    });
  });

  document.querySelectorAll('.customer-dialog [data-close]').forEach(element => element.addEventListener('click', () => $(`#${element.dataset.close}`).close()));
  ['customer', 'password', 'company'].forEach(name => {
    $(`#close-${name}-dialog`).addEventListener('click', () => $(`#${name}-dialog`).close());
    $(`#${name}-dialog`).addEventListener('cancel', event => {
      if ($(`#${name}-submit`).disabled) event.preventDefault();
    });
  });
}

export function forgetCustomers() {
  view.list = [];
  view.orphans = [];
  view.loaded = false;
  view.error = '';
  renderCustomers();
}
