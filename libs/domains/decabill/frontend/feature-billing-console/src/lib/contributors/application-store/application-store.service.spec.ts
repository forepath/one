import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { ENVIRONMENT } from '@forepath/decabill/frontend/util-configuration';
import { CONTRIBUTOR_OFFERS } from '@forepath/decabill/frontend/util-contributor-host';
import { firstValueFrom } from 'rxjs';

import { appStoreErrorMessage } from './application-store.labels';
import { ApplicationStoreService } from './application-store.service';

const SERVER = { subscriptionId: 'sub-1', itemId: 'item-1' };
const SWARM = { swarmId: 'swarm-1' };

describe('ApplicationStoreService', () => {
  let service: ApplicationStoreService;
  let http: HttpTestingController;
  const offers = { find: jest.fn() };

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: CONTRIBUTOR_OFFERS, useValue: offers },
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

  it('shows errors about the swarm in the words of the Containers add-on', async () => {
    const failed = async (code: string) => {
      const answer = firstValueFrom(service.redeploy(SWARM, 'inst')).catch(appStoreErrorMessage);

      http
        .expectOne(({ url }) => url.endsWith('/redeploy'))
        .flush({ code, message: 'as the API says it' }, { status: 409, statusText: 'Conflict' });

      return answer;
    };
    const describeError = jest.fn<string | null, [unknown]>(() => 'No manager of the swarm answers.');

    offers.find.mockResolvedValue({ describeError });
    expect(await failed('CONTAINER_SWARM_NOT_RUNNING')).toBe('No manager of the swarm answers.');
    describeError.mockReturnValue(null);
    expect(await failed('CONTAINER_SWARM_PORT_IN_USE')).toBe('as the API says it');
    offers.find.mockRejectedValue(new Error('not loaded'));
    expect(await failed('CONTAINER_SWARM_NOT_RUNNING')).toBe('as the API says it');
    offers.find.mockClear();
    expect(await failed('SOMETHING_ELSE')).toBe('as the API says it');
    expect(offers.find).not.toHaveBeenCalled();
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
