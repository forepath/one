import { DatePipe } from '@angular/common';
import { ApplicationRef, ChangeDetectorRef } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, Router } from '@angular/router';
import {
  InvoicesFacade,
  InvoicesService,
  SubscriptionsFacade,
} from '@forepath/decabill/frontend/data-access-billing-console';
import { AuthenticationFacade } from '@forepath/identity/frontend';
import { NotifyService } from '@forepath/shared/frontend/data-access-notification-center';
import { BehaviorSubject, of, throwError } from 'rxjs';

import { InvoicesComponent } from './invoices.component';

jest.mock('../billing-country-options', () => ({ getCountryDisplayName: (code: string) => code }));

/** Facade stub: unknown members are spies returning `of([])` that can also be subscribed to. */
function stub(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return new Proxy(overrides, {
    get: (target, key) => {
      if (typeof key !== 'string' || key === 'then') return undefined;

      if (!(key in target)) {
        const fn = jest.fn(() => of([]));

        Object.assign(fn, {
          subscribe: (...args: unknown[]) => (of([]).subscribe as (...a: unknown[]) => unknown)(...args),
          pipe: (...ops: unknown[]) => (of([]).pipe as (...o: unknown[]) => unknown)(...ops),
        });
        target[key] = fn;
      }

      return target[key];
    },
  });
}

