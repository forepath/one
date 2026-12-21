import { HttpClientTestingModule, HttpTestingController } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { ENVIRONMENT } from '@forepath/decabill/frontend/util-configuration';

import { UpdateManagerService } from './update-manager.service';

describe('UpdateManagerService', () => {
  let service: UpdateManagerService;
  let httpMock: HttpTestingController;
  const api = 'http://localhost:3200/api';
  const customer = `${api}/subscriptions/sub-1/items/item-1/update-manager`;
  const admin = `${api}/admin/billing/subscriptions/sub-1/items/item-1/update-manager`;

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [HttpClientTestingModule],
      providers: [{ provide: ENVIRONMENT, useValue: { billing: { urls: { restApi: api } } } }],
    });
    service = TestBed.inject(UpdateManagerService);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => httpMock.verify());

  it('reads the overview, history, runs and a run (customer and admin paths)', () => {
    service.getOverview('sub-1', 'item-1').subscribe();
    httpMock.expectOne(`${customer}/overview`).flush({});
    service.getHistory('sub-1', 'item-1', true).subscribe();
    httpMock.expectOne(`${admin}/history`).flush({ entries: [] });
    service.listRuns('sub-1', 'item-1').subscribe();
    httpMock.expectOne(`${customer}/runs`).flush({ runs: [] });
    service.getRun('sub-1', 'item-1', 'run/1').subscribe();
    httpMock.expectOne(`${customer}/runs/run%2F1`).flush({});
  });

  it('maps every task to its endpoint and body', () => {
    const calls: Array<[Parameters<UpdateManagerService['startTask']>[2], string, string, unknown]> = [
      [{ kind: 'refresh' }, 'POST', '/refresh', {}],
      [{ kind: 'refresh', manager: 'snap' }, 'POST', '/refresh', { manager: 'snap' }],
      [
        { kind: 'upgrade', manager: 'apt', scope: 'all', packages: ['x'] },
        'POST',
        '/upgrade',
        { manager: 'apt', scope: 'all' },
      ],
      [
        { kind: 'upgrade', manager: 'apt', scope: 'packages', packages: ['x'] },
        'POST',
        '/upgrade',
        { manager: 'apt', scope: 'packages', packages: ['x'] },
      ],
      [
        { kind: 'install', manager: 'dnf', packages: ['htop'] },
        'POST',
        '/packages/install',
        { manager: 'dnf', packages: ['htop'] },
      ],
      [
        { kind: 'remove', manager: 'dnf', packages: ['htop'] },
        'POST',
        '/packages/remove',
        { manager: 'dnf', packages: ['htop'] },
      ],
      [
        { kind: 'hold', manager: 'apt', packages: ['curl'], hold: false },
        'POST',
        '/packages/hold',
        { manager: 'apt', packages: ['curl'], hold: false },
      ],
      [{ kind: 'automatic-updates', mode: 'off' }, 'PUT', '/automatic-updates', { mode: 'off' }],
      [{ kind: 'install-tooling' }, 'POST', '/tooling/install', {}],
    ];

    for (const [request, method, path, body] of calls) {
      service.startTask('sub-1', 'item-1', request).subscribe();

      const req = httpMock.expectOne(`${customer}${path}`);

      expect(req.request.method).toBe(method);
      expect(req.request.body).toEqual(body);
      req.flush({});
    }
  });

  it('schedules a reboot', () => {
    service.reboot('sub-1', 'item-1', true).subscribe();

    const req = httpMock.expectOne(`${admin}/reboot`);

    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual({ confirm: true });
    req.flush({ scheduledAt: 'x' });
  });
});
