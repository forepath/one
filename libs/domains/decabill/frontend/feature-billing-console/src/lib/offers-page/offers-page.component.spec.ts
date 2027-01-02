import { DatePipe, DecimalPipe } from '@angular/common';
import { ApplicationRef } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { REFERENCE_REGISTRY } from '@decabill/profiles-api';
import {
  OffersFacade,
  type CustomerOfferDetailResponse,
  type CustomerOfferListItem,
} from '@forepath/decabill/frontend/data-access-billing-console';
import { offeredToken } from '@forepath/decabill/frontend/util-contributor-host';
import { NotifyService } from '@forepath/shared/frontend/data-access-notification-center';
import { BehaviorSubject, of, throwError } from 'rxjs';

import { OffersPageComponent } from './offers-page.component';

jest.mock('../billing-country-options', () => ({ getCountryDisplayName: (code: string) => code }));

const offer = (id: string, status = 'archived'): CustomerOfferListItem =>
  ({ id, offerNumber: `OF-${id}`, status, currency: 'EUR', totalGross: 119 }) as CustomerOfferListItem;

describe('OffersPageComponent (data list)', () => {
  let facade: Record<string, jest.Mock>;
  let component: OffersPageComponent;
  let notify: Record<string, jest.Mock>;
  let responding$: BehaviorSubject<string | null>;
  let mutationError$: BehaviorSubject<string | null>;

  beforeEach(() => {
    Object.assign(URL, { createObjectURL: jest.fn(() => 'blob:x'), revokeObjectURL: jest.fn() });
    notify = {
      success: jest.fn(),
      error: jest.fn(),
      info: jest.fn(),
      warning: jest.fn(),
      result: jest.fn(),
      notify: jest.fn(),
    };
    responding$ = new BehaviorSubject<string | null>(null);
    mutationError$ = new BehaviorSubject<string | null>(null);
    facade = new Proxy(
      {
        getPendingList$: jest.fn(() => of([offer('o1'), offer('o2')])),
        getHistoryList$: jest.fn(() => of([offer('o3', 'accepted')])),
        getRespondingOfferId$: jest.fn(() => responding$),
        getOffersMutationError$: jest.fn(() => mutationError$),
        downloadOfferPdf: jest.fn(),
      } as Record<string, jest.Mock>,
      {
        get: (target, key: string) => {
          if (!(key in target)) target[key] = jest.fn(() => of(null));

          return target[key];
        },
      },
    );
    TestBed.configureTestingModule({
      providers: [
        DatePipe,
        DecimalPipe,
        { provide: OffersFacade, useValue: facade },
        { provide: offeredToken(REFERENCE_REGISTRY), useValue: references },
        { provide: NotifyService, useValue: notify },
      ],
    });
    component = TestBed.runInInjectionContext(() => new OffersPageComponent());
  });

  let references: Record<string, jest.Mock>;

  beforeAll(() => {
    references = {
      storeOrder: jest.fn(() => of({ id: 'd1' })),
    };
  });

  const detail = (overrides: Partial<CustomerOfferDetailResponse> = {}) =>
    ({
      ...offer('o1'),
      lineItems: [],
      subtotalNet: 100,
      taxTotal: 19,
      customerReferences: {
        orderReference: 'RFQ-1',
        orderDate: null,
        contractReference: null,
        projectReference: null,
        buyerReference: null,
      },
      ...overrides,
    }) as CustomerOfferDetailResponse;

  it('accepts through the dialog with the prefilled references', async () => {
    component.acceptOffer(detail());
    await Promise.resolve();

    expect(component.acceptModalOpen()).toBe(true);
    expect(component.acceptReferences().orderReference).toBe('RFQ-1');

    component.acceptReferences.update((form) => ({ ...form, orderReference: 'PO-4711' }));
    component.confirmAccept();

    expect(facade['acceptOffer']).toHaveBeenCalledWith('o1', expect.objectContaining({ orderReference: 'PO-4711' }));
    expect(component.acceptModalOpen()).toBe(false);
  });

  it('hides the preview while the accept dialog is open and restores it afterwards', () => {
    jest.useFakeTimers();

    try {
      component.previewOfferModalOpen.set(true);
      component.acceptOffer(detail());

      expect(component.previewOfferModalOpen()).toBe(false);
      jest.runAllTimers();
      expect(component.acceptModalOpen()).toBe(true);

      component.acceptModalOpen.set(false);
      component.onAcceptModalClosed();
      // queueMicrotask is faked as well.
      jest.runAllTicks();
      expect(component.previewOfferModalOpen()).toBe(true);
    } finally {
      jest.useRealTimers();
    }
  });

  it('requires an order reference when the offer demands one', () => {
    component.acceptOffer(detail({ customerReferenceRequired: true, customerReferences: null }));

    expect(component.acceptValid()).toBe(false);
    component.confirmAccept();
    expect(facade['acceptOffer']).not.toHaveBeenCalled();
  });

  it('stores the purchase order document before accepting', () => {
    const file = new File(['%PDF'], 'po.pdf');

    component.acceptOffer(detail());
    component.acceptDocument.set(file);
    component.confirmAccept();

    expect(references['storeOrder']).toHaveBeenCalledWith(
      { kind: 'customer' },
      expect.objectContaining({ orderReference: 'RFQ-1', orderDate: null }),
      file,
    );
    expect(facade['acceptOffer']).toHaveBeenCalledWith('o1', expect.objectContaining({ orderReference: 'RFQ-1' }));
  });

  it('shows State + offer number, readable states, tabs instead of lanes, and no raw id column', () => {
    expect(component.columns[0]).toEqual(expect.objectContaining({ id: 'status', type: 'state' }));
    expect(component.columns[0].state?.(offer('o1'))).toEqual(expect.objectContaining({ label: 'Pending response' }));
    expect(component.columns[1].value?.(offer('o1'))).toBe('OF-o1');
    expect(component.columns.map((c) => c.id)).not.toContain('id');
    component.onTabChange('history');
    expect(component.activeTab()).toBe('history');
  });

  it('bulk Download PDFs fetches one PDF per selected offer with per-item results (incl. denied)', async () => {
    facade['downloadOfferPdf'].mockImplementation((id: string) =>
      id === 'o2' ? throwError(() => ({ status: 403 })) : of(new Blob(['%PDF'])),
    );
    component.selected.set(['o1', 'o2']);

    await component.downloadSelected();

    expect(facade['downloadOfferPdf']).toHaveBeenCalledTimes(2);
    expect(notify['result']).toHaveBeenCalledWith(
      expect.objectContaining({ message: expect.stringMatching(/1 done.*1 not allowed|1 not allowed.*1 done/s) }),
    );
    expect(component.selected()).toEqual([]);
  });

  it('toasts the outcome of accept / decline (failures keep the preview open)', () => {
    component.ngOnInit();
    component.previewOfferModalOpen.set(true);

    component.pendingDeclineOfferId = 'o1';
    component.confirmDecline();
    responding$.next('o1');
    mutationError$.next('Declining failed');
    responding$.next(null);
    expect(notify['error']).toHaveBeenCalledWith('Declining failed');
    expect(component.previewOfferModalOpen()).toBe(true);

    component.acceptOffer(detail());
    component.confirmAccept();
    responding$.next('o1');
    mutationError$.next(null);
    responding$.next(null);
    expect(notify['success']).toHaveBeenCalledWith('Offer accepted.');
  });

  it('loads one server page of the shown tab only and the other tab on switch (replace-page)', () => {
    const appRef = TestBed.inject(ApplicationRef);

    appRef.tick();
    expect(facade['loadPendingOffers']).toHaveBeenCalledWith({ search: undefined, page: 1, pageSize: 25 });
    expect(facade['loadHistoryOffers']).not.toHaveBeenCalled();

    component.pendingPaging.page.set(3);
    appRef.tick();
    expect(facade['loadPendingOffers']).toHaveBeenLastCalledWith({ search: undefined, page: 3, pageSize: 25 });

    component.onTabChange('history');
    appRef.tick();
    expect(facade['loadHistoryOffers']).toHaveBeenCalledWith({ search: undefined, page: 1, pageSize: 25 });
  });

  it('offers the order confirmation of accepted offers in the row menu', () => {
    const ids = (row: Record<string, unknown>) => component.rowMenu(row as never).map((item) => item.id);

    expect(ids({ id: 'o1', status: 'accepted', canDownloadConfirmation: true })).toContain('download-confirmation');
    expect(ids({ id: 'o2', status: 'archived', canDownloadConfirmation: false })).not.toContain(
      'download-confirmation',
    );
  });
});
