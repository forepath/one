import { HttpClientTestingModule, HttpTestingController } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import type { CustomerProfileResponse } from '@decabill/profiles-api';
import { ENVIRONMENT } from '@forepath/decabill/frontend/util-configuration';

import type { CustomerProfileDto } from '../types/profile-requests.types';

import { CustomerProfileService } from './customer-profile.service';

describe('CustomerProfileService', () => {
  let service: CustomerProfileService;
  let httpMock: HttpTestingController;
  const apiUrl = 'http://localhost:3200/api';
  const mockProfile: CustomerProfileResponse = {
    id: 'cp-1',
    userId: 'user-1',
    customerNumber: 'C-1',
    version: 'v1',
    firstName: 'John',
    lastName: 'Doe',
    email: 'john@example.com',
    createdAt: '2024-01-01T00:00:00Z',
    updatedAt: '2024-01-01T00:00:00Z',
  };

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [HttpClientTestingModule],
      providers: [
        {
          provide: ENVIRONMENT,
          useValue: {
            billing: {
              urls: {
                restApi: apiUrl,
              },
            },
          },
        },
      ],
    });

    service = TestBed.inject(CustomerProfileService);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    httpMock.verify();
  });

  it('should be created', () => {
    expect(service).toBeTruthy();
  });

  describe('getCustomerProfile', () => {
    it('should return the current user customer profile', (done) => {
      service.getCustomerProfile().subscribe((profile) => {
        expect(profile).toEqual(mockProfile);
        done();
      });

      const req = httpMock.expectOne(`${apiUrl}/customer-profile`);

      expect(req.request.method).toBe('GET');
      req.flush(mockProfile);
    });
  });

  describe('updateCustomerProfile', () => {
    it('should post profile and return updated customer profile', (done) => {
      const dto: CustomerProfileDto = { firstName: 'Jane' };
      const updated = { ...mockProfile, firstName: 'Jane' };

      service.updateCustomerProfile(dto).subscribe((profile) => {
        expect(profile).toEqual(updated);
        done();
      });

      const req = httpMock.expectOne(`${apiUrl}/customer-profile`);

      expect(req.request.method).toBe('POST');
      expect(req.request.body).toEqual(dto);
      req.flush(updated);
    });
  });

  describe('auto-billing', () => {
    it('should post setup and return setup URL', (done) => {
      service.setupAutoBilling().subscribe((response) => {
        expect(response.setupUrl).toBe('https://checkout.stripe.test/setup');
        done();
      });

      const req = httpMock.expectOne(`${apiUrl}/customer-profile/auto-billing/setup`);

      expect(req.request.method).toBe('POST');
      req.flush({ setupUrl: 'https://checkout.stripe.test/setup' });
    });

    it('should enable auto-billing', (done) => {
      const enabled = { ...mockProfile, autoBillingEnabled: true, hasPaymentMethodOnFile: true };

      service.enableAutoBilling().subscribe((profile) => {
        expect(profile.autoBillingEnabled).toBe(true);
        done();
      });

      const req = httpMock.expectOne(`${apiUrl}/customer-profile/auto-billing/enable`);

      expect(req.request.method).toBe('POST');
      req.flush(enabled);
    });

    it('should disable auto-billing', (done) => {
      const disabled = { ...mockProfile, autoBillingEnabled: false };

      service.disableAutoBilling().subscribe((profile) => {
        expect(profile.autoBillingEnabled).toBe(false);
        done();
      });

      const req = httpMock.expectOne(`${apiUrl}/customer-profile/auto-billing/disable`);

      expect(req.request.method).toBe('POST');
      req.flush(disabled);
    });
  });

  describe('revalidateVatId', () => {
    it('should post revalidate and return updated customer profile', (done) => {
      const revalidated = {
        ...mockProfile,
        vatId: 'DE123456789',
        vatIdValidationStatus: 'valid' as const,
        vatIdValidatedAt: '2024-06-01T00:00:00Z',
      };

      service.revalidateVatId().subscribe((profile) => {
        expect(profile.vatIdValidationStatus).toBe('valid');
        done();
      });

      const req = httpMock.expectOne(`${apiUrl}/customer-profile/vat-id/revalidate`);

      expect(req.request.method).toBe('POST');
      expect(req.request.body).toEqual({});
      req.flush(revalidated);
    });
  });
});
