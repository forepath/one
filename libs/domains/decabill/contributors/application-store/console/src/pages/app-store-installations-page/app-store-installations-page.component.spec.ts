import { of } from 'rxjs';

import { api, navigate, render, setup } from '../../testing/application-store-views.testing';
import { installation } from '../../testing/application-store.testing';

import { AppStoreInstallationsPageComponent } from './app-store-installations-page.component';

const INSTALLATION = installation({ swarm: null, subscriptionId: 'sub-1', itemId: 'item-1' });

describe('AppStoreInstallationsPageComponent', () => {
  function open(adminMode: boolean) {
    setup([], adminMode);
    api['installations'].mockReturnValue(of([INSTALLATION]));

    return render(AppStoreInstallationsPageComponent);
  }

  it('customers: own installations, no customer filter', () => {
    const { fixture, el } = open(false);

    fixture.componentInstance.filtersOpen.set(true);
    fixture.detectChanges();
    expect(el.querySelector('[data-testid="app-store-installations-filter"]')).toBeNull();

    expect(api['installations']).toHaveBeenCalledWith(false, null);
    expect(fixture.componentInstance.rows()).toEqual([INSTALLATION]);
    expect(fixture.componentInstance.t.title).toBe('My applications');
  });

  it('opens the applications of the swarm for installations in one', () => {
    const { fixture } = open(false);
    const page = fixture.componentInstance;

    page.openService({
      ...INSTALLATION,
      swarm: { id: 'swarm-1', name: 'production', stackId: null, openVolumes: 0, uncheckedServers: [] },
    });
    expect(navigate).toHaveBeenCalledWith(['/addons', 'swarms', 'swarm-1'], { queryParams: { tab: 'applications' } });
    page.openService(INSTALLATION);
    expect(navigate).toHaveBeenLastCalledWith([
      '/',
      'subscriptions',
      'sub-1',
      'services',
      'item-1',
      'application-store',
    ]);
  });

  it('admins: customer filter in the table filter panel (apply and reset)', () => {
    const { fixture, el } = open(true);
    const page = fixture.componentInstance;

    page.filtersOpen.set(true);
    fixture.detectChanges();
    expect(el.querySelector('[data-testid="app-store-installations-filter"]')).not.toBeNull();

    expect(page.t.adminTitle).toBe('Applications');
    expect(api['installations']).toHaveBeenLastCalledWith(true, '');

    page.userFilterDraft = 'user-1';
    page.applyFilters();

    expect(api['installations']).toHaveBeenLastCalledWith(true, 'user-1');
    expect(page.userFilter()).toBe('user-1');
    expect(page.filtersOpen()).toBe(false);

    page.clearFilters();

    expect(api['installations']).toHaveBeenLastCalledWith(true, '');

    // Picking a customer in the drawer filters at once.
    page.onCustomerPicked('user-2');

    expect(api['installations']).toHaveBeenLastCalledWith(true, 'user-2');
    expect(page.userFilter()).toBe('user-2');
  });
});
