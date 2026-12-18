// Раздел «Доступы»: роли и их разрешения (лист «Доступы») и пользователи с ролями.
// Пользователь — системный заказчик: строка на листе «Заказчики» с «Системный» = да и своей ролью, без компаний.
// Флажки меняются на странице, на лист попадают по «Сохранить» — всей таблицей сразу.
// «Админ» и «Заказчик» убрать нельзя; у «Админа» нельзя снять «Управлять ролями, доступами и пользователями».
import { $ } from './format.js';
import { TRASH_ICON, adminErrorText, can, postAction } from './admin.js';
import { confirmAction } from './confirm.js';
import { toast } from './toast.js';

export const accessRequest = () => postAction('access', {}, 30000);
export const saveAccessRequest = roles => postAction('saveAccess', { roles }, 60000);
export const saveUserRequest = fields => postAction('saveUser', fields, 30000);
export const deleteUserRequest = id => postAction('deleteUser', { id }, 30000);

export const ADMIN_ROLE = 'Админ';
export const CUSTOMER_ROLE = 'Заказчик';
const LOCKED = { role: ADMIN_ROLE, key: 'access' };

const view = { data: null, draft: null, loaded: false, loading: null, error: '', saving: false };
let editingUser = null;

const roleKey = name => String(name ?? '').trim().toLocaleLowerCase('ru-RU').replace(/ё/g, 'е');

// Черновик флажков: { роль: Set(коды) } в порядке ролей.
export function draftFrom(data) {
  return data.roles.map(role => ({
    name: role.name,
    fixed: role.fixed,
    // Права «Заказчика» постоянные (решение от 18.12.2026): флажки только показываются.
    locked: Boolean(role.locked) || role.name === CUSTOMER_ROLE,
    users: role.users,
    permissions: new Set(data.grants[role.name] ?? [])
  }));
}

// Черновик отличается от сохранённого.
export function draftChanged(draft, data) {
  if (!draft || !data) return false;
  if (draft.length !== data.roles.length) return true;
  return draft.some((role, index) => {
    if (role.name !== data.roles[index].name) return true;
    const saved = new Set(data.grants[role.name] ?? []);
    return saved.size !== role.permissions.size || [...saved].some(key => !role.permissions.has(key));
  });
}

// Ошибка названия новой роли или ''.
export function roleNameProblem(name, draft) {
  const clean = String(name ?? '').trim();
  if (!clean) return 'Введите название роли';
  if (clean.length > 40) return 'Название — не длиннее 40 знаков';
  if (draft.some(role => roleKey(role.name) === roleKey(clean))) return `Роль «${clean}» уже есть`;
  return '';
}

function node(tag, className, text) {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (text !== undefined && text !== null && text !== '') element.textContent = text;
  return element;
}

export async function loadAccess({ force = false } = {}) {
  if (!can('access') || location.hash !== '#access') return;
  if (view.loading) return view.loading;
  if (view.loaded && !force) {
    renderAccess();
    return;
  }
  view.error = '';
  view.loading = (async () => {
    await Promise.resolve();
    try {
      apply(await accessRequest());
    } catch (error) {
      console.warn('Доступы не загружены:', error);
      view.error = error?.code === 'UNKNOWN_ACTION'
        ? 'Сервер пока не знает доступов: нужно обновить развёртывание Apps Script'
        : adminErrorText(error, 'Доступы не загрузились');
    } finally {
      view.loading = null;
      renderAccess();
    }
  })();
  renderAccess();
  return view.loading;
}

function apply(payload) {
  view.data = { permissions: payload.permissions ?? [], roles: payload.roles ?? [], grants: payload.grants ?? {}, users: payload.users ?? [] };
  view.draft = draftFrom(view.data);
  view.loaded = true;
}

export function renderAccess() {
  const table = $('#access-table');
  if (!table) return;
  $('#access-view').ariaBusy = String(Boolean(view.loading));
  $('#access-error').hidden = !view.error;
  $('#access-error').textContent = view.error;
  $('#access-roles').hidden = !view.loaded;
  $('#access-users-section').hidden = !view.loaded;
  if (!view.loaded) {
    table.replaceChildren();
    return;
  }
  renderTable(table);
  $('#access-save').hidden = !draftChanged(view.draft, view.data);
  renderUsers();
}

