import { demoCatalog } from '../calculator/calculator-data';

interface DemoCustomer {
  readonly id: number;
  readonly name: string;
  readonly companyIds: readonly string[];
}

export const demoCustomers: readonly DemoCustomer[] = [
  { id: 1, name: 'Демо-заказчик А', companyIds: ['demo_a'] },
  { id: 2, name: 'Демо-заказчик Б', companyIds: ['demo_b'] },
  { id: 3, name: 'Демо-заказчик без компаний', companyIds: [] },
];

export const customerDirectory = demoCustomers.map((customer) => ({
  ...customer,
  companies: demoCatalog.companies.filter(({ id }) => customer.companyIds.includes(id)),
}));

export const companyDirectory = demoCatalog.companies.map((company) => ({
  ...company,
  customer: demoCustomers.find(({ companyIds }) => companyIds.includes(company.id)),
  articleCount: demoCatalog.articles.filter(({ companyId }) => companyId === company.id).length,
}));
