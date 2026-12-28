import { HttpClientTestingModule, HttpTestingController } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { ENVIRONMENT } from '@forepath/decabill/frontend/util-configuration';

import type { OsImage, ProviderLocation, ServerType } from '../types/billing.types';

import { ServiceTypesService } from './service-types.service';

describe('ServiceTypesService', () => {
  let service: ServiceTypesService;
  let httpMock: HttpTestingController;
  const apiUrl = 'http://localhost:3200/api';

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

    service = TestBed.inject(ServiceTypesService);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    httpMock.verify();
  });

  describe('getProviderServerTypes', () => {
    it('should pass serviceTypeId as query parameter', (done) => {
      const mockTypes: ServerType[] = [{ id: 'cx11', name: 'CX11', cores: 2, memory: 4, disk: 40, priceMonthly: 4.15 }];

      service.getProviderServerTypes('hetzner', 'st-1').subscribe((types) => {
        expect(types).toEqual(mockTypes);
        done();
      });

      const req = httpMock.expectOne(
        (request) => request.url === `${apiUrl}/service-types/providers/hetzner/server-types`,
      );

      expect(req.request.method).toBe('GET');
      expect(req.request.params.get('serviceTypeId')).toBe('st-1');
      req.flush(mockTypes);
    });

    it('should pass planId and keep the server-computed customer price', (done) => {
      service.getProviderServerTypes('hetzner', 'st-1', 'plan-1').subscribe((types) => {
        expect(types).toEqual([{ id: 'cx11', name: 'CX11', cores: 2, memory: 4, disk: 40, customerPrice: 9.9 }]);
        expect(types[0]?.priceMonthly).toBeUndefined();
        done();
      });

      const req = httpMock.expectOne(
        (request) => request.url === `${apiUrl}/service-types/providers/hetzner/server-types`,
      );

      expect(req.request.params.get('planId')).toBe('plan-1');
      req.flush([{ id: 'cx11', name: 'CX11', cores: 2, memory: 4, disk: 40, customerPrice: 9.9 }]);
    });

    it('should normalize numeric-keyed object responses', (done) => {
      service.getProviderServerTypes('hetzner').subscribe((types) => {
        expect(types).toEqual([{ id: 'cx11', name: 'CX11', cores: 2, memory: 4, disk: 40, priceMonthly: 4.15 }]);
        done();
      });

      const req = httpMock.expectOne(`${apiUrl}/service-types/providers/hetzner/server-types`);

      req.flush({
        '0': { id: 'cx11', name: 'CX11', cores: 2, memory: 4, disk: 40, priceMonthly: 4.15 },
      });
    });
  });

  it("reads the catalog of the customer's own cloud account", () => {
    service.getProviderServerTypes('aws', 'st-1', 'plan-1', null, 'acc-1').subscribe();
    service.getProviderLocations('aws', 'st-1', 'acc-1').subscribe();
    service.getProviderOsImages('aws', 'st-1', { customerCloudAccountId: 'acc-1' }).subscribe();

    const requests = httpMock.match((request) => request.params.get('customerCloudAccountId') === 'acc-1');

    expect(requests.map((entry) => entry.request.url.split('/').pop())).toEqual([
      'server-types',
      'locations',
      'os-images',
    ]);
    requests.forEach((entry) => entry.flush([]));
  });

  describe('getProviderLocations', () => {
    it('should fetch locations with optional serviceTypeId', (done) => {
      const mockLocations: ProviderLocation[] = [{ id: 'fsn1', name: 'Falkenstein', country: 'DE' }];

      service.getProviderLocations('hetzner', 'st-1').subscribe((locations) => {
        expect(locations).toEqual(mockLocations);
        done();
      });

      const req = httpMock.expectOne(
        (request) => request.url === `${apiUrl}/service-types/providers/hetzner/locations`,
      );

      expect(req.request.method).toBe('GET');
      expect(req.request.params.get('serviceTypeId')).toBe('st-1');
      req.flush(mockLocations);
    });
  });

  describe('getProviderOsImages', () => {
    it('should fetch os images with optional serviceTypeId', (done) => {
      const mockImages: OsImage[] = [
        {
          id: 'ubuntu-26.04',
          providerImage: 'ubuntu-26.04',
          distribution: 'ubuntu',
          version: '26.04',
          label: 'Ubuntu 26.04',
          architectures: ['x86', 'arm'],
        },
      ];

      service.getProviderOsImages('hetzner', 'st-1').subscribe((images) => {
        expect(images).toEqual(mockImages);
        done();
      });

      const req = httpMock.expectOne(
        (request) => request.url === `${apiUrl}/service-types/providers/hetzner/os-images`,
      );

      expect(req.request.method).toBe('GET');
      expect(req.request.params.get('serviceTypeId')).toBe('st-1');
      req.flush(mockImages);
    });

    it('should return an empty list for a non-array body', (done) => {
      service.getProviderOsImages('custom').subscribe((images) => {
        expect(images).toEqual([]);
        done();
      });

      httpMock.expectOne(`${apiUrl}/service-types/providers/custom/os-images`).flush(null);
    });
  });

  describe('service type meters', () => {
    const attachedMeter = {
      meterId: 'meter-1',
      key: 'traffic',
      name: 'Traffic',
      aggregator: 'max' as const,
      defaultUnitPriceNet: 0.01,
      effectiveUnitPriceNet: 0.01,
      defaultIncludedUsage: 0,
      effectiveIncludedUsage: 0,
      isActive: true,
      source: 'manual' as const,
      required: false,
    };

    it('lists service type meters', (done) => {
      service.listServiceTypeMeters('st-1').subscribe((meters) => {
        expect(meters).toEqual([attachedMeter]);
        done();
      });

      const req = httpMock.expectOne(`${apiUrl}/service-types/st-1/meters`);

      expect(req.request.method).toBe('GET');
      req.flush([attachedMeter]);
    });

    it('attaches a service type meter', (done) => {
      service
        .attachServiceTypeMeter('st-1', { meterId: 'meter-1', unitPriceNet: 0.02, includedUsage: 50 })
        .subscribe((meter) => {
          expect(meter).toEqual(attachedMeter);
          done();
        });

      const req = httpMock.expectOne(`${apiUrl}/service-types/st-1/meters`);

      expect(req.request.method).toBe('POST');
      expect(req.request.body).toEqual({ meterId: 'meter-1', unitPriceNet: 0.02, includedUsage: 50 });
      req.flush(attachedMeter);
    });

    it('updates a service type meter override', (done) => {
      service
        .updateServiceTypeMeter('st-1', 'meter-1', { unitPriceNet: 0.05, includedUsage: 25 })
        .subscribe((meter) => {
          expect(meter.effectiveUnitPriceNet).toBe(0.05);
          done();
        });

      const req = httpMock.expectOne(`${apiUrl}/service-types/st-1/meters/meter-1`);

      expect(req.request.method).toBe('POST');
      expect(req.request.body).toEqual({ unitPriceNet: 0.05, includedUsage: 25 });
      req.flush({ ...attachedMeter, effectiveUnitPriceNet: 0.05, effectiveIncludedUsage: 25 });
    });

    it('detaches a service type meter', (done) => {
      service.detachServiceTypeMeter('st-1', 'meter-1').subscribe(() => done());

      const req = httpMock.expectOne(`${apiUrl}/service-types/st-1/meters/meter-1`);

      expect(req.request.method).toBe('DELETE');
      req.flush(null);
    });
  });
});
