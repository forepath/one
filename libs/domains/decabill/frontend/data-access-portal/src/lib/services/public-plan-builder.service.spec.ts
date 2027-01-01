import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { ENVIRONMENT } from '@forepath/shared/frontend/util-configuration';

import { PublicPlanBuilderService } from './public-plan-builder.service';

const API = 'http://localhost:3200/api';

describe('PublicPlanBuilderService', () => {
  let service: PublicPlanBuilderService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: ENVIRONMENT, useValue: { landing: { urls: { restApi: API } } } },
      ],
    });
    service = TestBed.inject(PublicPlanBuilderService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('asks for the options and leaves out empty choices', () => {
    service.getOptions('p/1', { provider: 'hetzner', region: '', customerCloud: false, currency: 'USD' }).subscribe();

    const request = http.expectOne((r) => r.url === `${API}/public/service-plan-offerings/p%2F1/options`).request;

    expect(request.params.toString()).toBe('provider=hetzner&currency=USD');
  });

  it('posts the selection for an estimate', () => {
    service.estimate('p1', { provider: 'hetzner', customerCloud: true, addonIds: ['a'] }).subscribe();

    const request = http.expectOne(`${API}/public/service-plan-offerings/p1/estimate`).request;

    expect(request.method).toBe('POST');
    expect(request.body).toEqual({ provider: 'hetzner', customerCloud: true, addonIds: ['a'] });
  });

  it('lists the domain endings, in the chosen currency if there is one', () => {
    service.listDomainEndings().subscribe();
    service.listDomainEndings('USD').subscribe();
    http.expectOne(`${API}/public/domain-endings`);
    http.expectOne(`${API}/public/domain-endings?currency=USD`);
  });

  it('lists the public applications', () => {
    service.listApplications().subscribe();
    expect(http.expectOne(`${API}/contributor/addon/application-store/public-apps`).request.method).toBe('GET');
  });
});
