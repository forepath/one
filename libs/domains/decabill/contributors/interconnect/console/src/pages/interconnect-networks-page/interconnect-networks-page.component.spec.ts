import { Component, input, model } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router, provideRouter } from '@angular/router';
import { CUSTOMER_SELECT } from '@forepath/decabill/frontend/util-contributor-host';
import { NOTIFY } from '@forepath/shared/frontend/util-contributor-ui';

import { InterconnectFacade } from '../../state/interconnect/interconnect.facade';
import { InterconnectLookupsFacade } from '../../state/interconnect-lookups/interconnect-lookups.facade';
import {
  createInterconnectFacade,
  createInterconnectLookupsFacade,
  createNotify,
  type InterconnectFacadeFake,
} from '../../testing/interconnect-facade.testing';
import { DETAIL, LIST, NETWORK, NETWORK_ID } from '../../testing/interconnect.testing';

import { InterconnectNetworksPageComponent } from './interconnect-networks-page.component';

@Component({ selector: 'decabill-customer-select-stub', template: '' })
class CustomerSelectStubComponent {
  readonly inputId = input.required<string>();
  readonly selectedUserId = model('');
}

describe('InterconnectNetworksPageComponent', () => {
  let facade: InterconnectFacadeFake;
  const notify = createNotify();
  const lookups = createInterconnectLookupsFacade();
  let consoleErrors: string[];
  let errorSpy: jest.SpyInstance;

  function setup(adminMode: boolean) {
    facade = createInterconnectFacade();
    facade.networks$.next(LIST.items);
    facade.limits$.next(LIST.limits ?? null);
    lookups.ownerEmails$.next({ 'user-1': 'owner@example.com' });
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
        { provide: NOTIFY, useValue: notify },
        { provide: InterconnectLookupsFacade, useValue: lookups },
        { provide: CUSTOMER_SELECT, useValue: CustomerSelectStubComponent },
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
    expect(lookups.loadOwners.mock.calls).toEqual([[['user-1']]]);

    // A reload does not ask for the same owner again.
    facade.networks$.next([...LIST.items]);
    expect(lookups.loadOwners).toHaveBeenCalledTimes(1);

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
