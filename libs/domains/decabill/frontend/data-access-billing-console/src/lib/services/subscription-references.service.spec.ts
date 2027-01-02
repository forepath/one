import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { ENVIRONMENT } from '@forepath/decabill/frontend/util-configuration';

import { SubscriptionReferencesService } from './subscription-references.service';

describe('SubscriptionReferencesService', () => {
  const apiUrl = 'http://localhost:3200/api';
  let service: SubscriptionReferencesService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: ENVIRONMENT, useValue: { billing: { urls: { restApi: apiUrl } } } },
      ],
    });
    service = TestBed.inject(SubscriptionReferencesService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('uses the address of customers and of staff', () => {
    service.updateOwn('s1', { orderReference: 'PO-2' }).subscribe();

    const { request } = http.expectOne(`${apiUrl}/subscriptions/s1/references`);

    expect(request.method).toBe('PUT');
    expect(request.body).toEqual({ customerReferences: { orderReference: 'PO-2' } });

    service.updateForCustomer('s1', {}).subscribe();
    http.expectOne(`${apiUrl}/admin/billing/subscriptions/s1/references`);
  });
});
