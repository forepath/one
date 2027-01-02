import { TestBed } from '@angular/core/testing';

import { createFrameTest } from '../../testing/frame.testing';

import { NavigationStore } from './navigation.store';

describe('NavigationStore', () => {
  const create = (signInType?: string) => {
    const test = createFrameTest({ signInType });

    TestBed.configureTestingModule({ providers: [NavigationStore] });

    return { ...test, navigation: TestBed.inject(NavigationStore) };
  };
  const paths = (items: readonly { routerLink: string[] }[]) => items.map(({ routerLink }) => routerLink[0]);

  it('shows customers their pages only', () => {
    const { navigation } = create();

    expect(navigation.mode()).toBe('user');
    expect(navigation.home()).toEqual(['/dashboard']);
    expect(paths(navigation.customerItems())).toEqual(['/dashboard', '/offers']);
    expect(navigation.searchEntries().map(({ item, group }) => [item.label, group])).toEqual([
      ['/dashboard', undefined],
      ['/offers', undefined],
      ['/old', undefined],
      ['/addons/samples', 'Modules'],
      ['/settings/security', 'Account'],
      ['/cloud-accounts', 'Account'],
    ]);
  });

  it('follows the open page and the role', () => {
    const { navigation, mayAdministrate$, openPage } = create();

    mayAdministrate$.next(true);
    openPage('/administration/overview');
    expect(navigation.mode()).toBe('admin');
    expect(paths(navigation.accountItems())).toEqual(['/settings/security']);
    expect(navigation.searchEntries().map(({ item }) => item.label)).toContain('/administration/extensions/samples');

    openPage('/settings/security?setup=1');
    expect(navigation.mode()).toBe('admin');
    expect(navigation.isAccountPageOpen()).toBe(true);

    mayAdministrate$.next(false);
    expect(navigation.mode()).toBe('user');
  });

  it('opens the home page of the other mode', () => {
    const { navigation, router } = create();

    navigation.openMode('user');
    expect(router.navigate).not.toHaveBeenCalled();

    navigation.openMode('admin');
    expect(router.navigate).toHaveBeenCalledWith(['/administration/overview']);
  });

  it('offers no security page without a password', () => {
    expect(paths(create('oidc').navigation.accountItems())).toEqual(['/cloud-accounts']);
  });
});
