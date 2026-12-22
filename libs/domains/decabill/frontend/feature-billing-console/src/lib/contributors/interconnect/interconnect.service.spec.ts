import { HttpClientTestingModule, HttpTestingController } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { ENVIRONMENT } from '@forepath/decabill/frontend/util-configuration';

import { InterconnectService } from './interconnect.service';
import type { InterconnectJoinableService } from './interconnect.types';

describe('InterconnectService', () => {
  let service: InterconnectService;
  let httpMock: HttpTestingController;
  const api = 'http://localhost:3200/api';
  const service1: Omit<InterconnectJoinableService, 'label'> = {
    subscriptionId: 'sub-1',
    itemId: 'item-1',
    subscriptionNumber: 'SUB-000244',
    hostname: 'web-1',
    name: 'Shop',
    planName: 'Cloud S',
    suspended: false,
    memberships: ['net-1'],
  };

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [HttpClientTestingModule],
      providers: [{ provide: ENVIRONMENT, useValue: { billing: { urls: { restApi: api } } } }],
    });
    service = TestBed.inject(InterconnectService);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => httpMock.verify());

  it('lists joinable services in one request and labels them', () => {
    let result: InterconnectJoinableService[] = [];

    service.listJoinableServices().subscribe((services) => (result = services));
    httpMock
      .expectOne(`${api}/contributor/addon/interconnect/services`)
      .flush([service1, { ...service1, itemId: 'item-2', name: null, hostname: null, planName: 'Cloud M' }]);

    expect(result.map((entry) => entry.label)).toEqual(['Shop, web-1 (SUB-000244)', 'Cloud M (SUB-000244)']);
    expect(result[0].memberships).toEqual(['net-1']);
  });

  it('lists the services of the network owner for admins', () => {
    service.listJoinableServices(true, 'user-1').subscribe();

    const req = httpMock.expectOne(
      (request) => request.url === `${api}/admin/billing/contributor/addon/interconnect/services`,
    );

    expect(req.request.params.get('userId')).toBe('user-1');
    req.flush([]);
  });

  it('loads the endpoint candidates of a link and sends endpoint pins', () => {
    service.getLinkEndpointCandidates('net-1', 'link-1', true).subscribe();
    httpMock
      .expectOne(`${api}/admin/billing/contributor/addon/interconnect/networks/net-1/links/link-1/endpoint-candidates`)
      .flush({ a: [], b: [] });

    service
      .mutate({ type: 'updateLink', networkId: 'net-1', linkId: 'link-1', endpointA: '10.0.0.2', endpointB: null })
      .subscribe();

    const req = httpMock.expectOne(`${api}/contributor/addon/interconnect/networks/net-1/links/link-1`);

    expect(req.request.method).toBe('PATCH');
    expect(req.request.body).toEqual({ endpointA: '10.0.0.2', endpointB: null });
    req.flush({});
  });
});
