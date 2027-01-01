import { HttpClientTestingModule, HttpTestingController } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { ENVIRONMENT } from '@forepath/decabill/frontend/util-configuration';

import { ContainerManagerService } from './container-manager.service';
import type {
  ContainerManagerContainersResponse,
  ContainerManagerLogsResponse,
  ContainerManagerResourcesResponse,
  ContainerManagerStatsHistoryResponse,
} from './container-manager.types';

describe('ContainerManagerService', () => {
  let service: ContainerManagerService;
  let httpMock: HttpTestingController;
  const apiUrl = 'http://localhost:3200/api';
  const containersResponse: ContainerManagerContainersResponse = {
    containers: [],
    collectedAt: '2026-08-13T12:00:00.000Z',
  };
  const statsResponse: ContainerManagerStatsHistoryResponse = {
    containerId: 'ctr-1',
    points: [],
  };
  const logsResponse: ContainerManagerLogsResponse = {
    containerId: 'ctr-1',
    lines: ['line-1'],
    collectedAt: '2026-08-13T12:00:00.000Z',
    truncated: false,
    tail: 200,
  };
  const resourcesResponse: ContainerManagerResourcesResponse = {
    composeProjects: [],
    containers: [],
    images: [],
    volumes: [],
    networks: [],
    collectedAt: '2026-08-13T12:00:00.000Z',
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

    service = TestBed.inject(ContainerManagerService);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    httpMock.verify();
  });

  it('should be created', () => {
    expect(service).toBeTruthy();
  });

  describe('listContainers', () => {
    it('should GET customer containers', (done) => {
      service.listContainers('sub-1', 'item-1').subscribe((response) => {
        expect(response).toEqual(containersResponse);
        done();
      });

      const req = httpMock.expectOne(`${apiUrl}/subscriptions/sub-1/items/item-1/container-manager/containers`);

      expect(req.request.method).toBe('GET');
      req.flush(containersResponse);
    });

    it('should GET admin containers', (done) => {
      service.listContainers('sub-1', 'item-1', true).subscribe((response) => {
        expect(response).toEqual(containersResponse);
        done();
      });

      const req = httpMock.expectOne(
        `${apiUrl}/admin/billing/subscriptions/sub-1/items/item-1/container-manager/containers`,
      );

      expect(req.request.method).toBe('GET');
      req.flush(containersResponse);
    });
  });

  describe('getStatsHistory', () => {
    it('should GET customer stats history', (done) => {
      service.getStatsHistory('sub-1', 'item-1', 'ctr/1').subscribe((response) => {
        expect(response).toEqual(statsResponse);
        done();
      });

      const req = httpMock.expectOne(
        `${apiUrl}/subscriptions/sub-1/items/item-1/container-manager/containers/ctr%2F1/stats-history`,
      );

      expect(req.request.method).toBe('GET');
      req.flush(statsResponse);
    });

    it('should GET admin stats history', (done) => {
      service.getStatsHistory('sub-1', 'item-1', 'ctr-1', true).subscribe((response) => {
        expect(response).toEqual(statsResponse);
        done();
      });

      const req = httpMock.expectOne(
        `${apiUrl}/admin/billing/subscriptions/sub-1/items/item-1/container-manager/containers/ctr-1/stats-history`,
      );

      expect(req.request.method).toBe('GET');
      req.flush(statsResponse);
    });
  });

  describe('getLogs', () => {
    it('should GET customer logs with optional tail', (done) => {
      service.getLogs('sub-1', 'item-1', 'ctr/1', false, 100).subscribe((response) => {
        expect(response).toEqual(logsResponse);
        done();
      });

      const req = httpMock.expectOne(
        `${apiUrl}/subscriptions/sub-1/items/item-1/container-manager/containers/ctr%2F1/logs?tail=100`,
      );

      expect(req.request.method).toBe('GET');
      req.flush(logsResponse);
    });

    it('should GET admin logs', (done) => {
      service.getLogs('sub-1', 'item-1', 'ctr-1', true).subscribe((response) => {
        expect(response).toEqual(logsResponse);
        done();
      });

      const req = httpMock.expectOne(
        `${apiUrl}/admin/billing/subscriptions/sub-1/items/item-1/container-manager/containers/ctr-1/logs`,
      );

      expect(req.request.method).toBe('GET');
      req.flush(logsResponse);
    });
  });

  describe('resources and actions', () => {
    const base = `${apiUrl}/subscriptions/sub-1/items/item-1/container-manager`;

    it('should GET customer resources', (done) => {
      service.listResources('sub-1', 'item-1').subscribe((response) => {
        expect(response).toEqual(resourcesResponse);
        done();
      });

      httpMock.expectOne(`${base}/resources`).flush(resourcesResponse);
    });

    it('should GET admin resources', (done) => {
      service.listResources('sub-1', 'item-1', true).subscribe(() => done());

      httpMock
        .expectOne(`${apiUrl}/admin/billing/subscriptions/sub-1/items/item-1/container-manager/resources`)
        .flush(resourcesResponse);
    });

    it('should POST container actions', (done) => {
      service.runContainerAction('sub-1', 'item-1', 'abc123def456', 'restart').subscribe(() => done());

      const req = httpMock.expectOne(`${base}/containers/abc123def456/restart`);

      expect(req.request.method).toBe('POST');
      req.flush({ action: 'restart', resourceType: 'container', resourceId: 'abc123def456', performedAt: 'now' });
    });

    it('should DELETE removable resources with encoded ids', (done) => {
      service.removeResource('sub-1', 'item-1', 'image', 'sha256:abc').subscribe(() => done());

      const req = httpMock.expectOne(`${base}/images/sha256%3Aabc`);

      expect(req.request.method).toBe('DELETE');
      req.flush({ action: 'remove', resourceType: 'image', resourceId: 'sha256:abc', performedAt: 'now' });
    });
  });

  it('changes and reads resource limits', () => {
    const limits = { cpus: 1, memoryBytes: null, pids: null };
    const base = `${apiUrl}/subscriptions/sub-1/items/item-1/container-manager`;

    service.updateContainerLimits('sub-1', 'item-1', 'ctr/1', limits, false).subscribe();
    service.getComposeLimits('sub-1', 'item-1', 'shop', false).subscribe();
    service.updateComposeLimits('sub-1', 'item-1', 'shop', { web: limits }, false).subscribe();

    const container = httpMock.expectOne(`${base}/containers/ctr%2F1/limits`);

    expect([container.request.method, container.request.body]).toEqual(['PUT', limits]);

    const [read, write] = httpMock.match(`${base}/compose/shop/limits`);

    expect(read.request.method).toBe('GET');
    expect([write.request.method, write.request.body]).toEqual(['PUT', { services: { web: limits } }]);
  });
});
