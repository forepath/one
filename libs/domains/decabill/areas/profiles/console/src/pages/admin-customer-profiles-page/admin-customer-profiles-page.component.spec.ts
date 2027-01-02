import { DatePipe } from '@angular/common';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import type { AdminCustomerProfileListItem } from '@decabill/profiles-api';
import { CONSOLE_CAPABILITIES, COUNTRIES } from '@forepath/decabill/frontend/util-contributor-host';
import { AuthenticationFacade } from '@forepath/identity/frontend';
import { NotifyService } from '@forepath/shared/frontend/data-access-notification-center';
import { LiveConnection } from '@forepath/shared/frontend/util-live';
import { BehaviorSubject, of, Subject, throwError } from 'rxjs';

import { AdminCustomerProfilesService } from '../../services/admin-customer-profiles.service';
import { AdminCustomerProfilesFacade } from '../../state/admin-customer-profiles/admin-customer-profiles.facade';

import { AdminCustomerProfilesPageComponent } from './admin-customer-profiles-page.component';

const profile = (id: string, trustLevel?: 'green' | 'red'): AdminCustomerProfileListItem =>
  ({
    id,
    userId: `u-${id}`,
    customerNumber: `C-${id}`,
    company: `Company ${id}`,
    isComplete: true,
    trustLevel,
    updatedAt: '2026-10-01T00:00:00Z',
  }) as AdminCustomerProfileListItem;

