import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';

import { AdminSupplierProfilesService } from '../../services/admin-supplier-profiles.service';

import { SupplierDetailsFacade } from './supplier-details.facade';

describe('SupplierDetailsFacade', () => {
  it.each([
    ['list', ['a0']],
    ['getById', ['a0']],
    ['getOverview', ['a0']],
    ['getTrustScore', ['a0']],
    ['recomputeTrustScore', ['a0']],
    ['delete', ['a0']],
  ] as const)('%s asks the server with everything it was given', (method, args) => {
    const answer = of(null);
    const service = { [method]: jest.fn(() => answer) };

    TestBed.configureTestingModule({ providers: [{ provide: AdminSupplierProfilesService, useValue: service }] });

    const facade = TestBed.inject(SupplierDetailsFacade) as unknown as Record<
      string,
      (...values: unknown[]) => unknown
    >;

    expect(facade[method](...args)).toBe(answer);
    expect(service[method]).toHaveBeenCalledWith(...args);
  });
});
