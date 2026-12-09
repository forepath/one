import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { ENVIRONMENT } from '@forepath/decabill/frontend/util-configuration';

import { AdminShippingZonesService } from './admin-shipping-zones.service';

describe('AdminShippingZonesService', () => {
  const base = 'http://api/admin/billing/shipping-zones';
  const input = {
    name: 'EU',
    countries: ['DE', 'AT'],
    currency: 'EUR',
    freeFromNet: null,
    isActive: true,
    rates: [{ maxWeightKg: null, priceNet: 4.9 }],
  };
  let service: AdminShippingZonesService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: ENVIRONMENT, useValue: { billing: { urls: { restApi: 'http://api' } } } },
      ],
    });
    service = TestBed.inject(AdminShippingZonesService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('lists the zones', () => {
    service.list().subscribe();

    const req = http.expectOne(base);

    expect(req.request.method).toBe('GET');
    req.flush([]);
  });

  it('creates, replaces and deletes a zone', () => {
    service.create(input).subscribe();
    const create = http.expectOne(base);

    expect(create.request.method).toBe('POST');
    expect(create.request.body).toEqual(input);
    create.flush({ id: 'z1' });

    service.update('z1', input).subscribe();
    const update = http.expectOne(`${base}/z1`);

    expect(update.request.method).toBe('PUT');
    expect(update.request.body).toEqual(input);
    update.flush({ id: 'z1' });

    service.delete('z1').subscribe();
    const remove = http.expectOne(`${base}/z1`);

    expect(remove.request.method).toBe('DELETE');
    remove.flush(null, { status: 204, statusText: 'No Content' });
  });
});
