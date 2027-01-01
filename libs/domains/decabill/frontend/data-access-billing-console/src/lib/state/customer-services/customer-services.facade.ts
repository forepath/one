import { inject, Injectable } from '@angular/core';
import { Store } from '@ngrx/store';

import type { CustomerServiceListQuery } from '../../types/customer-services.types';

import { clearCustomerServices, loadCustomerServices, refreshCustomerServices } from './customer-services.actions';
import { CUSTOMER_SERVICES_PAGE_SIZE } from './customer-services.reducer';
import {
  selectCustomerServices,
  selectCustomerServicesLoaded,
  selectCustomerServicesPage,
} from './customer-services.selectors';

/** The signed-in customer's services in the sidebar, one page at a time. */
@Injectable()
export class CustomerServicesFacade {
  private readonly store = inject(Store);

  readonly services$ = this.store.select(selectCustomerServices);
  readonly page$ = this.store.select(selectCustomerServicesPage);
  readonly loaded$ = this.store.select(selectCustomerServicesLoaded);

  /** Loads a page (1-based), or the page with the given service. */
  load(target: { page?: number; aroundItemId?: string } = {}): void {
    const query: CustomerServiceListQuery = {
      limit: CUSTOMER_SERVICES_PAGE_SIZE,
      offset: (Math.max(1, target.page ?? 1) - 1) * CUSTOMER_SERVICES_PAGE_SIZE,
      ...(target.aroundItemId ? { aroundItemId: target.aroundItemId } : {}),
    };

    this.store.dispatch(loadCustomerServices({ query }));
  }

  refresh(): void {
    this.store.dispatch(refreshCustomerServices());
  }

  clear(): void {
    this.store.dispatch(clearCustomerServices());
  }
}
