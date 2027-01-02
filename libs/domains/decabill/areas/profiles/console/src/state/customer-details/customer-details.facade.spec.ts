import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';

import { AdminCustomerProfilesService } from '../../services/admin-customer-profiles.service';

import { CustomerDetailsFacade } from './customer-details.facade';

describe('CustomerDetailsFacade', () => {
  it.each([
    ['getById', ['a0']],
    ['getOverview', ['a0']],
    ['getTrustScore', ['a0']],
    ['recomputeTrustScore', ['a0']],
    ['delete', ['a0']],
  ] as const)('%s asks the server with everything it was given', (method, args) => {
    const answer = of(null);
    const service = { [method]: jest.fn(() => answer) };

    TestBed.configureTestingModule({ providers: [{ provide: AdminCustomerProfilesService, useValue: service }] });

    const facade = TestBed.inject(CustomerDetailsFacade) as unknown as Record<
      string,
      (...values: unknown[]) => unknown
    >;

    expect(facade[method](...args)).toBe(answer);
    expect(service[method]).toHaveBeenCalledWith(...args);
  });
});