describe('AdminCustomerProfilesPageComponent (data list)', () => {
  let notify: { success: jest.Mock; error: jest.Mock; result: jest.Mock; info: jest.Mock; warning: jest.Mock };
  const lastResult = () => notify.result.mock.calls.at(-1)?.[0] as { tone: string; message: string } | undefined;
  let service: { recomputeTrustScore: jest.Mock; delete: jest.Mock; getById: jest.Mock };
  let facade: Record<string, unknown>;
  let component: AdminCustomerProfilesPageComponent;
  let conflict$: BehaviorSubject<unknown>;
  let savedVersion$: BehaviorSubject<string | null>;
  let live: Subject<void>;

  beforeEach(() => {
    conflict$ = new BehaviorSubject<unknown>(null);
    savedVersion$ = new BehaviorSubject<string | null>(null);
    live = new Subject();
    notify = { success: jest.fn(), error: jest.fn(), result: jest.fn(), info: jest.fn(), warning: jest.fn() };
    service = { recomputeTrustScore: jest.fn(), delete: jest.fn(), getById: jest.fn() };
    facade = {
      profiles$: of([profile('p1', 'green'), profile('p2', 'red'), profile('p3')]),
      loading$: of(false),
      creating$: of(false),
      updating$: of(false),
      deleting$: of(false),
      customDataSaving$: of(false),
      error$: of(null),
      mutationError$: of(null),
      conflict$,
      refusal$: of(null),
      savedVersion$,
      refresh: jest.fn(),
      clearMutationError: jest.fn(() => conflict$.next(null)),
      trustScoreDetail$: of(null),
      trustScoreLoading$: of(false),
      trustScoreRefreshing$: of(false),
      total$: of(3),
      loadProfiles: jest.fn(),
      createProfile: jest.fn(),
      updateProfile: jest.fn(),
    };
    TestBed.configureTestingModule({
      providers: [
        { provide: LiveConnection, useValue: { watch: () => live } },
        { provide: NotifyService, useValue: notify },
        DatePipe,
        { provide: AdminCustomerProfilesFacade, useValue: facade },
        { provide: AdminCustomerProfilesService, useValue: service },
        { provide: AuthenticationFacade, useValue: { users$: of([]), loadUsers: jest.fn() } },
        { provide: COUNTRIES, useValue: [{ code: 'DE', name: 'Germany' }] },
        {
          provide: CONSOLE_CAPABILITIES,
          useValue: {
            einvoiceFormats: signal([{ format: 'xrechnung-cii', label: 'XRechnung 3.0 (CII)' }]),
            isPostalDeliveryAvailable: signal(true),
            einvoiceDefaultFormat: signal('factur-x-en16931'),
            load: jest.fn(),
          },
        },
      ],
    });
    component = TestBed.runInInjectionContext(() => new AdminCustomerProfilesPageComponent());
  });

  it('shows Trust as State, the customer as name, the customer number, and no raw id column', () => {
    expect(component.columns[0]).toEqual(expect.objectContaining({ id: 'trust', type: 'state' }));
    expect(component.columns[0].state?.(profile('p2', 'red'))).toEqual(expect.objectContaining({ tone: 'danger' }));
    expect(component.columns[1]).toEqual(expect.objectContaining({ id: 'name', required: true }));
    expect(component.columns[2].value?.(profile('p1'))).toBe('C-p1');
    expect(component.columns.map((c) => c.id)).not.toContain('id');
    expect(component.rowMenu().map((item) => item.id)).toEqual([
      'open',
      'trust',
      'custom-data',
      'edit',
      'delete',
      'copy-id',
    ]);
  });

  it('bulk Recompute trust calls the recompute endpoint per profile with per-item results (incl. denied)', async () => {
    service.recomputeTrustScore.mockImplementation((id: string) =>
      id === 'p2' ? throwError(() => ({ status: 403 })) : of({}),
    );
    component.selected.set(['p1', 'p2']);

    await component.recomputeTrustSelected();

    expect(service.recomputeTrustScore).toHaveBeenCalledTimes(2);
    expect(lastResult()?.message).toContain('1 done');
    expect(lastResult()?.message).toContain('1 not allowed');
    expect(facade['loadProfiles']).toHaveBeenCalled();
  });

  it('reloads the current page after a bulk action (replace-page, not page 1 / append)', async () => {
    service.delete.mockReturnValue(of(undefined));
    component.paging.page.set(2);
    component.selected.set(['p1']);

    await component.deleteSelected();

    expect(facade['loadProfiles']).toHaveBeenLastCalledWith({ search: undefined, page: 2, pageSize: 25 });
  });

  it('bulk Delete calls delete per profile', async () => {
    service.delete.mockImplementation((id: string) =>
      id === 'p3' ? throwError(() => ({ status: 409 })) : of(undefined),
    );
    component.selected.set(['p1', 'p3']);

    await component.deleteSelected();

    expect(service.delete).toHaveBeenCalledTimes(2);
    expect(lastResult()?.message).toContain('1 failed');
  });

  it('edit: loads and saves the e-invoice settings (empty = issuer default / cleared)', () => {
    service.getById.mockReturnValue(
      of({
        id: 'p1',
        version: 'v1',
        customerNumber: 'C-p1',
        country: 'DE',
        einvoiceFormat: 'xrechnung-cii',
        buyerReference: '991-12345-67',
        einvoiceEndpoint: null,
      }),
    );
    component.openEditModal(profile('p1'));

    expect(component.editForm).toEqual(
      expect.objectContaining({
        einvoiceFormat: 'xrechnung-cii',
        buyerReference: '991-12345-67',
        einvoiceEndpoint: '',
      }),
    );

    component.editForm.buyerReference = ' 991-12345-67 ';
    component.submitEdit();

    expect(facade['updateProfile']).toHaveBeenCalledWith(
      'p1',
      expect.objectContaining({
        einvoiceFormat: 'xrechnung-cii',
        buyerReference: '991-12345-67',
        einvoiceEndpoint: null,
      }),
      'v1',
    );
  });

  it('creates what the dialog gives back', () => {
    const profile = { userId: 'u-1', city: 'Bonn' };

    component.create(profile);

    expect(facade['createProfile']).toHaveBeenCalledWith(profile);
  });

  it('edit: shows the billing currency and changes it only when changed', () => {
    service.getById.mockReturnValue(
      of({
        id: 'p1',
        version: 'v1',
        customerNumber: 'C-p1',
        country: 'DE',
        effectiveCurrency: 'CHF',
        currencyChangeable: false,
        currencyBlockers: [{ reason: 'subscriptions', count: 1 }],
      }),
    );
    component.openEditModal(profile('p1'));

    expect(component.editCurrency).toBe('CHF');
    expect(component.editCurrencyChangeable).toBe(false);
    expect(component.editCurrencyBlockers).toEqual([{ reason: 'subscriptions', count: 1 }]);

    component.submitEdit();
    expect((facade['updateProfile'] as jest.Mock).mock.calls[0]).toHaveLength(3);

    component.editCurrencyChangeable = true;
    component.editCurrency = 'USD';
    component.submitEdit();
    expect((facade['updateProfile'] as jest.Mock).mock.calls[1].slice(2)).toEqual(['v1', 'USD']);

    // The profile was saved, only the currency was refused
    savedVersion$.next('v2');
    component.submitEdit();
    expect((facade['updateProfile'] as jest.Mock).mock.calls[2].slice(2)).toEqual(['v2', 'USD']);
  });

  it('opens the detail page on row click and reuses the row actions for it', () => {
    const router = TestBed.inject(Router);
    const navigate = jest.spyOn(router, 'navigate').mockResolvedValue(true);
    const onRowAction = jest.spyOn(component, 'onRowAction').mockImplementation(() => undefined);

    component.openDetail(profile('p1'));
    expect(navigate).toHaveBeenCalledWith(['/administration/customer-profiles', 'p1']);

    component.runProfileAction('edit', profile('p2'));
    expect(onRowAction).toHaveBeenCalledWith(expect.objectContaining({ id: 'p2' }), 'edit');
  });

  it('opens the detail page from the Open menu item', () => {
    const navigate = jest.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);

    component.onRowAction(profile('p3'), 'open');
    expect(navigate).toHaveBeenCalledWith(['/administration/customer-profiles', 'p3']);
  });

  it('closes a dialog on a successful write with a toast and keeps a failed write in the dialog', () => {
    const creating$ = new BehaviorSubject(false);
    const mutationError$ = new BehaviorSubject<string | null>(null);

    Object.assign(facade, { creating$, mutationError$ });
    const page = TestBed.runInInjectionContext(() => new AdminCustomerProfilesPageComponent());

    page.ngOnInit();
    page.openCreateModal();
    expect(facade['clearMutationError']).toHaveBeenCalled();

    creating$.next(true);
    mutationError$.next('Profile exists');
    creating$.next(false);
    expect(page.createModalOpen()).toBe(true);
    expect(page.mutationError()).toBe('Profile exists');
    expect(notify.success).not.toHaveBeenCalled();
    expect(notify.error).not.toHaveBeenCalled();

    creating$.next(true);
    mutationError$.next(null);
    creating$.next(false);
    expect(page.createModalOpen()).toBe(false);
    expect(notify.success).toHaveBeenCalledWith('Billing profile created.');
  });

  it('goes on with my changes after somebody else was faster', () => {
    const stored = {
      ...profile('p1'),
      effectiveCurrency: 'EUR',
      city: 'Bonn',
      phone: '1',
      version: 'v1',
      customData: {},
      customDataVersion: 'd1',
    };

    service.getById.mockReturnValue(of(stored));
    component.openEditModal(profile('p1'));
    component.editForm.city = 'Hamburg';
    conflict$.next({ ...stored, city: 'Berlin', phone: '2', version: 'v2' });

    // Nothing that was typed is lost while the dialog is open
    expect(component.editForm.city).toBe('Hamburg');

    component.continueEdit({ ...component.toEditValues(component.conflict()!), city: 'Hamburg' });
    component.submitEdit();

    expect(component.conflict()).toBeNull();
    expect(component.editForm.phone).toBe('2');
    expect((facade['updateProfile'] as jest.Mock).mock.calls[0]).toEqual([
      'p1',
      expect.objectContaining({ city: 'Hamburg', phone: '2' }),
      'v2',
    ]);
  });

  it('loads quietly when something has changed and leaves the form alone', () => {
    service.getById.mockReturnValue(of({ ...profile('p1'), city: 'Bonn', version: 'v1' }));
    component.openEditModal(profile('p1'));
    component.editForm.city = 'Hamburg';
    live.next();

    expect(facade['refresh']).toHaveBeenCalledTimes(1);
    expect(component.editForm.city).toBe('Hamburg');
  });
});
