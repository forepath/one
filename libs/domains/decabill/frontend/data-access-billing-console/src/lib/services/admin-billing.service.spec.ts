import { HttpClientTestingModule, HttpTestingController } from '@angular/common/http/testing';
import { fakeAsync, TestBed, tick } from '@angular/core/testing';
import { ENVIRONMENT } from '@forepath/decabill/frontend/util-configuration';

import { AdminBillingService } from './admin-billing.service';
import { SpoolJobFailedError } from './admin-spooler.service';

describe('AdminBillingService', () => {
  let service: AdminBillingService;
  let httpMock: HttpTestingController;
  const apiUrl = 'http://localhost:3200/api';

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [HttpClientTestingModule],
      providers: [
        AdminBillingService,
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
    service = TestBed.inject(AdminBillingService);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    httpMock.verify();
  });

  it('gets summary', (done) => {
    service.getSummary().subscribe((res) => {
      expect(res.activeSubscriptionsCount).toBe(1);
      done();
    });
    const req = httpMock.expectOne(`${apiUrl}/admin/billing/summary`);

    expect(req.request.method).toBe('GET');
    req.flush({
      subscriptionsCount: 3,
      activeSubscriptionsCount: 1,
      openOverdueCount: 0,
      openOverdueTotal: 0,
      unbilledTotal: 0,
    });
  });

  it('posts bill-now', (done) => {
    service.billNow({ userId: 'user-1' }).subscribe((res) => {
      expect(res.queued).toBe(true);
      expect(res.userCount).toBe(1);
      done();
    });
    const req = httpMock.expectOne(`${apiUrl}/admin/billing/bill-now`);

    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual({ userId: 'user-1' });
    req.flush({ queued: true, requestId: 'req-1', userCount: 1 });
  });

  it('lists invoices with query params', (done) => {
    service.listOpenOverdue({ limit: 10, offset: 0, search: 'INV', userId: 'user-1' }).subscribe((res) => {
      expect(res.total).toBe(1);
      done();
    });
    const req = httpMock.expectOne((r) => r.url === `${apiUrl}/admin/billing/invoices`);

    expect(req.request.params.get('search')).toBe('INV');
    expect(req.request.params.get('userId')).toBe('user-1');
    req.flush({ items: [], total: 1, limit: 10, offset: 0 });
  });

  it('voids invoice', (done) => {
    service.voidInvoice('inv-1').subscribe((res) => {
      expect(res.id).toBe('inv-1');
      done();
    });
    const req = httpMock.expectOne(`${apiUrl}/admin/billing/invoices/inv-1/void`);

    expect(req.request.method).toBe('POST');
    req.flush({ id: 'inv-1', subscriptionId: 'sub-1', userId: 'user-1', status: 'voided' });
  });

  it('marks invoice paid', (done) => {
    service.markPaid('inv-1', { reason: 'manual' }).subscribe((res) => {
      expect(res.status).toBe('paid');
      done();
    });
    const req = httpMock.expectOne(`${apiUrl}/admin/billing/invoices/inv-1/mark-paid`);

    expect(req.request.body).toEqual({ reason: 'manual' });
    req.flush({ id: 'inv-1', subscriptionId: 'sub-1', userId: 'user-1', status: 'paid' });
  });

  it('marks invoice unpaid', (done) => {
    service.markUnpaid('inv-1').subscribe((res) => {
      expect(res.status).toBe('issued');
      done();
    });
    const req = httpMock.expectOne(`${apiUrl}/admin/billing/invoices/inv-1/mark-unpaid`);

    expect(req.request.body).toEqual({});
    req.flush({ id: 'inv-1', subscriptionId: 'sub-1', userId: 'user-1', status: 'issued' });
  });

  it('marks invoice partially paid with an amount', (done) => {
    service.markPaid('inv-1', { amount: 40 }).subscribe((res) => {
      expect(res.status).toBe('partially_paid');
      done();
    });
    const req = httpMock.expectOne(`${apiUrl}/admin/billing/invoices/inv-1/mark-paid`);

    expect(req.request.body).toEqual({ amount: 40 });
    req.flush({ id: 'inv-1', userId: 'user-1', status: 'partially_paid' });
  });

  it('writes off an invoice', (done) => {
    service.writeOffInvoice('inv-1', { reason: 'insolvent' }).subscribe((res) => {
      expect(res.status).toBe('written_off');
      done();
    });
    const req = httpMock.expectOne(`${apiUrl}/admin/billing/invoices/inv-1/write-off`);

    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual({ reason: 'insolvent' });
    req.flush({ id: 'inv-1', userId: 'user-1', status: 'written_off' });
  });

  it('records a refund', (done) => {
    service.refundInvoice('inv-1').subscribe((res) => {
      expect(res.balance).toBe(0);
      done();
    });
    const req = httpMock.expectOne(`${apiUrl}/admin/billing/invoices/inv-1/refund`);

    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual({});
    req.flush({ id: 'inv-1', userId: 'user-1', status: 'paid', balance: 0 });
  });

  it('lists invoice settlements', (done) => {
    service.listInvoiceSettlements('inv-1').subscribe((res) => {
      expect(res).toHaveLength(1);
      done();
    });
    const req = httpMock.expectOne(`${apiUrl}/admin/billing/invoices/inv-1/settlements`);

    expect(req.request.method).toBe('GET');
    req.flush([
      { id: 's-1', type: 'payment', amount: 10, currency: 'EUR', occurredAt: '', source: 'manual', createdAt: '' },
    ]);
  });

  it('spools the e-invoice xml', fakeAsync(() => {
    const blob = new Blob(['<Invoice/>']);
    let res: Blob | undefined;

    service.downloadInvoiceEinvoice('inv-1').subscribe((value) => (res = value));

    const req = httpMock.expectOne(`${apiUrl}/admin/billing/invoices/inv-1/documents/spool`);

    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual({ variant: 'einvoice' });
    req.flush({ id: 'job-1', status: 'queued', hasFile: false });
    tick(0);
    httpMock
      .expectOne(`${apiUrl}/admin/billing/spooler/jobs/job-1`)
      .flush({ id: 'job-1', status: 'completed', hasFile: true });
    httpMock.expectOne(`${apiUrl}/admin/billing/spooler/jobs/job-1/file`).flush(blob);

    expect(res).toBe(blob);
  }));

  it('lists audit logs', (done) => {
    service.listAuditLogs('inv-1', 20, 0).subscribe((res) => {
      expect(res.total).toBe(1);
      done();
    });
    const req = httpMock.expectOne((r) => r.url === `${apiUrl}/admin/billing/invoices/inv-1/audit-logs`);

    expect(req.request.params.get('limit')).toBe('20');
    expect(req.request.params.get('offset')).toBe('0');
    req.flush({ items: [], total: 1, limit: 20, offset: 0 });
  });

  it('gets statistics summary', (done) => {
    service
      .getStatisticsSummary({ from: '2024-01-01', to: '2024-01-31', groupBy: 'day', userId: 'user-1' })
      .subscribe((res) => {
        expect(res.totalGross).toBe(100);
        done();
      });
    const req = httpMock.expectOne((r) => r.url === `${apiUrl}/admin/billing/statistics/summary`);

    expect(req.request.params.get('from')).toBe('2024-01-01');
    expect(req.request.params.get('groupBy')).toBe('day');
    req.flush({
      series: [],
      totalGross: 100,
      paidCount: 1,
      from: '2024-01-01',
      to: '2024-01-31',
      groupBy: 'day',
    });
  });

  it('gets statistics by product', (done) => {
    service.getStatisticsByProduct({ from: '2024-01-01', to: '2024-01-31' }).subscribe((res) => {
      expect(res.totalGross).toBe(50);
      done();
    });
    const req = httpMock.expectOne((r) => r.url === `${apiUrl}/admin/billing/statistics/by-product`);

    expect(req.request.params.get('from')).toBe('2024-01-01');
    req.flush({ items: [], totalGross: 50, from: '2024-01-01', to: '2024-01-31' });
  });

  it('gets statistics by country', (done) => {
    service.getStatisticsByCountry({ from: '2024-01-01', to: '2024-01-31' }).subscribe((res) => {
      expect(res.totalGross).toBe(75);
      done();
    });
    const req = httpMock.expectOne((r) => r.url === `${apiUrl}/admin/billing/statistics/by-country`);

    expect(req.request.params.get('from')).toBe('2024-01-01');
    req.flush({
      items: [{ countryCode: 'DE', countryName: 'Germany', totalGross: 75 }],
      totalGross: 75,
      from: '2024-01-01',
      to: '2024-01-31',
    });
  });

  it('lists user subscriptions', (done) => {
    const userId = '11111111-1111-4111-8111-111111111111';

    service.listUserSubscriptions(userId, { limit: 100 }).subscribe((res) => {
      expect(res).toEqual([{ id: 'sub-1', number: 'SUB-001', planId: 'plan-1', userId, status: 'active' }]);
      done();
    });
    const req = httpMock.expectOne(
      (request) => request.url === `${apiUrl}/admin/billing/users/${userId}/subscriptions`,
    );

    expect(req.request.method).toBe('GET');
    expect(req.request.params.get('limit')).toBe('100');
    req.flush([{ id: 'sub-1', number: 'SUB-001', planId: 'plan-1', userId, status: 'active' }]);
  });

  it('creates manual invoice', (done) => {
    const dto = {
      userId: 'user-1',
      lineItems: [{ description: 'Consulting', quantity: 1, unitPriceNet: 100, taxCategory: 'standard' as const }],
    };

    service.createManualInvoice(dto).subscribe((res) => {
      expect(res.id).toBe('inv-manual-1');
      done();
    });
    const req = httpMock.expectOne(`${apiUrl}/admin/billing/invoices/manual`);

    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual(dto);
    req.flush({ id: 'inv-manual-1', userId: 'user-1', status: 'draft', lineItems: [], taxBreakdown: [] });
  });

  it('gets manual invoice detail', (done) => {
    service.getManualInvoiceDetail('inv-manual-1').subscribe((res) => {
      expect(res.id).toBe('inv-manual-1');
      done();
    });
    const req = httpMock.expectOne(`${apiUrl}/admin/billing/invoices/inv-manual-1`);

    expect(req.request.method).toBe('GET');
    req.flush({ id: 'inv-manual-1', userId: 'user-1', status: 'draft', lineItems: [], taxBreakdown: [] });
  });

  it('updates manual invoice', (done) => {
    const dto = {
      lineItems: [{ description: 'Updated', quantity: 2, unitPriceNet: 50, taxCategory: 'standard' as const }],
    };

    service.updateManualInvoice('inv-manual-1', dto).subscribe((res) => {
      expect(res.status).toBe('draft');
      done();
    });
    const req = httpMock.expectOne(`${apiUrl}/admin/billing/invoices/inv-manual-1`);

    expect(req.request.method).toBe('POST');
    req.flush({ id: 'inv-manual-1', userId: 'user-1', status: 'draft', lineItems: [], taxBreakdown: [] });
  });

  it('issues manual invoice', (done) => {
    service.issueManualInvoice('inv-manual-1', { dueInDays: 14 }).subscribe((res) => {
      expect(res.status).toBe('issued');
      done();
    });
    const req = httpMock.expectOne(`${apiUrl}/admin/billing/invoices/inv-manual-1/issue`);

    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual({ dueInDays: 14 });
    req.flush({ id: 'inv-manual-1', userId: 'user-1', status: 'issued', lineItems: [], taxBreakdown: [] });
  });

  it('deletes manual invoice', (done) => {
    service.deleteManualInvoice('inv-manual-1').subscribe((res) => {
      expect(res).toBeNull();
      done();
    });
    const req = httpMock.expectOne(`${apiUrl}/admin/billing/invoices/inv-manual-1`);

    expect(req.request.method).toBe('DELETE');
    req.flush(null);
  });

  it('spools the invoice pdf by ref', fakeAsync(() => {
    const blob = new Blob(['pdf']);
    let res: Blob | undefined;

    service.downloadInvoicePdf('inv-manual-1').subscribe((value) => (res = value));

    const req = httpMock.expectOne(`${apiUrl}/admin/billing/invoices/inv-manual-1/documents/spool`);

    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual({ variant: 'invoice' });
    req.flush({ id: 'job-1', status: 'queued', hasFile: false });
    tick(0);
    httpMock
      .expectOne(`${apiUrl}/admin/billing/spooler/jobs/job-1`)
      .flush({ id: 'job-1', status: 'completed', hasFile: true });
    httpMock.expectOne(`${apiUrl}/admin/billing/spooler/jobs/job-1/file`).flush(blob);

    expect(res).toBe(blob);
  }));

  it('spools the void document pdf by ref', fakeAsync(() => {
    const blob = new Blob(['void-pdf']);
    let res: Blob | undefined;

    service.downloadVoidDocumentPdf('inv-manual-1').subscribe((value) => (res = value));

    const req = httpMock.expectOne(`${apiUrl}/admin/billing/invoices/inv-manual-1/documents/spool`);

    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual({ variant: 'void' });
    req.flush({ id: 'job-1', status: 'queued', hasFile: false });
    tick(0);
    httpMock
      .expectOne(`${apiUrl}/admin/billing/spooler/jobs/job-1`)
      .flush({ id: 'job-1', status: 'completed', hasFile: true });
    httpMock.expectOne(`${apiUrl}/admin/billing/spooler/jobs/job-1/file`).flush(blob);

    expect(res).toBe(blob);
  }));

  it('spools the effort report pdf of an invoice', fakeAsync(() => {
    const blob = new Blob(['effort-report']);
    let res: Blob | undefined;

    service.downloadEffortReportPdf('inv-manual-1').subscribe((value) => (res = value));

    const req = httpMock.expectOne(`${apiUrl}/admin/billing/invoices/inv-manual-1/documents/spool`);

    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual({ variant: 'effort_report' });
    req.flush({ id: 'job-1', status: 'queued', hasFile: false });
    tick(0);
    httpMock
      .expectOne(`${apiUrl}/admin/billing/spooler/jobs/job-1`)
      .flush({ id: 'job-1', status: 'completed', hasFile: true });
    httpMock.expectOne(`${apiUrl}/admin/billing/spooler/jobs/job-1/file`).flush(blob);

    expect(res).toBe(blob);
  }));

  it('gets the admin overview with tenant and range params', (done) => {
    service
      .getOverview({ viewTenantId: 'all', from: '2026-11-01', to: '2026-11-30', groupBy: 'month' })
      .subscribe((res) => {
        expect(res.scope).toBe('all');
        done();
      });
    const req = httpMock.expectOne(
      (r) =>
        r.url === `${apiUrl}/admin/billing/overview` &&
        r.params.get('viewTenantId') === 'all' &&
        r.params.get('from') === '2026-11-01' &&
        r.params.get('to') === '2026-11-30' &&
        r.params.get('groupBy') === 'month',
    );

    expect(req.request.method).toBe('GET');
    req.flush({ scope: 'all', tenants: [], combined: { metrics: {}, series: [] } });
  });

  it('omits an empty viewTenantId from the overview request', (done) => {
    service.getOverview({ viewTenantId: null }).subscribe(() => done());
    const req = httpMock.expectOne((r) => r.url === `${apiUrl}/admin/billing/overview`);

    expect(req.request.params.keys()).toEqual([]);
    req.flush({ scope: 'tenant', tenants: [], combined: { metrics: {}, series: [] } });
  });

  it('gets billing capabilities', (done) => {
    service.getCapabilities().subscribe((res) => {
      expect(res.datevExportEnabled).toBe(true);
      expect(res.unifiedExportAllowed).toBe(false);
      done();
    });
    const req = httpMock.expectOne(`${apiUrl}/admin/billing/capabilities`);

    expect(req.request.method).toBe('GET');
    req.flush({
      datevExportEnabled: true,
      unifiedExportAllowed: false,
      globalViewsAllowed: false,
      viewableTenants: ['default'],
      fileSigningEnabled: true,
    });
  });

  it('verifies admin file via multipart upload', (done) => {
    const file = new File([new Uint8Array([1, 2, 3])], 'check.pdf', { type: 'application/pdf' });

    service.verifyAdminFile(file).subscribe((res) => {
      expect(res.verdict).toBe('authentic');
      done();
    });

    const req = httpMock.expectOne(`${apiUrl}/admin/billing/files/verify`);

    expect(req.request.method).toBe('POST');
    expect(req.request.body).toBeInstanceOf(FormData);
    req.flush({ verdict: 'authentic', contentSha256: 'a'.repeat(64) });
  });

  it('downloads admin file by document id', (done) => {
    service.downloadAdminFileByDocumentId('abcdef1').subscribe((res) => {
      expect(res.fileName).toBe('invoice.pdf');
      expect(res.blob.size).toBeGreaterThan(0);
      done();
    });

    const req = httpMock.expectOne(
      (request) =>
        request.url === `${apiUrl}/admin/billing/files/by-document-id` &&
        request.params.get('documentId') === 'abcdef1',
    );

    expect(req.request.method).toBe('GET');
    req.flush(new Blob(['pdf']), {
      headers: { 'Content-Disposition': 'attachment; filename="invoice.pdf"' },
    });
  });

  it('lists datev exports with query params', (done) => {
    service.listDatevExports({ scope: 'tenant', year: 2026, limit: 10, offset: 0 }).subscribe((res) => {
      expect(res.items).toHaveLength(1);
      done();
    });
    const req = httpMock.expectOne(
      (request) =>
        request.url === `${apiUrl}/admin/billing/datev-exports` &&
        request.params.get('scope') === 'tenant' &&
        request.params.get('year') === '2026' &&
        request.params.get('limit') === '10' &&
        request.params.get('offset') === '0',
    );

    expect(req.request.method).toBe('GET');
    req.flush({
      items: [
        {
          id: 'exp-1',
          scope: 'tenant',
          tenantId: 'default',
          periodYear: 2026,
          periodMonth: 1,
          status: 'completed',
          bookingCount: 1,
          invoiceCount: 1,
          debtorCount: 1,
          createdAt: '2026-02-01T00:00:00Z',
        },
      ],
      total: 1,
      limit: 10,
      offset: 0,
    });
  });

  it('triggers datev export', (done) => {
    service.triggerDatevExport({ year: 2026, month: 1 }).subscribe((res) => {
      expect(res.queued).toBe(true);
      done();
    });
    const req = httpMock.expectOne(`${apiUrl}/admin/billing/datev-exports`);

    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual({ year: 2026, month: 1 });
    req.flush({ queued: true, scope: 'tenant', year: 2026, month: 1 });
  });

  it('spools the datev export zip', fakeAsync(() => {
    const blob = new Blob(['zip']);
    let res: Blob | undefined;

    service.downloadDatevExport('exp-1', ' all ').subscribe((value) => (res = value));

    const req = httpMock.expectOne(`${apiUrl}/admin/billing/datev-exports/exp-1/download/spool`);

    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual({ viewTenantId: 'all' });
    req.flush({ id: 'job-1', status: 'queued', hasFile: false });
    tick(0);
    httpMock
      .expectOne(`${apiUrl}/admin/billing/spooler/jobs/job-1`)
      .flush({ id: 'job-1', status: 'completed', hasFile: true });
    httpMock.expectOne(`${apiUrl}/admin/billing/spooler/jobs/job-1/file`).flush(blob);

    expect(res).toBe(blob);
  }));

  it('surfaces a failed spool job as SpoolJobFailedError', fakeAsync(() => {
    let error: unknown;

    service.downloadInvoicePdf('inv-1').subscribe({ error: (err) => (error = err) });
    httpMock
      .expectOne(`${apiUrl}/admin/billing/invoices/inv-1/documents/spool`)
      .flush({ id: 'job-1', status: 'queued', hasFile: false });
    tick(0);
    httpMock
      .expectOne(`${apiUrl}/admin/billing/spooler/jobs/job-1`)
      .flush({ id: 'job-1', status: 'failed', hasFile: false, error: 'Renderer unavailable' });

    expect(error).toBeInstanceOf(SpoolJobFailedError);
    expect((error as Error).message).toBe('Renderer unavailable');
  }));

  describe('subscription meter entries', () => {
    const entry = {
      id: 'entry-1',
      subscriptionId: 'sub-1',
      meterId: 'meter-1',
      value: 50,
      attachmentType: 'plan' as const,
      periodStart: '2026-01-01T00:00:00Z',
      periodEnd: '2026-01-31T23:59:59Z',
      usageSource: 'admin',
      usagePayload: {},
      createdAt: '2026-01-15T00:00:00Z',
    };

    it('lists one page of meter entries with limit / offset', (done) => {
      const page = { items: [entry], total: 26, limit: 25, offset: 25 };

      service.listSubscriptionMeterEntries('sub-1', { limit: 25, offset: 25 }).subscribe((response) => {
        expect(response).toEqual(page);
        done();
      });

      const req = httpMock.expectOne(`${apiUrl}/admin/billing/subscriptions/sub-1/meter-entries?limit=25&offset=25`);

      expect(req.request.method).toBe('GET');
      req.flush(page);
    });

    it('creates a meter entry', (done) => {
      const dto = {
        meterId: 'meter-1',
        value: 50,
        attachmentType: 'plan' as const,
        periodStart: '2026-01-01T00:00:00Z',
        periodEnd: '2026-01-31T23:59:59Z',
      };

      service.createSubscriptionMeterEntry('sub-1', dto).subscribe((created) => {
        expect(created).toEqual(entry);
        done();
      });

      const req = httpMock.expectOne(`${apiUrl}/admin/billing/subscriptions/sub-1/meter-entries`);

      expect(req.request.method).toBe('POST');
      expect(req.request.body).toEqual(dto);
      req.flush(entry);
    });

    it('updates a meter entry', (done) => {
      service.updateSubscriptionMeterEntry('sub-1', 'entry-1', { value: 60 }).subscribe((updated) => {
        expect(updated.value).toBe(60);
        done();
      });

      const req = httpMock.expectOne(`${apiUrl}/admin/billing/subscriptions/sub-1/meter-entries/entry-1`);

      expect(req.request.method).toBe('POST');
      expect(req.request.body).toEqual({ value: 60 });
      req.flush({ ...entry, value: 60 });
    });

    it('deletes a meter entry', (done) => {
      service.deleteSubscriptionMeterEntry('sub-1', 'entry-1').subscribe(() => done());

      const req = httpMock.expectOne(`${apiUrl}/admin/billing/subscriptions/sub-1/meter-entries/entry-1`);

      expect(req.request.method).toBe('DELETE');
      req.flush(null);
    });
  });

  it('suspends and unsuspends a subscription item', () => {
    service.suspendAdminSubscriptionItem('sub-1', 'item-1', { reason: 'Abuse report' }).subscribe();
    service.unsuspendAdminSubscriptionItem('sub-1', 'item-1').subscribe();

    const suspend = httpMock.expectOne(`${apiUrl}/admin/billing/subscriptions/sub-1/items/item-1/actions/suspend`);

    expect(suspend.request.method).toBe('POST');
    expect(suspend.request.body).toEqual({ reason: 'Abuse report' });
    suspend.flush({ itemId: 'item-1', suspended: true, providerApplied: true });

    const unsuspend = httpMock.expectOne(`${apiUrl}/admin/billing/subscriptions/sub-1/items/item-1/actions/unsuspend`);

    expect(unsuspend.request.method).toBe('POST');
    unsuspend.flush({ itemId: 'item-1', suspended: false, providerApplied: true });
  });

  it('gets the dunning statistics with period, grouping and customer filter', () => {
    service.getStatisticsDunning({ from: '2024-01-01', to: '2024-01-31', groupBy: 'month', userId: 'u-1' }).subscribe();

    const req = httpMock.expectOne((r) => r.url === `${apiUrl}/admin/billing/statistics/dunning`);

    expect(req.request.params.get('from')).toBe('2024-01-01');
    expect(req.request.params.get('groupBy')).toBe('month');
    expect(req.request.params.get('userId')).toBe('u-1');
    req.flush({
      series: [],
      totals: {},
      byLevel: [],
      levelCount: 3,
      from: '2024-01-01',
      to: '2024-01-31',
      groupBy: 'month',
    });
  });
});
