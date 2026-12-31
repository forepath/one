import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router, provideRouter } from '@angular/router';
import { AuthService } from '@forepath/identity/frontend';
import { NotifyService } from '@forepath/shared/frontend/data-access-notification-center';
import { of } from 'rxjs';

import { InterconnectFacade } from '../state/interconnect.facade';
import { createInterconnectFacadeMock, type InterconnectFacadeMock } from '../state/interconnect.facade.mock';
import { DETAIL, LIST, NETWORK, NETWORK_ID } from '../state/interconnect.test-fixtures';

import { InterconnectNetworksPageComponent } from './interconnect-networks-page.component';

describe('InterconnectNetworksPageComponent', () => {
  let facade: InterconnectFacadeMock<jest.Mock>;
  const notify = { success: jest.fn(), error: jest.fn(), info: jest.fn(), warning: jest.fn(), result: jest.fn() };
  const auth = { getUser: jest.fn(), listUsers: jest.fn().mockReturnValue(of([])) };
  let consoleErrors: string[];
  let errorSpy: jest.SpyInstance;

  function setup(adminMode: boolean) {
    facade = createInterconnectFacadeMock(() => jest.fn());
    facade.networks$.next(LIST.items);
    facade.limits$.next(LIST.limits ?? null);
    auth.getUser.mockReturnValue(of({ id: 'user-1', email: 'owner@example.com' }));
    consoleErrors = [];
    errorSpy = jest
      .spyOn(console, 'error')
      .mockImplementation((...args: unknown[]) => consoleErrors.push(args.map(String).join(' ')));
    TestBed.configureTestingModule({
      imports: [InterconnectNetworksPageComponent],
      providers: [
        provideRouter([]),
        { provide: ActivatedRoute, useValue: { snapshot: { data: adminMode ? { interconnectAdmin: true } : {} } } },
        { provide: InterconnectFacade, useValue: facade },
        { provide: NotifyService, useValue: notify },
        { provide: AuthService, useValue: auth },
      ],
    });

    const fixture = TestBed.createComponent(InterconnectNetworksPageComponent);

    fixture.detectChanges();

    return { fixture, el: fixture.nativeElement as HTMLElement };
  }

  beforeEach(() => jest.clearAllMocks());

  afterEach(() => {
    errorSpy.mockRestore();
    expect(consoleErrors.filter((message) => /NG0\d{3}/.test(message))).toEqual([]);
  });

  const testId = (el: HTMLElement, id: string) => el.querySelector(`[data-testid="${id}"]`);

  it('lists the customer networks with create and navigates to a created network', () => {
    const { fixture, el } = setup(false);
    const router = TestBed.inject(Router);
    const navigate = jest.spyOn(router, 'navigate').mockResolvedValue(true);

    expect(facade.enterNetworks).toHaveBeenCalledWith(false, undefined);
    expect(el.textContent).toContain('Office mesh');
    expect(testId(el, 'interconnect-networks-create')).not.toBeNull();
    expect(testId(el, 'interconnect-networks-filter')).toBeNull();
    expect(testId(el, 'interconnect-networks-back')?.getAttribute('href')).toBe('/dashboard?tab=modules');
    expect(fixture.componentInstance.columns.map((column) => column.id)).not.toContain('owner');

    facade.lastResult$.next({ mutation: { type: 'createNetwork', input: { name: 'Office mesh' } }, result: DETAIL });

    expect(notify.success).toHaveBeenCalledWith('The network was created.');
    expect(navigate).toHaveBeenCalledWith(['/addons', 'networks', NETWORK_ID]);
  });

  it('offers create before a service has Interconnect and says what is missing', () => {
    const { fixture, el } = setup(false);

    facade.list$.next({ ...LIST, serviceRequired: true });
    fixture.detectChanges();

    expect(testId(el, 'interconnect-networks-create')).not.toBeNull();
    expect(testId(el, 'interconnect-networks-service-required')).not.toBeNull();
  });

  it('hides create when read-only or at the limit', () => {
    const { fixture, el } = setup(false);

    facade.readOnly$.next(true);
    fixture.detectChanges();

    expect(testId(el, 'interconnect-networks-create')).toBeNull();
    expect(testId(el, 'interconnect-networks-read-only')).not.toBeNull();

    facade.readOnly$.next(false);
    facade.limits$.next({ ...LIST.limits!, maxNetworks: 1 });
    fixture.detectChanges();

    expect(testId(el, 'interconnect-networks-create')).toBeNull();
    expect(testId(el, 'interconnect-networks-limit')).not.toBeNull();
  });

  it('deletes a network after confirmation', () => {
    const { fixture } = setup(false);

    fixture.componentInstance.onRowAction(NETWORK, 'delete');
    fixture.componentInstance.confirmDelete();

    expect(facade.mutate).toHaveBeenCalledWith({ type: 'deleteNetwork', networkId: NETWORK_ID });
  });

  it('admin: owner column with the customer email, customer filter, no create', () => {
    const { fixture, el } = setup(true);

    expect(facade.enterNetworks).toHaveBeenCalledWith(true, { limit: 200 });
    expect(testId(el, 'interconnect-networks-create')).toBeNull();
    expect(testId(el, 'interconnect-networks-back')).toBeNull();

    // The customer filter lives in the table's filter panel.
    expect(testId(el, 'interconnect-networks-filter')).toBeNull();
    fixture.componentInstance.filtersOpen.set(true);
    fixture.detectChanges();
    expect(testId(el, 'interconnect-networks-filter')).not.toBeNull();
    expect(auth.getUser).toHaveBeenCalledWith('user-1');

    const owner = fixture.componentInstance.columns.find((column) => column.id === 'owner');

    expect(owner?.value?.(NETWORK)).toBe('owner@example.com');

    // Customer filter in the table's filter panel: applies on "Apply", clears on "Reset".
    fixture.componentInstance.userFilterDraft = 'user-1';
    fixture.componentInstance.applyFilters();

    expect(facade.reloadNetworks).toHaveBeenCalledWith({ limit: 200, userId: 'user-1' });
    expect(fixture.componentInstance.userFilter()).toBe('user-1');
    expect(fixture.componentInstance.filtersOpen()).toBe(false);

    fixture.componentInstance.clearFilters();

    expect(facade.reloadNetworks).toHaveBeenLastCalledWith({ limit: 200 });

    // Picking a customer in the drawer filters at once.
    fixture.componentInstance.onCustomerPicked('user-2');

    expect(facade.reloadNetworks).toHaveBeenLastCalledWith({ limit: 200, userId: 'user-2' });
    expect(fixture.componentInstance.userFilterDraft).toBe('user-2');
    expect(fixture.componentInstance.detailLink(NETWORK_ID)).toEqual([
      '/administration',
      'extensions',
      'networks',
      NETWORK_ID,
    ]);
  });
});