describe('InvoicesComponent (bulk Download PDFs)', () => {
  let facade: Record<string, unknown>;
  let invoicesService: Record<string, jest.Mock>;
  let component: InvoicesComponent;
  let notify: Record<string, jest.Mock>;
  let creating$: BehaviorSubject<boolean>;
  let paying$: BehaviorSubject<string | null>;
  let mutationError$: BehaviorSubject<string | null>;
  let queryParams: Record<string, string>;
  const create = () => {
    TestBed.configureTestingModule({
      providers: [
        DatePipe,
        { provide: ChangeDetectorRef, useValue: { markForCheck: jest.fn(), detectChanges: jest.fn() } },
        { provide: ActivatedRoute, useValue: { snapshot: { queryParamMap: convertToParamMap(queryParams) } } },
        { provide: Router, useValue: { navigate: jest.fn(() => Promise.resolve(true)) } },
        { provide: InvoicesFacade, useValue: facade },
        { provide: InvoicesService, useValue: invoicesService },
        { provide: SubscriptionsFacade, useValue: stub() },
        { provide: AuthenticationFacade, useValue: stub({ users$: of([]) }) },
        { provide: NotifyService, useValue: notify },
      ],
    });
    component = TestBed.runInInjectionContext(() => new InvoicesComponent());
  };

  beforeEach(() => {
    notify = {
      success: jest.fn(),
      error: jest.fn(),
      info: jest.fn(),
      warning: jest.fn(),
      result: jest.fn(),
      notify: jest.fn(),
    };
    creating$ = new BehaviorSubject(false);
    paying$ = new BehaviorSubject<string | null>(null);
    mutationError$ = new BehaviorSubject<string | null>(null);
    queryParams = {};
    Object.assign(URL, { createObjectURL: jest.fn(() => 'blob:x'), revokeObjectURL: jest.fn() });
    facade = stub({
      getOpenOverdueList$: jest.fn(() =>
        of([
          { id: 'i1', invoiceNumber: 'INV-1', subscriptionId: 's1', status: 'issued', canDownload: true },
          { id: 'i2', invoiceNumber: 'INV-2', subscriptionId: 's1', status: 'overdue', canDownload: true },
          { id: 'i3', invoiceNumber: 'INV-3', subscriptionId: 's1', status: 'issued', canDownload: false },
        ]),
      ),
      downloadInvoicePdf: jest.fn(),
      getInvoicesCreating$: jest.fn(() => creating$),
      getPayingInvoiceRefId$: jest.fn(() => paying$),
      getInvoicesMutationError$: jest.fn(() => mutationError$),
      getInvoicesError$: jest.fn(() => of(null)),
    });
    invoicesService = {
      getInvoiceDunning: jest.fn(() =>
        of({ invoiceId: 'i2', level: 2, status: 'active', notices: [{ id: 'n1', number: 'M-1' }] }),
      ),
      downloadDunningNoticePdf: jest.fn(() => of(new Blob(['%PDF']))),
    };
    create();
  });

  it('downloads one PDF per selected downloadable invoice with per-item results (incl. denied)', async () => {
    (facade['downloadInvoicePdf'] as jest.Mock).mockImplementation((_sub: string, id: string) =>
      id === 'i2' ? throwError(() => ({ status: 403 })) : of(new Blob(['%PDF'])),
    );

    await component.downloadSelected(['i1', 'i2', 'i3']);

    expect(facade['downloadInvoicePdf']).toHaveBeenCalledTimes(2);
    expect(facade['downloadInvoicePdf']).toHaveBeenCalledWith('s1', 'i1');
    const summary = notify['result'].mock.calls[0][0];

    expect(summary.message).toContain('1 done');
    expect(summary.message).toContain('1 not allowed');
  });

  it('toasts create / payment start failures and a created invoice (load errors stay inline)', () => {
    component.ngOnInit();

    creating$.next(true);
    mutationError$.next('Create failed');
    creating$.next(false);
    expect(notify['error']).toHaveBeenCalledWith('Create failed');

    paying$.next('i1');
    mutationError$.next('Provider down');
    paying$.next(null);
    expect(notify['error']).toHaveBeenCalledWith('Provider down');

    mutationError$.next(null);
    creating$.next(true);
    creating$.next(false);
    expect(notify['success']).toHaveBeenCalledWith('Invoice created.');
  });

  it('toasts a canceled payment return instead of an inline alert', () => {
    TestBed.resetTestingModule();
    queryParams = { payment: 'cancel' };
    create();
    component.ngOnInit();

    expect(notify['warning']).toHaveBeenCalledWith(expect.stringContaining('Payment was canceled'));
    expect(component.paymentReturnFeedback).toBeNull();
  });

  it("uses the server-side minimum check (EUR at today's rate) for foreign-currency invoices", () => {
    const usd = { id: 'u1', balance: 1.2, canPay: false, belowMinimumPayment: true } as never;
    const large = { id: 'u2', balance: 0.5, canPay: true, belowMinimumPayment: false } as never;

    expect(component.isBelowMinimumPaymentAmount(usd)).toBe(true);
    expect(component.payButtonTitle(usd)).toContain('1.00');
    expect(component.isBelowMinimumPaymentAmount(large)).toBe(false);
    // Older responses without the flag: local comparison with the minimum
    expect(component.isBelowMinimumPaymentAmount({ id: 'x', balance: 0.5, canPay: false } as never)).toBe(true);
  });

  it('preview Download saves the previewed invoice PDF for the subscription it was opened with', () => {
    const click = jest.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);

    (facade['downloadInvoicePdf'] as jest.Mock).mockReturnValue(of(new Blob(['%PDF'])));
    component.openPreview('s1', { id: 'i1', subscriptionId: 's1', canDownload: true } as never);

    component.downloadPreviewInvoice({ id: 'i1', invoiceNumber: 'INV-1', canDownload: true } as never);
    expect(facade['downloadInvoicePdf']).toHaveBeenCalledWith('s1', 'i1');

    component.downloadPreviewInvoice({ id: 'i3', canDownload: false } as never);
    expect(facade['downloadInvoicePdf']).toHaveBeenCalledTimes(1);
    expect(click).toHaveBeenCalledTimes(1);
    click.mockRestore();
  });

  it('loads one server page of the shown tab only (hasNext list) and the other tab on switch', () => {
    const appRef = TestBed.inject(ApplicationRef);

    appRef.tick();
    expect(facade['loadOpenOverdueInvoices']).toHaveBeenCalledWith({ search: undefined, page: 1, pageSize: 25 });
    expect(facade['loadHistoryInvoices']).not.toHaveBeenCalled();

    component.openPaging.page.set(2);
    appRef.tick();
    expect(facade['loadOpenOverdueInvoices']).toHaveBeenLastCalledWith({ search: undefined, page: 2, pageSize: 25 });

    component.onMobilePanelTabChange('history');
    appRef.tick();
    expect(facade['loadHistoryInvoices']).toHaveBeenCalledWith({ search: undefined, page: 1, pageSize: 25 });
  });

  it('downloads the e-invoice XML next to the PDF (row menu and preview)', () => {
    const click = jest.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);

    facade['downloadEinvoiceXml'] = jest.fn(() => of(new Blob(['<Invoice/>'])));

    const menu = component.invoiceMenu({ id: 'i1', canDownload: true } as never).map((item) => item.id);

    expect(menu).toContain('download-einvoice');
    expect(component.invoiceMenu({ id: 'i3', canDownload: false } as never).map((item) => item.id)).not.toContain(
      'download-einvoice',
    );

    component.onInvoiceAction({ id: 'i1', invoiceNumber: 'INV-1', canDownload: true } as never, 'download-einvoice');
    expect(facade['downloadEinvoiceXml']).toHaveBeenCalledWith('i1');

    component.downloadEinvoice({ id: 'i3', canDownload: false } as never);
    expect(facade['downloadEinvoiceXml']).toHaveBeenCalledTimes(1);
    expect(click).toHaveBeenCalledTimes(1);
    click.mockRestore();
  });

  it('loads the dunning of a dunned invoice in the preview and downloads its notices', () => {
    component.openPreview(undefined, { id: 'i1', status: 'issued', canDownload: true } as never);
    expect(invoicesService['getInvoiceDunning']).not.toHaveBeenCalled();
    expect(component.previewDunning()).toBeNull();

    component.openPreview(undefined, {
      id: 'i2',
      status: 'overdue',
      dunningLevel: 2,
      dunningStatus: 'active',
    } as never);
    expect(invoicesService['getInvoiceDunning']).toHaveBeenCalledWith('i2');
    expect(component.previewDunning()?.level).toBe(2);

    component.onPreviewNoticeAction({ notice: { id: 'n1', number: 'M-1' } as never, action: 'download' });
    expect(invoicesService['downloadDunningNoticePdf']).toHaveBeenCalledWith('i2', 'n1');
  });
});