function renderTable(table) {
  const head = node('thead');
  const headRow = node('tr');
  headRow.append(node('th', 'access-permission-head', 'Разрешение'));
  view.draft.forEach((role, index) => {
    const th = node('th', 'access-role-head');
    th.scope = 'col';
    th.append(node('span', 'access-role-name', role.name));
    const count = role.name === CUSTOMER_ROLE ? `заказчиков: ${role.users ?? 0}` : `пользователей: ${role.users ?? 0}`;
    th.append(node('small', '', role.users === undefined ? 'новая' : count));
    if (role.locked) th.append(node('small', 'access-role-locked', 'права постоянные'));
    if (!role.fixed) {
      const remove = node('button', 'article-delete access-role-delete');
      remove.type = 'button';
      remove.innerHTML = TRASH_ICON;
      remove.title = role.users ? 'У роли есть пользователи: сначала смените им роль' : `Убрать роль «${role.name}»`;
      remove.setAttribute('aria-label', `Убрать роль ${role.name}`);
      remove.disabled = Boolean(role.users);
      remove.addEventListener('click', () => removeRole(index));
      th.append(remove);
    }
    headRow.append(th);
  });
  head.append(headRow);

  const body = node('tbody');
  let group = '';
  view.data.permissions.forEach(permission => {
    if (permission.group !== group) {
      group = permission.group;
      const groupRow = node('tr', 'access-group');
      const cell = node('th', '', group);
      cell.colSpan = view.draft.length + 1;
      cell.scope = 'colgroup';
      groupRow.append(cell);
      body.append(groupRow);
    }
    const row = node('tr');
    const title = node('th', 'access-permission', permission.title);
    title.scope = 'row';
    row.append(title);
    view.draft.forEach(role => {
      const cell = node('td', 'access-cell');
      const box = node('input');
      box.type = 'checkbox';
      box.checked = role.permissions.has(permission.key);
      box.setAttribute('aria-label', `${role.name}: ${permission.title}`);
      const locked = role.name === LOCKED.role && permission.key === LOCKED.key;
      box.disabled = locked || role.locked || view.saving;
      if (locked) box.title = 'У админа это разрешение снять нельзя: иначе никто не вернёт доступы';
      else if (role.locked) box.title = 'Права заказчика постоянные: считать и отправлять заявки и видеть свои заявки';
      box.addEventListener('change', () => {
        if (box.checked) role.permissions.add(permission.key);
        else role.permissions.delete(permission.key);
        $('#access-save').hidden = !draftChanged(view.draft, view.data);
      });
      cell.append(box);
      row.append(cell);
    });
    body.append(row);
  });
  table.replaceChildren(head, body);
}

function removeRole(index) {
  view.draft.splice(index, 1);
  renderAccess();
}

function addRole(event) {
  event.preventDefault();
  const input = event.target.elements.role;
  const problem = roleNameProblem(input.value, view.draft);
  if (problem) {
    toast(problem);
    input.focus();
    return;
  }
  view.draft.push({ name: input.value.trim(), fixed: false, users: undefined, permissions: new Set() });
  input.value = '';
  renderAccess();
}

function setBusy(id, busy) {
  const button = $(id);
  button.disabled = busy;
  button.ariaBusy = String(busy);
  button.querySelector('[data-label]').textContent = busy ? 'Сохраняем…' : 'Сохранить';
}

async function saveDraft() {
  view.saving = true;
  setBusy('#access-submit', true);
  try {
    apply(await saveAccessRequest(view.draft.map(role => ({ name: role.name, permissions: [...role.permissions] }))));
    toast('Доступы сохранены. Роль получит новые разрешения при следующей загрузке сайта.');
  } catch (error) {
    toast(adminErrorText(error, 'Доступы не сохранены'), { persist: true });
  } finally {
    view.saving = false;
    setBusy('#access-submit', false);
    renderAccess();
  }
}

// ───── Пользователи ─────
function renderUsers() {
  const list = $('#access-users');
  if (!view.data.users.length) {
    list.replaceChildren(node('li', 'company-empty', 'Пользователей пока нет. Заказчики — в разделе «Заказчики».'));
    return;
  }
  list.replaceChildren(...view.data.users.map(user => {
    const row = node('li', 'company-row access-user');
    row.append(node('strong', '', user.name), node('span', 'company-customer', user.role));
    const status = node('span', 'company-customer', user.hasPassword ? 'Пароль задан' : 'Пароль не задан');
    if (!user.hasPassword) status.dataset.state = 'missing';
    row.append(status);
    const actions = node('span', 'access-user-actions');
    const edit = node('button', 'text-button', 'Изменить');
    edit.type = 'button';
    edit.setAttribute('aria-label', `Изменить пользователя ${user.name}`);
    edit.addEventListener('click', () => openUserForm(user));
    const remove = node('button', 'article-delete');
    remove.type = 'button';
    remove.innerHTML = TRASH_ICON;
    remove.title = 'Удалить пользователя';
    remove.setAttribute('aria-label', `Удалить пользователя ${user.name}`);
    remove.addEventListener('click', () => deleteUser(user, remove));
    actions.append(edit, remove);
    row.append(actions);
    return row;
  }));
}

