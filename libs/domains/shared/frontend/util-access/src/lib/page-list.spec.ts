import type { Routes } from '@angular/router';

import { describePages } from './page-list';

class PageComponent {}
const authGuard = (): boolean => true;
const adminGuard = (): boolean => true;
const configured = (): (() => boolean) => () => true;

describe('describePages', () => {
  it('lists every page with its own guards and those of its parents', async () => {
    const routes: Routes = [
      { path: 'login', component: PageComponent },
      {
        path: 'admin',
        canActivate: [authGuard],
        canActivateChild: [adminGuard],
        children: [
          { path: '', pathMatch: 'full', redirectTo: 'users' },
          { path: 'users', canActivate: [authGuard], loadComponent: () => Promise.resolve(PageComponent) },
          { path: 'home', canActivate: [configured()], component: PageComponent },
        ],
      },
      { path: 'addons', loadChildren: () => Promise.resolve([{ path: ':key', component: PageComponent }]) },
      { path: 'more', loadChildren: () => Promise.resolve({ default: [{ path: 'page', component: PageComponent }] }) },
      { path: '**', redirectTo: () => '' },
    ];

    expect(await describePages(routes)).toEqual([
      '/**: open -> /…',
      '/addons/:key: open',
      '/admin/home: authGuard + adminGuard + configured guard',
      '/admin/users: authGuard + adminGuard',
      '/admin: authGuard + adminGuard -> /users',
      '/login: open',
      '/more/page: open',
    ]);
  });

  it('loads lazy pages inside what the caller gives', async () => {
    const run = jest.fn((load: () => unknown) => load()) as jest.Mock & (<T>(load: () => T) => T);
    const loadChildren = () => Promise.resolve([{ path: 'page', component: PageComponent }]);

    expect(await describePages([{ path: 'more', loadChildren }], run)).toEqual(['/more/page: open']);
    expect(run).toHaveBeenCalled();
  });
});
