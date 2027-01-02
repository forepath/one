import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';

import { AdminEmployeeProfilesService } from '../../services/admin-employee-profiles.service';

import { EmployeeDetailsFacade } from './employee-details.facade';

describe('EmployeeDetailsFacade', () => {
  it.each([
    ['getById', ['a0']],
    ['getOverview', ['a0']],
    ['getTrustScore', ['a0']],
    ['recomputeTrustScore', ['a0']],
    ['delete', ['a0']],
    ['revalue', ['a0', 'a1']],
  ] as const)('%s asks the server with everything it was given', (method, args) => {
    const answer = of(null);
    const service = { [method]: jest.fn(() => answer) };

    TestBed.configureTestingModule({ providers: [{ provide: AdminEmployeeProfilesService, useValue: service }] });

    const facade = TestBed.inject(EmployeeDetailsFacade) as unknown as Record<
      string,
      (...values: unknown[]) => unknown
    >;

    expect(facade[method](...args)).toBe(answer);
    expect(service[method]).toHaveBeenCalledWith(...args);
  });
});
