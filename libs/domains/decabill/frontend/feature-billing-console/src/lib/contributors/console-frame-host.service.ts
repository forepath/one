import { computed, inject, Injectable, type Signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import {
  BillingCapabilitiesFacade,
  CartFacade,
  ContributorNavigationFacade,
  CustomerProfileFacade,
  CustomerServicesFacade,
  EmployeeProfileFacade,
  OffersFacade,
} from '@forepath/decabill/frontend/data-access-billing-console';
import type {
  ConsoleFrameHostApi,
  ConsoleNavItem,
  NavigationPart,
} from '@forepath/decabill/frontend/util-contributor-host';
import { map } from 'rxjs';

import { NAVIGATION_PARTS } from '../navigation/navigation-parts';

import {
  collectContributorNavItems,
  collectContributorPages,
  contributorPageNavItems,
} from './contributor-ui.registry';
import { CONTRIBUTOR_UI_MODULES } from './contributor-ui.tokens';

/** What the frame of the console needs from the business areas of this library. */
@Injectable()
export class ConsoleFrameHostService implements ConsoleFrameHostApi {
  private readonly contributors = inject(CONTRIBUTOR_UI_MODULES);
  private readonly capabilities = inject(BillingCapabilitiesFacade);
  private readonly cart = inject(CartFacade);
  private readonly contributorNavigation = inject(ContributorNavigationFacade);
  private readonly customerProfile = inject(CustomerProfileFacade);
  private readonly customerServices = inject(CustomerServicesFacade);
  private readonly employeeProfile = inject(EmployeeProfileFacade);
  private readonly offers = inject(OffersFacade);
  private readonly pages = collectContributorPages(this.contributors);
  private readonly staticItems = collectContributorNavItems(this.contributors);
  private readonly areGlobalViewsAllowed = toSignal(this.capabilities.globalViewsAllowed$, { initialValue: false });
  private readonly isDatevExportEnabled = toSignal(this.capabilities.datevExportEnabled$, { initialValue: false });
  private readonly isAccountingEnabled = toSignal(this.capabilities.accountingEnabled$, { initialValue: false });
  private readonly adminPages = this.toItems('admin');

  readonly functions = computed(() => ({
    areGlobalViewsAllowed: this.areGlobalViewsAllowed(),
    isDatevExportEnabled: this.isDatevExportEnabled(),
    isAccountingEnabled: this.isAccountingEnabled(),
  }));
  readonly contributorItems = {
    customer: this.staticItems.customer,
    modules: this.toItems('customer'),
    admin: computed(() => [...this.staticItems.admin, ...this.adminPages()]),
  };
  readonly customerNumber = toSignal(
    this.customerProfile.getCustomerProfile$().pipe(map((profile) => profile?.customerNumber?.trim() || null)),
    { initialValue: null },
  );
  readonly employeeNumber = toSignal(this.employeeProfile.employeeNumber$, { initialValue: null });
  readonly hasOpenOffers = toSignal(this.offers.getPendingBadgeCount$().pipe(map((count) => count > 0)), {
    initialValue: false,
  });
  readonly isCartOpen$ = this.cart.panelOpen$;

  listNavigation(): readonly NavigationPart[] {
    return [...NAVIGATION_PARTS, ...this.contributors.flatMap(({ navigation = [] }) => navigation)].map((part) =>
      part(),
    );
  }

  closeCart(): void {
    this.cart.close();
  }

  openSession(): void {
    this.customerProfile.loadCustomerProfile();
    this.offers.loadOffersSummary({ silent: true });
    this.contributorNavigation.load();
    this.cart.connect();
  }

  closeSession(): void {
    this.customerProfile.clearCustomerProfile();
    this.offers.clearOffers();
    this.contributorNavigation.clear();
    this.customerServices.clear();
    this.cart.disconnect();
  }

  disconnect(): void {
    this.cart.disconnect();
  }

  openAdministration(): void {
    this.capabilities.loadCapabilities();
  }

  loadEmployee(): void {
    this.employeeProfile.loadEmployeeProfile();
  }

  clearEmployee(): void {
    this.employeeProfile.clearEmployeeProfile();
  }

  private toItems(area: 'customer' | 'admin'): Signal<ConsoleNavItem[]> {
    const entries$ =
      area === 'customer' ? this.contributorNavigation.customerEntries$ : this.contributorNavigation.adminEntries$;

    return toSignal(entries$.pipe(map((entries) => contributorPageNavItems(entries, this.pages[area], area))), {
      initialValue: [],
    });
  }
}
