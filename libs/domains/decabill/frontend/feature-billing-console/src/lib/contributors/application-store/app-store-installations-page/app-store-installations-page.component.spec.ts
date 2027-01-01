import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, provideRouter, Router } from '@angular/router';
import { AuthService } from '@forepath/identity/frontend';
import { of } from 'rxjs';

import { APP_STORE_ADMIN_ROUTE_DATA_KEY } from '../application-store.constants';
import { ApplicationStoreService } from '../application-store.service';
import type { AppInstallation } from '../application-store.types';

import { AppStoreInstallationsPageComponent } from './app-store-installations-page.component';

const INSTALLATION = {
  id: 'inst-1',
  subscriptionId: 'sub-1',
  itemId: 'item-1',
  repositoryId: 'repo-1',
  repositoryName: 'official',
  app: 'valkey',
  title: { en: 'Valkey' },
  version: '1.0.0',
  appVersion: '8',
  name: 'cache',
  project: 'as-cache',
  role: 'app',
  status: 'running',
  statusMessage: null,
  takedownReason: null,
  updateAvailable: null,
  runningCount: 1,
  containerCount: 1,
  bindings: {},
  values: {},
  outputs: [],
  pendingOperation: null,
  lastDeployedAt: null,
  createdAt: '2026-12-23T00:00:00.000Z',
} as unknown as AppInstallation;

describe('AppStoreInstallationsPageComponent', () => {
  let service: { installations: jest.Mock };

  function setup(adminMode: boolean) {
    service = { installations: jest.fn(() => of([INSTALLATION])) };
    TestBed.configureTestingModule({
      imports: [AppStoreInstallationsPageComponent],
      providers: [
        provideRouter([]),
        {
          provide: ActivatedRoute,
          useValue: { snapshot: { data: adminMode ? { [APP_STORE_ADMIN_ROUTE_DATA_KEY]: true } : {} } },
        },
        { provide: ApplicationStoreService, useValue: service },
        { provide: AuthService, useValue: { listUsers: jest.fn(() => of([])), getUser: jest.fn(() => of(null)) } },
      ],
    });

    const fixture = TestBed.createComponent(AppStoreInstallationsPageComponent);

    fixture.detectChanges();

    return { fixture, el: fixture.nativeElement as HTMLElement };
  }

  it('customers: own installations, no customer filter', () => {
    const { fixture, el } = setup(false);

    fixture.componentInstance.filtersOpen.set(true);
    fixture.detectChanges();
    expect(el.querySelector('[data-testid="app-store-installations-filter"]')).toBeNull();

    expect(service.installations).toHaveBeenCalledWith(false, null);
    expect(fixture.componentInstance.rows()).toEqual([INSTALLATION]);
    expect(fixture.componentInstance.t.title).toBe('My applications');
  });

  it('opens the applications of the swarm for installations in one', () => {
    const { fixture } = setup(false);
    const page = fixture.componentInstance;
    const navigate = jest.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);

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
    const { fixture, el } = setup(true);
    const page = fixture.componentInstance;

    page.filtersOpen.set(true);
    fixture.detectChanges();
    expect(el.querySelector('[data-testid="app-store-installations-filter"]')).not.toBeNull();

    expect(page.t.adminTitle).toBe('Applications');
    expect(service.installations).toHaveBeenLastCalledWith(true, '');

    page.userFilterDraft = 'user-1';
    page.applyFilters();

    expect(service.installations).toHaveBeenLastCalledWith(true, 'user-1');
    expect(page.userFilter()).toBe('user-1');
    expect(page.filtersOpen()).toBe(false);

    page.clearFilters();

    expect(service.installations).toHaveBeenLastCalledWith(true, '');

    // Picking a customer in the drawer filters at once.
    page.onCustomerPicked('user-2');

    expect(service.installations).toHaveBeenLastCalledWith(true, 'user-2');
    expect(page.userFilter()).toBe('user-2');
  });
});
