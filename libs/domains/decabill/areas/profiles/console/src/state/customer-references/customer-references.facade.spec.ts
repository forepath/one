import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';

import { CustomerReferencesService } from '../../services/customer-references.service';

import { CustomerReferencesFacade } from './customer-references.facade';

describe('CustomerReferencesFacade', () => {
  it.each([
    ['list', ['a0', 'a1']],
    ['get', ['a0', 'a1']],
    ['create', ['a0', 'a1']],
    ['update', ['a0', 'a1', 'a2', 'a3']],
    ['delete', ['a0', 'a1', 'a2']],
    ['uploadDocument', ['a0', 'a1', 'a2', 'a3']],
    ['downloadDocument', ['a0', 'a1']],
    ['deleteDocument', ['a0', 'a1']],
  ] as const)('%s asks the server with everything it was given', (method, args) => {
    const answer = of(null);
    const service = { [method]: jest.fn(() => answer) };

    TestBed.configureTestingModule({ providers: [{ provide: CustomerReferencesService, useValue: service }] });

    const facade = TestBed.inject(CustomerReferencesFacade) as unknown as Record<
      string,
      (...values: unknown[]) => unknown
    >;

    expect(facade[method](...args)).toBe(answer);
    expect(service[method]).toHaveBeenCalledWith(...args);
  });
});
