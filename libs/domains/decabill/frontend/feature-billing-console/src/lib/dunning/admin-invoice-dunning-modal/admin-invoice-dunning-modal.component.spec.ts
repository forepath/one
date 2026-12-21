import { TestBed } from '@angular/core/testing';
import {
  AdminDunningService,
  BillingCapabilitiesFacade,
  type InvoiceDunning,
} from '@forepath/decabill/frontend/data-access-billing-console';
import { NotifyService } from '@forepath/shared/frontend/data-access-notification-center';
import { of } from 'rxjs';

import { AdminInvoiceDunningModalComponent } from './admin-invoice-dunning-modal.component';

const view = (patch: Partial<InvoiceDunning> = {}): InvoiceDunning => ({
  invoiceId: 'inv-1',
  invoiceNumber: 'R-1',
  status: 'active',
  level: 1,
  currency: 'EUR',
  principalDue: 100,
  charges: { interest: 1, fees: 0, collected: 0, waived: 0, open: 1 },
  amountDue: 101,
  defaultSince: '2026-11-20',
  notices: [
    {
      id: 'n-1',
      number: 'M-1',
      level: 1,
      levelName: 'Payment reminder',
      noticeDate: '2026-11-20',
      deadline: '2026-11-30',
      currency: 'EUR',
      principalDue: 100,
      interestAmount: 0,
      feesAmount: 0,
      flatFeeAmount: 0,
      chargesOpen: 0,
      totalDue: 100,
      sentAt: null,
      sentVia: null,
      canSend: true,
    },
  ],
  collection: null,
  actions: { canIssueNotice: true, canPause: true, canResume: false, canWaive: true, canHandOver: false },
  ...patch,
});

describe('AdminInvoiceDunningModalComponent', () => {
  let service: Record<string, jest.Mock>;
  let postal: boolean;
  let component: AdminInvoiceDunningModalComponent;
  let notify: Record<string, jest.Mock>;

  beforeEach(() => {
    postal = true;
    notify = {
      success: jest.fn(),
      error: jest.fn(),
      info: jest.fn(),
      warning: jest.fn(),
      result: jest.fn(),
      notify: jest.fn(),
    };
    service = {
      getInvoiceDunning: jest.fn(() => of(view())),
      issueNotice: jest.fn(() =>
        of(view({ level: 2, notices: [...view().notices, { ...view().notices[0], id: 'n-2', level: 2 }] })),
      ),
      pause: jest.fn(() => of(view({ status: 'paused' }))),
      sendNoticeLetter: jest.fn(() => of({ noticeId: 'n-2', spoolJobId: 'j-1' })),
      markNoticeSent: jest.fn(() => of(view().notices[0])),
      downloadNoticePdf: jest.fn(() => of(new Blob(['%PDF']))),
      setCustomerBlocked: jest.fn(() => of({ userId: 'u-1', dunningBlocked: true })),
    };
    Object.assign(URL, { createObjectURL: jest.fn(() => 'blob:x'), revokeObjectURL: jest.fn() });
    TestBed.configureTestingModule({
      providers: [
        { provide: AdminDunningService, useValue: service },
        { provide: BillingCapabilitiesFacade, useValue: { postalDeliveryAvailable$: of(postal) } },
        { provide: NotifyService, useValue: notify },
      ],
    });
    component = TestBed.runInInjectionContext(() => new AdminInvoiceDunningModalComponent());
  });

  function load(): void {
    // Inputs are signals: load the invoice the way the open effect does.
    (component as unknown as { load: (id: string) => void }).load('inv-1');
    (component as unknown as { invoiceId: () => string }).invoiceId = () => 'inv-1';
  }

  it('pauses with the optional date and reason only', () => {
    load();
    component.showForm('pause');
    component.pauseUntil = '2026-12-31';
    component.pauseReason = '  ';
    component.submit();

    expect(service['pause']).toHaveBeenCalledWith('inv-1', { until: '2026-12-31' });
    expect(component.dunning()?.status).toBe('paused');
    expect(component.form()).toBeNull();
    expect(notify['success']).toHaveBeenCalledWith('Dunning paused.');
  });

  it('issues a letter notice without email, then sends the new notice as a letter', () => {
    load();
    component.showForm('issue');
    component.issueChannel = 'letter';
    component.submit();

    expect(service['issueNotice']).toHaveBeenCalledWith('inv-1', 'none', 2);
    expect(service['sendNoticeLetter']).toHaveBeenCalledWith('n-2');
    expect(service['getInvoiceDunning']).toHaveBeenCalledTimes(2);
  });

  it('downloads notices and marks them as sent on the chosen date', () => {
    load();
    const notice = view().notices[0];

    component.onNoticeAction({ notice, action: 'download' });
    expect(service['downloadNoticePdf']).toHaveBeenCalledWith('n-1');

    component.onNoticeAction({ notice, action: 'mark-sent' });
    expect(component.form()).toBe('mark-sent');
    component.markSentDate = '2026-11-21';
    component.submit();
    expect(service['markNoticeSent']).toHaveBeenCalledWith('n-1', '2026-11-21');
  });

  it('excludes the invoice owner from dunning and reloads the view', () => {
    // Input signals are replaced before the first read (computed values are memoized).
    (component as unknown as { userId: () => string }).userId = () => 'u-1';
    load();
    expect(component.canToggleCustomerBlock()).toBe(true);
    service['getInvoiceDunning'].mockReturnValue(of(view({ customerDunningBlocked: true })));

    component.showForm('customer-block');
    component.submit();

    expect(service['setCustomerBlocked']).toHaveBeenCalledWith('u-1', true);
    expect(component.customerBlocked()).toBe(true);
    expect(notify['success']).toHaveBeenCalledWith('The customer is excluded from dunning.');
  });
});
