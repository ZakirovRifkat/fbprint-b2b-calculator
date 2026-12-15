import { inject } from '@angular/core';
import { ResolveFn, Route, Router, Routes } from '@angular/router';
import { map, timer } from 'rxjs';
import { CalculatorApi } from './features/calculator/calculator-api';

// В демо можно задержать готовность маршрута, чтобы проверить общую заготовку.
const previewLoading: ResolveFn<boolean> = (route) =>
  route.queryParamMap.get('loading') === '1' ? timer(3000).pipe(map(() => true)) : true;

const management = [
  {
    path: 'articles',
    label: 'Артикулы',
    loadComponent: () =>
      import('./features/articles/articles-page').then((page) => page.ArticlesPage),
  },
  {
    path: 'categories',
    label: 'Категории',
    loadComponent: () =>
      import('./features/categories/categories-page').then((page) => page.CategoriesPage),
  },
  {
    path: 'customers',
    label: 'Заказчики',
    loadComponent: () =>
      import('./features/customers/customers-page').then((page) => page.CustomersPage),
  },
  {
    path: 'companies',
    label: 'Компании',
    loadComponent: () =>
      import('./features/companies/companies-page').then((page) => page.CompaniesPage),
  },
  {
    path: 'layouts',
    label: 'Макеты',
    loadComponent: () => import('./features/layouts/layouts-page').then((page) => page.LayoutsPage),
  },
  {
    path: 'access',
    label: 'Доступы',
    loadComponent: () => import('./features/access/access-page').then((page) => page.AccessPage),
  },
  {
    path: 'tech',
    label: 'Техтаблица',
    loadComponent: () => import('./features/tech/tech-page').then((page) => page.TechPage),
  },
] satisfies { path: string; label: string; loadComponent: NonNullable<Route['loadComponent']> }[];

export const managementLinks = management.map(({ path, label }) => ({
  href: '/admin/' + path,
  label,
}));

export const routes: Routes = [
  {
    path: '',
    pathMatch: 'full',
    canMatch: [
      () => {
        const router = inject(Router);
        const fragment = router.currentNavigation()?.initialUrl.fragment;
        if (fragment === 'orders') return router.parseUrl('/orders');
        if (fragment === 'calc') return router.parseUrl('/');
        const legacyPage = management.find(({ path }) => path === fragment);
        if (legacyPage) return router.parseUrl('/admin/' + legacyPage.path);
        return true;
      },
    ],
    resolve: { previewLoading },
    runGuardsAndResolvers: 'paramsOrQueryParamsChange',
    title: 'Расчёт стоимости — FB Print',
    loadComponent: () =>
      import('./features/calculator/calculator-page').then((module) => module.CalculatorPage),
  },
  {
    path: 'orders',
    resolve: { previewLoading },
    runGuardsAndResolvers: 'paramsOrQueryParamsChange',
    title: 'Заявки — FB Print',
    loadComponent: () =>
      import('./features/orders/orders-page').then((module) => module.OrdersPage),
  },
  {
    path: 'admin',
    canMatch: [() => !inject(CalculatorApi).url || inject(Router).parseUrl('/')],
    children: management.map(({ path, label, loadComponent }) => ({
      path,
      title: label + ' — FB Print',
      resolve: { previewLoading },
      runGuardsAndResolvers: 'paramsOrQueryParamsChange',
      loadComponent,
    })),
  },
  { path: '**', redirectTo: '' },
];
