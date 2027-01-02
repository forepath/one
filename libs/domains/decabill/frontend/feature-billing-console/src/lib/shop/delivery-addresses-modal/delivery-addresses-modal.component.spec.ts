import { TestBed } from '@angular/core/testing';
import { OWN_CUSTOMER } from '@decabill/profiles-api';
import { ShopFacade } from '@forepath/decabill/frontend/data-access-billing-console';
import { offeredToken } from '@forepath/decabill/frontend/util-contributor-host';
import { EMPTY, of } from 'rxjs';

import { DeliveryAddressesModalComponent } from './delivery-addresses-modal.component';

// The country list registers i18n-iso-countries locales (JSON import), not needed here.
jest.mock('../../billing-country-options', () => ({
  BILLING_COUNTRY_OPTIONS: [{ code: 'DE', name: 'Germany' }],
  DEFAULT_BILLING_COUNTRY_CODE: 'DE',
  getCountryDisplayName: (code: string) => code,
}));

describe('DeliveryAddressesModalComponent', () => {
  const facade = {
    deliveryAddresses$: of([]),
    deliveryAddressesLoading$: of(false),
    deliveryAddressSaving$: of(false),
    deliveryAddressesError$: of(null),
    deliveryAddressMutated$: EMPTY,
    loadDeliveryAddresses: jest.fn(),
    createDeliveryAddress: jest.fn(),
  };

  it('saves a new address from its form', async () => {
    TestBed.configureTestingModule({
      providers: [
        { provide: ShopFacade, useValue: facade },
        {
          provide: offeredToken(OWN_CUSTOMER),
          useValue: { profile$: of(null), load: jest.fn() },
        },
      ],
    });
    const fixture = TestBed.createComponent(DeliveryAddressesModalComponent);
    const modal = fixture.componentInstance;
    const settle = async (): Promise<void> => {
      fixture.detectChanges();
      await fixture.whenStable();
      fixture.detectChanges();
    };
    const type = (id: string, value: string): void => {
      const field = document.querySelector<HTMLInputElement>(`#deliveryAddress${id}`)!;

      field.value = value;
      field.dispatchEvent(new Event('input'));
    };

    modal.open.set(true);
    await settle();
    modal.startAdd();
    fixture.componentRef.changeDetectorRef.markForCheck();
    await settle();
    modal.form.recipientName = 'Jane Doe';
    expect(modal.isFormValid()).toBe(false);

    type('Line1', ' Main Street 1 ');
    type('PostalCode', '10115');
    type('City', 'Berlin');
    await settle();
    expect(modal.isFormValid()).toBe(true);

    modal.submit();
    expect(facade.createDeliveryAddress).toHaveBeenCalledWith(
      expect.objectContaining({
        recipientName: 'Jane Doe',
        addressLine1: 'Main Street 1',
        postalCode: '10115',
        city: 'Berlin',
        country: 'DE',
        state: null,
      }),
    );
  });
});
