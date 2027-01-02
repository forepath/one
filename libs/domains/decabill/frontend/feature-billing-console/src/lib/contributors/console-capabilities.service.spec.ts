import { TestBed } from '@angular/core/testing';
import { BillingCapabilitiesFacade } from '@forepath/decabill/frontend/data-access-billing-console';
import { ENVIRONMENT } from '@forepath/decabill/frontend/util-configuration';
import { CONSOLE_CAPABILITIES } from '@forepath/decabill/frontend/util-contributor-host';
import { BehaviorSubject, of } from 'rxjs';

import { ConsoleCapabilitiesService } from './console-capabilities.service';
import { CONTRIBUTOR_HOST_PROVIDERS } from './contributor-host.providers';

jest.mock('../billing-country-options', () => ({
  BILLING_COUNTRY_OPTIONS: [],
  getCountryDisplayName: (code: string) => code,
}));

describe('ConsoleCapabilitiesService', () => {
  const create = (tenantId?: string) => {
    const facade = {
      globalViewsAllowed$: new BehaviorSubject(false),
      viewableTenants$: of(['acme', 'other']),
      fileSigningEnabled$: of(true),
      einvoiceFormats$: of([{ format: 'xrechnung-cii', label: 'XRechnung 3.0 (CII)' }]),
      einvoiceDefaultFormat$: of('factur-x-en16931'),
      postalDeliveryAvailable$: of(true),
      accountingEnabled$: of(true),
      loadCapabilities: jest.fn(),
    };

    TestBed.configureTestingModule({
      providers: [
        ...CONTRIBUTOR_HOST_PROVIDERS,
        { provide: BillingCapabilitiesFacade, useValue: facade },
        { provide: ENVIRONMENT, useValue: { billing: { tenantId } } },
      ],
    });

    return { facade, service: TestBed.inject(ConsoleCapabilitiesService) };
  };

  it('is what areas get from the console', () => {
    const { service } = create();

    expect(TestBed.inject(CONSOLE_CAPABILITIES)).toBe(service);
  });

  it('follows the capabilities of the server', () => {
    const { service, facade } = create(' acme ');

    expect(service.homeTenantId).toBe('acme');
    expect(service.viewableTenants()).toEqual(['acme', 'other']);
    expect(service.isFileSigningEnabled()).toBe(true);
    expect(service.einvoiceFormats()).toEqual([{ format: 'xrechnung-cii', label: 'XRechnung 3.0 (CII)' }]);
    expect(service.einvoiceDefaultFormat()).toBe('factur-x-en16931');
    expect(service.isPostalDeliveryAvailable()).toBe(true);
    expect(service.isAccountingEnabled()).toBe(true);
    expect(service.areGlobalViewsAllowed()).toBe(false);
    facade.globalViewsAllowed$.next(true);
    expect(service.areGlobalViewsAllowed()).toBe(true);
    service.load();
    expect(facade.loadCapabilities).toHaveBeenCalled();
  });

  it('uses the default tenant without one in the settings', () => {
    expect(create().service.homeTenantId).toBe('default');
  });
});
