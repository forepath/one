import { TestBed } from '@angular/core/testing';
import { serverNotificationReceived } from '@forepath/shared/frontend/data-access-notification-center';
import type { Action } from '@ngrx/store';
import { of, Subject, throwError } from 'rxjs';

import type { CustomerServiceList, CustomerServiceListItem } from '../../types/customer-services.types';
import { updateDisplayNameSuccess } from '../service-detail/service-detail.actions';

import {
  clearCustomerServices,
  loadCustomerServices,
  loadCustomerServicesFailure,
  loadCustomerServicesSuccess,
  refreshCustomerServices,
} from './customer-services.actions';
import {
  CUSTOMER_SERVICES_REFRESH_DEBOUNCE_MS,
  loadCustomerServices$,
  refreshCustomerServices$,
  refreshCustomerServicesOnChange$,
} from './customer-services.effects';
import { customerServicesReducer, initialCustomerServicesState } from './customer-services.reducer';
import { selectCustomerServicesPage } from './customer-services.selectors';

const item: CustomerServiceListItem = {
  itemId: 'item-1',
  subscriptionId: 'sub-1',
  displayName: null,
  defaultName: 'Starter',
  serviceKind: 'server',
  provisioningStatus: 'active',
  hasDetailPage: true,
  suspended: false,
  serverInfo: null,
};
const list: CustomerServiceList = { items: [item], total: 11, limit: 5, offset: 5 };

describe('customer services state', () => {
  const loaded = customerServicesReducer(initialCustomerServicesState, loadCustomerServicesSuccess({ list }));

  it('derives the page and page count', () => {
    expect(selectCustomerServicesPage.projector(loaded)).toEqual({ page: 2, pageCount: 3 });
    expect(selectCustomerServicesPage.projector(initialCustomerServicesState)).toEqual({ page: 1, pageCount: 1 });
  });

  it('keeps the shown services when a refresh fails and clears on sign-out', () => {
    const failed = customerServicesReducer(loaded, loadCustomerServicesFailure({ error: 'down' }));

    expect(failed.items).toEqual([item]);
    expect(customerServicesReducer(failed, clearCustomerServices())).toEqual(initialCustomerServicesState);
  });

  it('shows a rename at once; the default name is no alias', () => {
    const rename = (displayName: string | null) =>
      customerServicesReducer(
        loaded,
        updateDisplayNameSuccess({ subscriptionId: 'sub-1', itemId: 'item-1', displayName }),
      ).items[0].displayName;

    expect(rename('Shop')).toBe('Shop');
    expect(rename('Starter')).toBeNull();
    expect(rename(null)).toBeNull();
  });

  it('survives a malformed response', () => {
    const state = customerServicesReducer(loaded, loadCustomerServicesSuccess({ list: null as never }));

    expect(state).toMatchObject({ items: [], total: 0, limit: 5, offset: 0, loaded: true });
  });
});

describe('customer services effects', () => {
  const run = (create: () => { subscribe: (next: (action: Action) => void) => unknown }): Action[] => {
    const emitted: Action[] = [];

    create().subscribe((action) => emitted.push(action));

    return emitted;
  };

  it('loads the page and reports failures', () => {
    const service = { listServices: jest.fn().mockReturnValueOnce(of(list)) };
    const query = { limit: 5, offset: 5 };
    const load = of(loadCustomerServices({ query }));

    expect(run(() => loadCustomerServices$(load as never, service as never))).toEqual([
      loadCustomerServicesSuccess({ list }),
    ]);
    expect(service.listServices).toHaveBeenCalledWith(query);

    service.listServices.mockReturnValueOnce(throwError(() => new Error('down')));
    expect(run(() => loadCustomerServices$(load as never, service as never))).toEqual([
      loadCustomerServicesFailure({ error: 'down' }),
    ]);
  });

  it('refreshes the shown page only, not while a page is loading or before the first load', () => {
    const refresh = (state: object) =>
      run(() => refreshCustomerServices$(of(refreshCustomerServices()) as never, { select: () => of(state) } as never));

    expect(refresh({ loaded: true, loading: false, limit: 5, offset: 5 })).toEqual([
      loadCustomerServices({ query: { limit: 5, offset: 5 } }),
    ]);
    expect(refresh({ loaded: true, loading: true, limit: 5, offset: 5 })).toEqual([]);
    expect(refresh({ loaded: false, loading: false, limit: 5, offset: 0 })).toEqual([]);
  });

  it('refreshes once per burst of subscription events and ignores others', () => {
    jest.useFakeTimers();
    TestBed.configureTestingModule({});
    const actions$ = new Subject<Action>();
    const emitted = run(() => refreshCustomerServicesOnChange$(actions$ as never));
    const event = (type: string) => serverNotificationReceived({ event: { type } } as never);

    actions$.next(event('invoice.created'));
    jest.advanceTimersByTime(CUSTOMER_SERVICES_REFRESH_DEBOUNCE_MS);
    expect(emitted).toEqual([]);

    actions$.next(event('subscription.provisioned'));
    actions$.next(event('subscription.service.renamed'));
    jest.advanceTimersByTime(CUSTOMER_SERVICES_REFRESH_DEBOUNCE_MS);
    expect(emitted).toEqual([refreshCustomerServices()]);
    jest.useRealTimers();
  });
});
