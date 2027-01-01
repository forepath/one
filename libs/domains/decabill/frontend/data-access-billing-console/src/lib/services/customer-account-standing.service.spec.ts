import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { ENVIRONMENT } from '@forepath/decabill/frontend/util-configuration';

import { CustomerAccountStandingService } from './customer-account-standing.service';

describe('CustomerAccountStandingService', () => {
  it('reads the own standing', () => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: ENVIRONMENT, useValue: { billing: { urls: { restApi: 'http://localhost:3200/api' } } } },
      ],
    });

    const answer = { step: 'very_good', checks: [] };
    let result: unknown;

    TestBed.inject(CustomerAccountStandingService)
      .get()
      .subscribe((standing) => (result = standing));
    TestBed.inject(HttpTestingController)
      .expectOne({ method: 'GET', url: 'http://localhost:3200/api/customer-account-standing' })
      .flush(answer);
    expect(result).toEqual(answer);
  });
});
