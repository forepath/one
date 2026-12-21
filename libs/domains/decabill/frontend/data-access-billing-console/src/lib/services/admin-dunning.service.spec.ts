import { HttpClientTestingModule, HttpTestingController } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { ENVIRONMENT } from '@forepath/decabill/frontend/util-configuration';

import { AdminDunningService } from './admin-dunning.service';

describe('AdminDunningService', () => {
  const apiUrl = 'http://localhost:3200/api';
  const base = `${apiUrl}/admin/billing`;
  let service: AdminDunningService;
  let httpMock: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [HttpClientTestingModule],
      providers: [AdminDunningService, { provide: ENVIRONMENT, useValue: { billing: { urls: { restApi: apiUrl } } } }],
    });
    service = TestBed.inject(AdminDunningService);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => httpMock.verify());

  it('loads the overview and manages levels', () => {
    service.getOverview().subscribe();
    service.getLevels().subscribe();
    service
      .replaceLevels({ levels: [{ name: 'Reminder', daysAfterPrevious: 7, paymentDeadlineDays: 10 }] })
      .subscribe();
    service.resetLevels().subscribe();

    expect(httpMock.expectOne(`${base}/dunning/overview`).request.method).toBe('GET');
    expect(httpMock.expectOne((r) => r.url === `${base}/dunning/levels` && r.method === 'GET')).toBeTruthy();

    const put = httpMock.expectOne((r) => r.url === `${base}/dunning/levels` && r.method === 'PUT');

    expect(put.request.body.levels[0].name).toBe('Reminder');
    expect(httpMock.expectOne((r) => r.url === `${base}/dunning/levels` && r.method === 'DELETE')).toBeTruthy();
  });

  it('lists cases with the given filters only and releases proposals', () => {
    service.listCases({ view: 'due', search: ' R-2026 ', limit: 25, offset: 0 }).subscribe();
    service.releaseProposals({ invoiceIds: ['inv-1'], channel: 'none' }).subscribe();

    const list = httpMock.expectOne((r) => r.url === `${base}/dunning/cases`);

    expect(list.request.params.get('view')).toBe('due');
    expect(list.request.params.get('search')).toBe('R-2026');
    expect(list.request.params.get('offset')).toBe('0');
    expect(list.request.params.has('userId')).toBe(false);

    const release = httpMock.expectOne(`${base}/dunning/release`);

    expect(release.request.method).toBe('POST');
    expect(release.request.body).toEqual({ invoiceIds: ['inv-1'], channel: 'none' });
  });

  it('narrows the collection cases to one customer', () => {
    service.listCollectionCases({ view: 'all', userId: '7f8b6a52-3c1d-4e2f-9a0b-1c2d3e4f5a6b' }).subscribe();

    const list = httpMock.expectOne((r) => r.url === `${base}/collection/cases`);

    expect(list.request.params.get('view')).toBe('all');
    expect(list.request.params.get('userId')).toBe('7f8b6a52-3c1d-4e2f-9a0b-1c2d3e4f5a6b');
    list.flush({ items: [], total: 0, limit: 25, offset: 0 });
  });

  it('runs the invoice dunning actions', () => {
    service.getInvoiceDunning('inv-1').subscribe();
    service.issueNotice('inv-1').subscribe();
    service.issueNotice('inv-2', 'none', 2).subscribe();
    service.pause('inv-1', { until: '2026-12-31', reason: 'Dispute' }).subscribe();
    service.resume('inv-1').subscribe();
    service.waiveCharges('inv-1').subscribe();
    service.handOver('inv-1').subscribe();

    expect(httpMock.expectOne(`${base}/invoices/inv-1/dunning`).request.method).toBe('GET');
    expect(httpMock.expectOne(`${base}/invoices/inv-1/dunning/notices`).request.body).toEqual({ channel: 'email' });
    expect(httpMock.expectOne(`${base}/invoices/inv-2/dunning/notices`).request.body).toEqual({
      channel: 'none',
      expectedLevel: 2,
    });
    expect(httpMock.expectOne(`${base}/invoices/inv-1/dunning/pause`).request.body).toEqual({
      until: '2026-12-31',
      reason: 'Dispute',
    });
    expect(httpMock.expectOne(`${base}/invoices/inv-1/dunning/resume`).request.method).toBe('POST');
    expect(httpMock.expectOne(`${base}/invoices/inv-1/dunning/waive`).request.body).toEqual({});
    expect(httpMock.expectOne(`${base}/invoices/inv-1/collection/handover`).request.method).toBe('POST');
  });

  it('sends, marks and downloads notices', () => {
    service.sendNoticeEmail('n-1').subscribe();
    service.sendNoticeLetter('n-1').subscribe();
    service.markNoticeSent('n-1', '2026-11-30').subscribe();
    service.downloadNoticePdf('n-1').subscribe();

    expect(httpMock.expectOne(`${base}/dunning/notices/n-1/send`).request.method).toBe('POST');
    expect(httpMock.expectOne(`${base}/dunning/notices/n-1/send-letter`).request.method).toBe('POST');
    expect(httpMock.expectOne(`${base}/dunning/notices/n-1/mark-sent`).request.body).toEqual({
      sentAt: '2026-11-30',
    });

    const pdf = httpMock.expectOne(`${base}/dunning/notices/n-1/pdf/spool`);

    expect(pdf.request.method).toBe('POST');
    expect(pdf.request.body).toEqual({});
  });

  it('manages collection cases and downloads case files', () => {
    service.listCollectionCases({ view: 'failed', search: 'IK-1' }).subscribe();
    service.listCollectionCases({ search: '  ' }).subscribe();
    service.getCollectionCase('c-1').subscribe();
    service.retrySubmission('c-1').subscribe();
    service.recordPayout('c-1', { amount: 100, commission: 10 }).subscribe();
    service.close('c-1', { outcome: 'recovered' }).subscribe();
    service.addNote('c-1', 'Called the agency').subscribe();
    service.downloadCaseFile('c-1', 'json').subscribe();

    const [filtered, blank] = httpMock.match((r) => r.url === `${base}/collection/cases`);

    expect(filtered.request.params.get('view')).toBe('failed');
    expect(filtered.request.params.get('search')).toBe('IK-1');
    expect(blank.request.params.has('search')).toBe(false);
    expect(httpMock.expectOne(`${base}/collection/cases/c-1`).request.method).toBe('GET');
    expect(httpMock.expectOne(`${base}/collection/cases/c-1/retry`).request.method).toBe('POST');
    expect(httpMock.expectOne(`${base}/collection/cases/c-1/payouts`).request.body).toEqual({
      amount: 100,
      commission: 10,
    });
    expect(httpMock.expectOne(`${base}/collection/cases/c-1/close`).request.body).toEqual({ outcome: 'recovered' });
    expect(httpMock.expectOne(`${base}/collection/cases/c-1/notes`).request.body).toEqual({
      note: 'Called the agency',
    });

    const file = httpMock.expectOne(`${base}/collection/cases/c-1/file/spool`);

    expect(file.request.method).toBe('POST');
    expect(file.request.body).toEqual({ kind: 'json' });
  });
});
