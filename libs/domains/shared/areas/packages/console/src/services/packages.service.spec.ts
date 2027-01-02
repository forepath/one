import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';

import { PACKAGES_ENVIRONMENT } from '../constants/packages.tokens';

import { PackagesService } from './packages.service';

describe('PackagesService', () => {
  it('lists the packages and confirms exactly one version of one', () => {
    TestBed.configureTestingModule({
      providers: [
        PackagesService,
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: PACKAGES_ENVIRONMENT, useValue: { apiUrl: '/api', basePath: 'admin/packages' } },
      ],
    });
    const http = TestBed.inject(HttpTestingController);
    const service = TestBed.inject(PackagesService);

    service.listPackages().subscribe();
    service.confirmPackage({ checksum: 'abc' }).subscribe();

    expect(http.expectOne('/api/admin/packages').request.method).toBe('GET');
    expect(http.expectOne('/api/admin/packages/confirmations').request.body).toEqual({ checksum: 'abc' });
    http.verify();
  });
});
