import { HttpClientTestingModule, HttpTestingController } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { ENVIRONMENT } from '@forepath/decabill/frontend/util-configuration';

import { ContributorNavigationService } from './contributor-navigation.service';

describe('ContributorNavigationService', () => {
  const apiUrl = 'http://localhost:3200/api';
  let service: ContributorNavigationService;
  let httpMock: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [HttpClientTestingModule],
      providers: [{ provide: ENVIRONMENT, useValue: { billing: { urls: { restApi: apiUrl } } } }],
    });
    service = TestBed.inject(ContributorNavigationService);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => httpMock.verify());

  it('loads the navigation entries', (done) => {
    const response = {
      customer: [
        {
          id: 'networks',
          label: 'Networks',
          icon: 'diagram-3',
          order: 10,
          moduleKey: 'interconnect',
          moduleName: 'interconnect',
        },
      ],
      admin: [],
    };

    service.getNavigation().subscribe((result) => {
      expect(result).toEqual(response);
      done();
    });

    const req = httpMock.expectOne(`${apiUrl}/contributor/navigation`);

    expect(req.request.method).toBe('GET');
    req.flush(response);
  });
});
