import { TestBed } from '@angular/core/testing';
import { AdminDunningService, type CollectionCase } from '@forepath/decabill/frontend/data-access-billing-console';
import { of } from 'rxjs';

import { CollectionCaseModalComponent } from './collection-case-modal.component';

const detail = (patch: Partial<CollectionCase> = {}): CollectionCase =>
  ({
    id: 'cc-1',
    number: 'IK-1',
    invoiceId: 'inv-1',
    invoiceNumber: 'R-1',
    status: 'submitted',
    outcome: null,
    currency: 'EUR',
    principalAmount: 100,
    chargesAmount: 5,
    recoveredAmount: 0,
    commissionAmount: 0,
    handedOverAt: '2026-11-01T00:00:00Z',
    hasCaseFile: true,
    events: [
      {
        id: 'e1',
        type: 'handover',
        amount: null,
        commission: null,
        occurredAt: '2026-11-01',
        note: null,
        externalRef: null,
      },
      {
        id: 'e2',
        type: 'submitted',
        amount: null,
        commission: null,
        occurredAt: '2026-11-02',
        note: null,
        externalRef: null,
      },
    ],
    ...patch,
  }) as CollectionCase;

describe('CollectionCaseModalComponent', () => {
  let service: Record<string, jest.Mock>;
  let component: CollectionCaseModalComponent;

  beforeEach(() => {
    service = {
      getCollectionCase: jest.fn(() => of(detail())),
      recordPayout: jest.fn(() => of(detail({ recoveredAmount: 50 }))),
      close: jest.fn(() => of(detail({ status: 'closed', outcome: 'withdrawn' }))),
      addNote: jest.fn(() => of(detail())),
    };
    TestBed.configureTestingModule({ providers: [{ provide: AdminDunningService, useValue: service }] });
    component = TestBed.runInInjectionContext(() => new CollectionCaseModalComponent());
    (component as unknown as { load: (id: string) => void }).load('cc-1');
    (component as unknown as { caseId: () => string }).caseId = () => 'cc-1';
  });

  it('shows the newest events first', () => {
    expect(component.events().map((event) => event.id)).toEqual(['e2', 'e1']);
    expect(component.title()).toBe('Collection case IK-1');
  });

  it('records payouts with numbers and optional fields only', () => {
    component.showForm('payout');
    component.payoutAmount = '50,00';
    component.payoutCommission = '';
    component.payoutDate = '2026-11-30';
    component.payoutReference = ' AB-1 ';
    component.submit();

    expect(service['recordPayout']).toHaveBeenCalledWith('cc-1', {
      amount: 50,
      occurredAt: '2026-11-30',
      reference: 'AB-1',
    });
    expect(component.detail()?.recoveredAmount).toBe(50);
  });

  it('requires a payout amount and closes with the chosen outcome', () => {
    component.showForm('payout');
    component.payoutAmount = '';
    component.submit();
    expect(service['recordPayout']).not.toHaveBeenCalled();
    expect(component.error()).toBe('Enter the amount collected.');

    component.showForm('close');
    component.closeOutcome = 'withdrawn';
    component.closeNote = 'Paid directly';
    component.submit();
    expect(service['close']).toHaveBeenCalledWith('cc-1', { outcome: 'withdrawn', note: 'Paid directly' });
    expect(component.isClosed()).toBe(true);
  });
});
