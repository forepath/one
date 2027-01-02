import { TestBed } from '@angular/core/testing';
import { firstValueFrom, of } from 'rxjs';

import { CustomerProfileFacade } from '../state/customer-profile/customer-profile.facade';

import { OwnCustomerService } from './own-customer.service';

describe('OwnCustomerService', () => {
  it('offers the own customer profile', async () => {
    const facade = {
      getCustomerProfile$: () => of({ id: 'p1' }),
      getCustomerProfileLoading$: () => of(false),
      getCustomerProfileUpdating$: () => of(true),
      isCustomerProfileComplete$: () => of(true),
      loadCustomerProfile: jest.fn(),
      clearCustomerProfile: jest.fn(),
    };

    TestBed.configureTestingModule({
      providers: [OwnCustomerService, { provide: CustomerProfileFacade, useValue: facade }],
    });

    const service = TestBed.inject(OwnCustomerService);

    await expect(firstValueFrom(service.profile$)).resolves.toEqual({ id: 'p1' });
    await expect(firstValueFrom(service.loading$)).resolves.toBe(false);
    await expect(firstValueFrom(service.isUpdating$)).resolves.toBe(true);
    await expect(firstValueFrom(service.isComplete$)).resolves.toBe(true);

    service.load();
    service.clear();
    expect(facade.loadCustomerProfile).toHaveBeenCalledTimes(1);
    expect(facade.clearCustomerProfile).toHaveBeenCalledTimes(1);
  });
});
