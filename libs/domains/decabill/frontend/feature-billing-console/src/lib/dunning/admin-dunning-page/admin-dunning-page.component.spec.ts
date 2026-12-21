import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, Router } from '@angular/router';
import {
  AdminDunningService,
  BillingCapabilitiesFacade,
  type CollectionCase,
  type DunningCaseListItem,
} from '@forepath/decabill/frontend/data-access-billing-console';
import { NotifyService } from '@forepath/shared/frontend/data-access-notification-center';
import { BehaviorSubject, of, throwError } from 'rxjs';

import { AdminDunningPageComponent, dunningInvoiceLink } from './admin-dunning-page.component';

jest.mock('../../billing-country-options', () => ({ getCountryDisplayName: (code: string) => code }));

const caseRow = (patch: Partial<DunningCaseListItem> = {}): DunningCaseListItem => ({
  caseId: 'c-1',
  invoiceId: 'inv-1',
  invoiceNumber: 'R-1',
  userId: 'u-1',
  customerName: 'ACME',
  status: 'active',
  level: 1,
  levelCount: 3,
  nextActionOn: '2026-12-01',
  nextStep: 'notice',
  due: true,
  dueDate: '2026-11-01',
  currency: 'EUR',
  principalDue: 100,
  chargesOpen: 0,
  pausedUntil: null,
  collectionCaseId: null,
  updatedAt: '2026-12-01T00:00:00Z',
  ...patch,
});
const collectionRow = (patch: Partial<CollectionCase> = {}): CollectionCase =>
  ({
    id: 'cc-1',
    number: 'IK-1',
    invoiceId: 'inv-1',
    invoiceNumber: 'R-1',
    status: 'failed',
    hasCaseFile: true,
    currency: 'EUR',
    principalAmount: 100,
    chargesAmount: 5,
    recoveredAmount: 0,
    ...patch,
  }) as CollectionCase;

