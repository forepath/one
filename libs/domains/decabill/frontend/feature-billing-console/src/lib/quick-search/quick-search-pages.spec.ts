import '@angular/localize/init';

import type { Route } from '@angular/router';

import { customerNavItems } from '../container/customer-nav';

import { quickSearchPageTexts } from './quick-search-page-texts';
import { buildQuickSearchPages, collectRoutePages, searchPages, type QuickSearchNavEntry } from './quick-search-pages';

class Page {}

const open = () => true;
const closed = () => false;
const titleOf = (route: Route) => (typeof route.title === 'string' ? route.title : null);
const routes: Route[] = [
  {
    path: '',
    children: [
      { path: 'login', component: Page, title: 'Login' },
      {
        path: 'orders',
        canActivate: [open],
        children: [
          { path: '', pathMatch: 'full', redirectTo: 'subscriptions' },
          { path: 'subscriptions', component: Page, title: 'Orders' },
          { path: 'articles', component: Page, title: 'Orders' },
          { path: ':id', component: Page, title: 'Order' },
        ],
      },
      {
        path: 'administration',
        children: [
          {
            path: 'accounting',
            canActivate: [open],
            children: [
              { path: '', component: Page, title: 'Accounting' },
              { path: 'journal', component: Page, title: 'Journal' },
              { path: 'vat-returns', canActivate: [closed], component: Page, title: 'VAT returns' },
            ],
          },
          { path: 'secret', component: Page, title: 'Secret page' },
        ],
      },
      { path: '**', redirectTo: '' },
    ],
  },
];
const entry = (path: string, label: string, group?: string, extra = {}): QuickSearchNavEntry => ({
  item: { routerLink: [path], activePaths: [path], icon: 'bi-box', label, title: label, ...extra },
  group,
});

describe('quick search pages', () => {
  const routePages = collectRoutePages(routes, new Set([open]), titleOf);
  const accounting = entry('/administration/accounting', 'Accounting', 'Finance');
  const build = (entries: QuickSearchNavEntry[]) => buildQuickSearchPages(entries, routePages, quickSearchPageTexts());

  it('collects pages with a fixed address and leaves out what a guard may close', () => {
    expect(routePages.map(({ path }) => path)).toEqual([
      '/login',
      '/orders/subscriptions',
      '/orders/articles',
      '/administration/accounting',
      '/administration/accounting/journal',
      '/administration/secret',
    ]);
  });

  it('offers navigation entries and the pages below them, nothing else', () => {
    const pages = build([entry('/orders', 'Orders'), accounting]);

    expect(pages.map(({ path, label, hint, area }) => [path, label, hint, area])).toEqual([
      ['/orders', 'Orders', null, 'user'],
      ['/administration/accounting', 'Accounting', 'Finance', 'admin'],
      ['/orders/articles', 'Goods', 'Orders', 'user'],
      ['/administration/accounting/journal', 'Journal', 'Accounting', 'admin'],
    ]);
  });

  it('knows no administration page without its navigation entry', () => {
    const pages = build(customerNavItems().map((item) => ({ item })));

    expect(pages.some(({ path }) => path.startsWith('/administration'))).toBe(false);
  });

  it('finds the page of an add-on without a text of its own', () => {
    const pages = build([entry('/addons/alerts', 'Alerts', 'Modules')]);

    expect(searchPages(pages, 'module aler', 'user', 5).map(({ path }) => path)).toEqual(['/addons/alerts']);
  });

  it('finds other words, ignores case and accents, and wants every word', () => {
    const pages = build([...customerNavItems().map((item) => ({ item })), entry('/x', 'Übersicht Größe')]);
    const find = (query: string) => searchPages(pages, query, 'user', 5).map(({ path }) => path);

    expect(find('Credit NOTE')).toEqual(['/invoices']);
    expect(find('ubersicht grosse')).toEqual(['/x']);
    expect(find('credit nonsense')).toEqual([]);
    expect(find('   ')).toEqual([]);
  });

  it('puts names first, then the shown mode, and keeps the limit', () => {
    const pages = build([
      entry('/projects', 'Projects'),
      entry('/administration/projects', 'Projects', 'Operations'),
      entry('/other', 'Other', 'Projects'),
    ]);
    const find = (mode: 'user' | 'admin', limit = 5) => searchPages(pages, 'proj', mode, limit).map(({ path }) => path);

    expect(find('admin')).toEqual(['/administration/projects', '/projects', '/other']);
    expect(find('user')).toEqual(['/projects', '/administration/projects', '/other']);
    expect(find('user', 1)).toEqual(['/projects']);
  });
});
