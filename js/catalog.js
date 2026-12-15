// Каталог: демо-данные и проверка того, что пришло из таблицы.
import { state } from './state.js';


// Вымышленный каталог для разработки (apiUrl пуст): настоящие цены и клиенты — только в таблице.
export const demoCatalog = {
  schemaVersion: 1,
  version: 'demo',
  companies: [
    { id: 'demo_a', name: 'Демо-компания А' },
    { id: 'demo_b', name: 'Демо-компания Б' }
  ],
  categories: [
    {
      id: '1',
      size: '80х120',
      color: 'Текст с фоном',
      minimumQuantity: 4000,
      rollQuantity: 1000,
      lanes: 4,
      multiple: 4000,
      prices: { standard: 1, urgent: 1.5, emergency: 2 },
      reducedRun: { minQuantity: 1000, maxQuantity: 3999, price: 1.4 }
    },
    {
      id: '2',
      size: '60х100',
      color: 'Ч/Б',
      minimumQuantity: 6000,
      rollQuantity: 2000,
      lanes: 3,
      multiple: 6000,
      prices: { standard: 0.5, urgent: 0.75, emergency: 1 },
      reducedRun: { minQuantity: 2000, maxQuantity: 5999, price: 0.7 }
    },
    {
      id: '3',
      size: 'D80',
      color: 'Цветная',
      minimumQuantity: 5000,
      rollQuantity: 2500,
      lanes: 2,
      multiple: 2500,
      prices: { standard: 2, urgent: 3, emergency: 4 },
      reducedRun: null
    }
  ],
  articles: [
    { companyId: 'demo_a', sku: '1001', categoryId: '1', name: 'Демо-этикетка «Салат»' },
    { companyId: 'demo_a', sku: '1002', categoryId: '2', name: 'Демо-этикетка «Суп»' },
    { companyId: 'demo_a', sku: '1003', categoryId: '3', name: 'Демо-этикетка «Стикер»' },
    { companyId: 'demo_b', sku: '2001', categoryId: '1', name: 'Демо-этикетка «Сэндвич»' },
    { companyId: 'demo_b', sku: '2002', categoryId: '2', name: 'Демо-этикетка «Каша»' }
  ]
};

export const emptyCatalog = { schemaVersion: 1, version: '', companies: [], categories: [], articles: [] };

export { ensureUnique, normalizeCatalog, normalizeReducedRun, number, price, text } from './catalog-normalize.js';

export const categories = () => new Map(state.data.categories.map(item => [item.id, item]));