// Глазок у пароля: показать или скрыть набранное. Окно открывается со скрытым паролем.
function showUserPassword(shown) {
  $('#user-password').type = shown ? 'text' : 'password';
  $('#toggle-user-password').setAttribute('aria-pressed', String(shown));
  $('#toggle-user-password').setAttribute('aria-label', shown ? 'Скрыть пароль' : 'Показать пароль');
}

function openUserForm(user = null) {
  editingUser = user;
  const form = $('#user-form');
  form.reset();
  $('#user-form-title').textContent = user ? `Пользователь ${user.name}` : 'Новый пользователь';
  form.elements.name.value = user?.name ?? '';
  const roles = view.data.roles.map(role => role.name).filter(name => name !== CUSTOMER_ROLE);
  form.elements.role.replaceChildren(...roles.map(name => new Option(name, name)));
  form.elements.role.value = user?.role ?? (roles.includes('Дизайнер') ? 'Дизайнер' : roles[0]);
  form.elements.newPassword.required = !user;
  form.elements.newPassword.placeholder = user ? 'Оставьте пустым — пароль не изменится' : '';
  // Пароль обязателен только у нового пользователя.
  $('#user-password-required').hidden = Boolean(user);
  $('#user-form-error').hidden = true;
  showUserPassword(false);
  setBusy('#user-submit', false);
  $('#user-dialog').showModal();
  form.elements.name.focus();
}

async function submitUser(event) {
  event.preventDefault();
  const form = event.target;
  const error = $('#user-form-error');
  const name = form.elements.name.value.trim();
  const password = form.elements.newPassword.value;
  const problem = !name ? 'Укажите имя' : !editingUser && !password ? 'Задайте пароль' : password && password.length < 8 ? 'Пароль — не короче 8 знаков' : '';
  if (problem) {
    error.textContent = problem;
    error.hidden = false;
    return;
  }
  setBusy('#user-submit', true);
  try {
    apply(await saveUserRequest({ id: editingUser?.id ?? '', name, role: form.elements.role.value, newPassword: password }));
    $('#user-dialog').close();
    toast(editingUser ? `Пользователь ${name} сохранён.` : `Пользователь ${name} добавлен.`);
    renderAccess();
  } catch (reason) {
    error.textContent = adminErrorText(reason, 'Пользователь не сохранён');
    error.hidden = false;
  } finally {
    setBusy('#user-submit', false);
  }
}

async function deleteUser(user, button) {
  const ok = await confirmAction({
    title: `Удалить пользователя ${user.name}?`,
    message: `Его строка (№ ${user.id}) исчезнет с листа «Заказчики», пароль сразу перестанет работать. Отменить нельзя: вернуть можно, только добавив заново с новым паролем.`,
    confirmLabel: 'Удалить'
  });
  if (!ok) return;
  button.disabled = true;
  try {
    apply(await deleteUserRequest(user.id));
    toast(`Пользователь ${user.name} удалён.`);
    renderAccess();
  } catch (error) {
    toast(adminErrorText(error, 'Пользователь не удалён'), { persist: true });
    button.disabled = false;
  }
}

export function initAccess() {
  $('#access-add-role').addEventListener('submit', addRole);
  $('#access-submit').addEventListener('click', saveDraft);
  $('#access-reset').addEventListener('click', () => {
    view.draft = draftFrom(view.data);
    renderAccess();
  });
  $('#add-user').addEventListener('click', () => openUserForm());
  $('#user-form').addEventListener('submit', submitUser);
  $('#close-user-dialog').addEventListener('click', () => $('#user-dialog').close());
  $('#toggle-user-password').addEventListener('click', () => {
    showUserPassword($('#user-password').type === 'password');
    $('#user-password').focus();
  });
}

export function forgetAccess() {
  view.data = null;
  view.draft = null;
  view.loaded = false;
  view.error = '';
  if ($('#user-dialog')?.open) $('#user-dialog').close();
  renderAccess();
}
