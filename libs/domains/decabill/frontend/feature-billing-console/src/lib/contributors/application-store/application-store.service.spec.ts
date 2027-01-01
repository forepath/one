import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { ENVIRONMENT } from '@forepath/decabill/frontend/util-configuration';

import { ApplicationStoreService } from './application-store.service';

const SERVER = { subscriptionId: 'sub-1', itemId: 'item-1' };
const SWARM = { swarmId: 'swarm-1' };

describe('ApplicationStoreService', () => {
  let service: ApplicationStoreService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: ENVIRONMENT, useValue: { billing: { urls: { restApi: '/api' } } } },
      ],
    });
    service = TestBed.inject(ApplicationStoreService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('uses the same calls for servers and swarms', () => {
    const base = 'contributor/addon/application-store/swarms/swarm-1';

    service.redeploy(SERVER, 'inst').subscribe();
    http.expectOne('/api/subscriptions/sub-1/items/item-1/application-store/installations/inst/redeploy');
    service.redeploy(SERVER, 'inst', true).subscribe();
    http.expectOne('/api/admin/billing/subscriptions/sub-1/items/item-1/application-store/installations/inst/redeploy');
    service.redeploy(SWARM, 'inst').subscribe();
    http.expectOne(`/api/${base}/installations/inst/redeploy`);
    service.redeploy(SWARM, 'inst', true).subscribe();
    http.expectOne(`/api/admin/billing/${base}/installations/inst/redeploy`);
  });

  it('sends an update with the decisions about volumes', () => {
    service.update(SWARM, 'inst', { version: '2.0.0', volumes: [{ key: 'db', startEmpty: true }] }).subscribe();

    const { request } = http.expectOne(({ url }) => url.endsWith('/inst/update'));

    expect(request.body).toEqual({ version: '2.0.0', volumes: [{ key: 'db', startEmpty: true }] });
  });

  it('sets the entry server', () => {
    service.setWebEntry('swarm-1', ['item-1']).subscribe();

    const { request } = http.expectOne(({ url }) => url.endsWith('/swarms/swarm-1/web-entry'));

    expect(request.method).toBe('PUT');
    expect(request.body).toEqual({ mode: 'single', servers: ['item-1'] });
  });
});
