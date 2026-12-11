// Ссылка на раздел «Макеты» с фильтром по артикулу: #layouts?company=ГФ&sku=19685 (&add=1 — сразу «Добавить макет»).
// Отдельный модуль: им пользуются и «Артикулы», и «Макеты», без взаимного импорта.
export function layoutsLink(company, sku, { add = false } = {}) {
  const query = new URLSearchParams({ company: String(company ?? ''), sku: String(sku ?? '') });
  if (add) query.set('add', '1');
  return `#layouts?${query.toString()}`;
}

// Разбор такой ссылки: { company, sku, add } или null — адрес не «Макеты» с фильтром.
export function parseLayoutsLink(hash) {
  const match = String(hash ?? '').match(/^#layouts\?(.*)$/);
  if (!match) return null;
  const query = new URLSearchParams(match[1]);
  return { company: query.get('company') ?? '', sku: query.get('sku') ?? '', add: query.get('add') === '1' };
}
