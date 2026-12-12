import { TestBed } from '@angular/core/testing';
import type { InvoiceDunning } from '@forepath/decabill/frontend/data-access-billing-console';

import { dunningBadges } from '../dunning-labels';

import { InvoiceDunningSummaryComponent } from './invoice-dunning-summary.component';

const view = (patch: Partial<InvoiceDunning> = {}): InvoiceDunning => ({
  invoiceId: 'inv-1',
  invoiceNumber: 'R-1',
  status: 'in_collection',
  level: 3,
  currency: 'EUR',
  principalDue: 100,
  charges: { interest: 2, fees: 3, collected: 0, waived: 1, open: 4 },
  amountDue: 104,
  defaultSince: null,
  notices: [],
  collection: {
    caseNumber: 'IK-1',
    status: 'submitted',
    outcome: null,
    agencyName: 'Inkasso GmbH',
    handedOverAt: '2026-11-01T00:00:00Z',
  },
  ...patch,
});

describe('InvoiceDunningSummaryComponent', () => {
  function create(dunning: InvoiceDunning, admin = false): InvoiceDunningSummaryComponent {
    const fixture = TestBed.createComponent(InvoiceDunningSummaryComponent);

    fixture.componentRef.setInput('dunning', dunning);
    fixture.componentRef.setInput('admin', admin);

    return fixture.componentInstance;
  }

  it('lists the charges and tells customers where to pay once handed over', () => {
    const component = create(view());

    expect(component.items().map((item) => item.key)).toEqual([
      'principal',
      'interest',
      'fees',
      'waived',
      'open',
      'amountDue',
    ]);
    expect(component.collectionMessage()).toContain('Inkasso GmbH');
    expect(component.collectionMessage()).toContain('Please settle the claim with the collection agency.');
  });

  it('adds case details for admins', () => {
    const component = create(
      view({ status: 'paused', collection: null, pausedUntil: null, pauseReason: 'Dispute', interestRule: 'fixed' }),
      true,
    );
    const paused = component.items().find((item) => item.key === 'paused');

    expect(paused?.value).toBe('Resumed manually');
    expect(paused?.hint).toBe('Dispute');
    expect(component.items().some((item) => item.key === 'interestRule')).toBe(true);
  });

  it('shows level and status as separate badges', () => {
    expect(dunningBadges(2, 'active').map((badge) => badge.label)).toEqual(['Level 2', 'In dunning']);
    expect(dunningBadges(1, 'paused').map((badge) => badge.label)).toEqual(['Level 1', 'Paused']);
    expect(dunningBadges(0, 'in_collection').map((badge) => badge.label)).toEqual(['In collection']);
    expect(dunningBadges(3, null)).toEqual([]);
  });
});