describe('AdminDunningPageComponent', () => {
  let service: Record<string, jest.Mock>;
  let router: { navigate: jest.Mock; navigateByUrl: jest.Mock };
  let params: BehaviorSubject<ReturnType<typeof convertToParamMap>>;
  let queryParams: BehaviorSubject<ReturnType<typeof convertToParamMap>>;
  let component: AdminDunningPageComponent;
  let notify: Record<string, jest.Mock>;

  beforeEach(() => {
    service = {
      getOverview: jest.fn(() =>
        of({
          mode: 'proposal',
          minAmount: 0,
          interestRule: 'de_bgb_288',
          flatFeeBusiness: true,
          orderBlockThreshold: '2',
          suspensionThreshold: 'collection',
          collection: { available: true, provider: 'manual', providerName: 'Manual', mode: 'manual', graceDays: 0 },
          levels: { defaults: true, levels: [] },
        }),
      ),
      listCases: jest.fn(() =>
        of({
          items: [caseRow()],
          total: 1,
          counts: { due: 2, active: 5, paused: 1, in_collection: 3, closed: 9 },
        }),
      ),
      listCollectionCases: jest.fn(() =>
        of({ items: [], total: 0, availability: { available: true }, counts: { failed: 4, submitted: 2 } }),
      ),
      releaseProposals: jest.fn(() =>
        of({
          results: [
            { invoiceId: 'inv-1', noticeId: 'n-1' },
            { invoiceId: 'inv-2', error: 'Paused' },
          ],
        }),
      ),
      resume: jest.fn(() => of({})),
      retrySubmission: jest.fn(() => throwError(() => ({ error: { message: 'Provider down' } }))),
      downloadCaseFile: jest.fn(() => of(new Blob(['{}']))),
    };
    router = { navigate: jest.fn(() => Promise.resolve(true)), navigateByUrl: jest.fn(() => Promise.resolve(true)) };
    params = new BehaviorSubject(convertToParamMap({ section: 'cases' }));
    queryParams = new BehaviorSubject(convertToParamMap({}));
    Object.assign(URL, { createObjectURL: jest.fn(() => 'blob:x'), revokeObjectURL: jest.fn() });
    notify = {
      success: jest.fn(),
      error: jest.fn(),
      info: jest.fn(),
      warning: jest.fn(),
      result: jest.fn(),
      notify: jest.fn(),
    };
    TestBed.configureTestingModule({
      providers: [
        { provide: AdminDunningService, useValue: service },
        { provide: NotifyService, useValue: notify },
        { provide: BillingCapabilitiesFacade, useValue: { postalDeliveryAvailable$: of(false) } },
        { provide: Router, useValue: router },
        {
          provide: ActivatedRoute,
          useValue: {
            paramMap: params,
            queryParamMap: queryParams,
            snapshot: { queryParamMap: convertToParamMap({}) },
          },
        },
      ],
    });
    component = TestBed.runInInjectionContext(() => new AdminDunningPageComponent());
    component.ngOnInit();
  });

  it('shows the section of the route and loads the setup', () => {
    expect(component.section()).toBe('cases');
    expect(component.dunningOff()).toBe(false);
  });

  it('offers the case actions the status allows', () => {
    const ids = (row: DunningCaseListItem) => component.caseMenu(row).map((item) => item.id);

    expect(ids(caseRow())).toEqual(['dunning', 'issue', 'pause', 'handover', 'open-invoice', 'copy-id']);
    expect(ids(caseRow({ status: 'paused', chargesOpen: 2 }))).toEqual([
      'dunning',
      'resume',
      'waive',
      'handover',
      'open-invoice',
      'copy-id',
    ]);
    expect(ids(caseRow({ status: 'in_collection', collectionCaseId: 'cc-1' }))).toEqual([
      'dunning',
      'collection',
      'open-invoice',
      'copy-id',
    ]);
    expect(dunningInvoiceLink('R 1')).toBe('/administration/billing?inv-q=R%201');
  });

  it('opens the dunning modal with the chosen form and resumes directly', () => {
    component.onCaseAction(caseRow(), 'pause');
    expect(component.dunningModalOpen()).toBe(true);
    expect(component.dunningModalStart()).toBe('pause');
    expect(component.dunningModalInvoiceId()).toBe('inv-1');

    component.onCaseAction(caseRow({ status: 'paused' }), 'resume');
    expect(service['resume']).toHaveBeenCalledWith('inv-1');
    expect(notify['success']).toHaveBeenCalledWith('Dunning resumed.');
  });

  it('releases the selected notice proposals and reports failures per invoice', () => {
    component.proposals.set([
      caseRow(),
      caseRow({ invoiceId: 'inv-2', invoiceNumber: 'R-2' }),
      caseRow({ invoiceId: 'inv-3', nextStep: 'handover' }),
    ]);
    component.selectedProposals.set(['inv-1', 'inv-2', 'inv-3']);

    expect(component.releaseTargets().map((row) => row.invoiceId)).toEqual(['inv-1', 'inv-2']);

    component.releaseChannel = 'none';
    component.release();

    expect(service['releaseProposals']).toHaveBeenCalledWith({ invoiceIds: ['inv-1', 'inv-2'], channel: 'none' });
    expect(notify['result']).toHaveBeenCalledWith({
      tone: 'warning',
      message: '1 notices issued, 1 failed (R-2: Paused).',
    });
    expect(component.selectedProposals()).toEqual([]);
  });

  it('runs the collection row actions and opens deep-linked cases', () => {
    component.onCollectionAction(collectionRow(), 'retry');
    expect(notify['error']).toHaveBeenCalledWith('Provider down');

    component.onCollectionAction(collectionRow(), 'file-json');
    expect(service['downloadCaseFile']).toHaveBeenCalledWith('cc-1', 'json');

    expect(
      component.collectionMenu(collectionRow({ status: 'closed' })).find((item) => item.id === 'payout')?.disabled,
    ).toBe(true);

    queryParams.next(convertToParamMap({ case: 'cc-9' }));
    expect(component.collectionModalOpen()).toBe(true);
    expect(component.collectionModalCaseId()).toBe('cc-9');
  });

  it('navigates between sections', () => {
    component.onSectionChange('collection');
    expect(router.navigate).toHaveBeenCalledWith(['/administration/dunning', 'collection']);
  });

  it('passes the server-side search of each list', () => {
    type Loader = (query: { search?: string; page: number; pageSize: number }) => void;
    const loaders = component as unknown as Record<'loadProposals' | 'loadCases' | 'loadCollection', Loader>;

    loaders.loadProposals({ search: 'ACME', page: 1, pageSize: 25 });
    loaders.loadCases({ search: 'R-1', page: 2, pageSize: 10 });
    loaders.loadCollection({ search: 'IK-1', page: 1, pageSize: 25 });

    expect(service['listCases']).toHaveBeenCalledWith({ view: 'due', search: 'ACME', limit: 25, offset: 0 });
    expect(service['listCases']).toHaveBeenCalledWith({ view: 'active', search: 'R-1', limit: 10, offset: 10 });
    expect(service['listCollectionCases']).toHaveBeenCalledWith({ view: 'open', search: 'IK-1', limit: 25, offset: 0 });
  });

  it('shows the view totals in the summary bar', () => {
    expect(service['listCases']).toHaveBeenCalledWith({ limit: 1 });
    expect(service['listCollectionCases']).toHaveBeenCalledWith({ limit: 1 });
    expect(component.counts()).toEqual({ due: 2, active: 5, paused: 1, inCollection: 3, collectionFailed: 4 });
    expect(component.countValue(undefined)).toBe('-');
  });
});
