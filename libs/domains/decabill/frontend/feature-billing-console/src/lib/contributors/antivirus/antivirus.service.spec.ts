import { HttpClientTestingModule, HttpTestingController } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { ENVIRONMENT } from '@forepath/decabill/frontend/util-configuration';

import { AntivirusService } from './antivirus.service';

describe('AntivirusService', () => {
  let service: AntivirusService;
  let httpMock: HttpTestingController;
  const apiUrl = 'http://localhost:3200/api';
  const base = `${apiUrl}/subscriptions/sub-1/items/item-1/antivirus`;
  const adminBase = `${apiUrl}/admin/billing/subscriptions/sub-1/items/item-1/antivirus`;

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [HttpClientTestingModule],
      providers: [{ provide: ENVIRONMENT, useValue: { billing: { urls: { restApi: apiUrl } } } }],
    });
    service = TestBed.inject(AntivirusService);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => httpMock.verify());

  it('switches between customer and admin routes', () => {
    service.getOverview('sub-1', 'item-1').subscribe();
    httpMock.expectOne({ method: 'GET', url: base }).flush({});
    service.getOverview('sub-1', 'item-1', true).subscribe();
    httpMock.expectOne({ method: 'GET', url: adminBase }).flush({});
  });

  it('calls the scan, finding and quarantine endpoints', () => {
    service.startScan('sub-1', 'item-1', { target: 'paths', paths: ['/srv'] }).subscribe();
    const start = httpMock.expectOne({ method: 'POST', url: `${base}/scans` });

    expect(start.request.body).toEqual({ target: 'paths', paths: ['/srv'] });
    start.flush({});

    service.getScan('sub-1', 'item-1', 'scan-1').subscribe();
    httpMock.expectOne({ method: 'GET', url: `${base}/scans/scan-1` }).flush({});
    service.cancelScan('sub-1', 'item-1', 'scan-1').subscribe();
    httpMock.expectOne({ method: 'POST', url: `${base}/scans/scan-1/cancel` }).flush({});
    service.handleFinding('sub-1', 'item-1', 'scan-1', 'f-1', 'quarantine').subscribe();
    httpMock.expectOne({ method: 'POST', url: `${base}/scans/scan-1/findings/f-1/quarantine` }).flush({});
    service.listQuarantine('sub-1', 'item-1').subscribe();
    httpMock.expectOne({ method: 'GET', url: `${base}/quarantine` }).flush({ entries: [] });
    service.handleQuarantineEntry('sub-1', 'item-1', 'q-1', 'restore').subscribe();
    httpMock.expectOne({ method: 'POST', url: `${base}/quarantine/q-1/restore` }).flush({});
  });

  it('calls the setup, signature, schedule and settings endpoints', () => {
    service.updateSignatures('sub-1', 'item-1').subscribe();
    httpMock.expectOne({ method: 'POST', url: `${base}/signatures/update` }).flush({});
    service.setSchedule('sub-1', 'item-1', { frequency: 'daily', time: '03:00' }).subscribe();
    httpMock.expectOne({ method: 'PUT', url: `${base}/schedule` }).flush({});
    service.updateSettings('sub-1', 'item-1', { checksPerDay: 12 }).subscribe();
    httpMock.expectOne({ method: 'PUT', url: `${base}/settings` }).flush({});
    service.install('sub-1', 'item-1', true).subscribe();
    httpMock.expectOne({ method: 'POST', url: `${adminBase}/install` }).flush({});
  });
});
