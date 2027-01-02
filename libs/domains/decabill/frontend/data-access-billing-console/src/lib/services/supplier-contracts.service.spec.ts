import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { ENVIRONMENT } from '@forepath/decabill/frontend/util-configuration';

import { SupplierContractsService } from './supplier-contracts.service';

describe('SupplierContractsService', () => {
  const apiUrl = 'http://localhost:3200/api';
  let service: SupplierContractsService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: ENVIRONMENT, useValue: { billing: { urls: { restApi: apiUrl } } } },
      ],
    });
    service = TestBed.inject(SupplierContractsService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('searches the contracts of a supplier', () => {
    const answer = [{ id: 'c-1', supplierId: 's1', contractNumber: 'C-100', createdAt: '' }];
    const found = jest.fn();

    service.list('s1', ' C-100 ').subscribe(found);

    const request = http.expectOne(({ url }) => url === `${apiUrl}/admin/billing/supplier-profiles/s1/contracts`);

    expect(request.request.params.get('search')).toBe('C-100');
    request.flush(answer);
    expect(found).toHaveBeenCalledWith(answer);
  });
});
