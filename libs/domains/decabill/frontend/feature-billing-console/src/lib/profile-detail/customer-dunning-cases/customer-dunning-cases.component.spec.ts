import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { AdminDunningService, type DunningCaseListItem } from '@forepath/decabill/frontend/data-access-billing-console';
import { NotifyService } from '@forepath/shared/frontend/data-access-notification-center';
import { of } from 'rxjs';

import { CustomerDunningCasesComponent } from './customer-dunning-cases.component';

jest.mock('../../billing-country-options', () => ({
  BILLING_COUNTRY_OPTIONS: [],
  DEFAULT_BILLING_COUNTRY_CODE: 'DE',
  getCountryDisplayName: (code: string) => code,
  withOptionalCountry: jest.requireActual('../../billing-country-default').withOptionalCountry,
}));

const row = (overrides: Partial<DunningCaseListItem> = {}): DunningCaseListItem =>
  ({
    caseId: 'c1',
    invoiceId: 'i1',
    invoiceNumber: 'INV-1',
    userId: 'u1',
    status: 'active',
    level: 1,
    levelCount: 3,
    chargesOpen: 5,
    collectionCaseId: null,
    ...overrides,
  }) as DunningCaseListItem;

describe('CustomerDunningCasesComponent', () => {
  let service: Record<string, jest.Mock>;
  let component: CustomerDunningCasesComponent;
  const notify = {
    success: jest.fn(),
    error: jest.fn(),
    info: jest.fn(),
    warning: jest.fn(),
    result: jest.fn(),
    notify: jest.fn(),
  };

  beforeEach(() => {
    service = {
      listCases: jest.fn().mockReturnValue(of({ items: [], total: 0 })),
      resume: jest.fn().mockReturnValue(of({})),
    };
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: AdminDunningService, useValue: service },
        { provide: NotifyService, useValue: notify },
      ],
    });
    // Logic only: the dunning / collection modals need the app's facades.
    TestBed.overrideComponent(CustomerDunningCasesComponent, { set: { template: '' } });
    const fixture = TestBed.createComponent(CustomerDunningCasesComponent);

    fixture.componentRef.setInput('userId', 'u1');
    component = fixture.componentInstance;
  });

  it('loads the cases of the customer', () => {
    component.load({ limit: 25, offset: 0 }).subscribe();
    expect(service['listCases']).toHaveBeenCalledWith({ limit: 25, offset: 0, view: 'all', userId: 'u1' });
  });

  it('offers the dunning page actions by status', () => {
    expect(component.rowMenu(row()).map((item) => item.id)).toEqual([
      'dunning',
      'issue',
      'pause',
      'waive',
      'handover',
      'open-invoice',
      'copy-id',
    ]);
    expect(component.rowMenu(row({ status: 'paused' })).map((item) => item.id)).toContain('resume');
    expect(component.rowMenu(row({ collectionCaseId: 'cc1' })).map((item) => item.id)).toContain('collection');
  });

  it('opens the dunning modal with the chosen action and resumes paused cases', () => {
    component.onRowAction(row(), 'pause');
    expect(component.dunningOpen()).toBe(true);
    expect(component.dunningStart()).toBe('pause');
    expect(component.dunningInvoiceId()).toBe('i1');

    component.onRowAction(row({ status: 'paused' }), 'resume');
    expect(service['resume']).toHaveBeenCalledWith('i1');
    expect(notify.success).toHaveBeenCalledWith('Dunning resumed.');

    component.onRowAction(row({ collectionCaseId: 'cc1' }), 'collection');
    expect(component.collectionOpen()).toBe(true);
    expect(component.collectionCaseId()).toBe('cc1');
  });
});
