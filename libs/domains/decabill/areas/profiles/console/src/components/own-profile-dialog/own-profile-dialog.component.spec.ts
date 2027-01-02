import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { COUNTRIES } from '@forepath/decabill/frontend/util-contributor-host';
import { NotifyService } from '@forepath/shared/frontend/data-access-notification-center';
import { LiveConnection } from '@forepath/shared/frontend/util-live';
import { BehaviorSubject, of, Subject } from 'rxjs';

import { CustomerProfileFacade } from '../../state/customer-profile/customer-profile.facade';

import { OwnProfileDialogComponent } from './own-profile-dialog.component';

const stored = {
  id: 'p1',
  version: 'v1',
  firstName: 'Ada',
  city: 'Berlin',
  country: 'DE',
  email: 'ada@example.com',
  effectiveCurrency: 'EUR',
  notificationRouting: { invoicing: { email: 'ap@example.com', cc: ['c@example.com'] } },
};

describe('OwnProfileDialogComponent', () => {
  const notify = { success: jest.fn() };
  const updateCustomerProfile = jest.fn();
  const loadCustomerProfile = jest.fn();
  let profile$: BehaviorSubject<unknown>;
  let loading$: BehaviorSubject<boolean>;
  let loaded$: BehaviorSubject<boolean>;
  let updating$: BehaviorSubject<boolean>;
  let conflict$: BehaviorSubject<unknown>;
  let savedVersion$: BehaviorSubject<string | null>;
  let live: Subject<void>;
  const refreshCustomerProfile = jest.fn();
  let fixture: ComponentFixture<OwnProfileDialogComponent>;
  let dialog: OwnProfileDialogComponent;

  function open({ profile = stored as unknown, loading = false, loaded = true } = {}): void {
    profile$.next(profile);
    loading$.next(loading);
    loaded$.next(loaded);
    fixture.componentRef.setInput('open', true);
    fixture.detectChanges();
  }

  beforeEach(() => {
    jest.resetAllMocks();
    profile$ = new BehaviorSubject<unknown>(null);
    loading$ = new BehaviorSubject(false);
    loaded$ = new BehaviorSubject(false);
    updating$ = new BehaviorSubject(false);
    conflict$ = new BehaviorSubject<unknown>(null);
    savedVersion$ = new BehaviorSubject<string | null>(null);
    live = new Subject();
    loadCustomerProfile.mockImplementation(() => loading$.next(true));
    TestBed.configureTestingModule({
      imports: [OwnProfileDialogComponent],
      providers: [
        { provide: COUNTRIES, useValue: [{ code: 'DE', name: 'Germany' }] },
        { provide: NotifyService, useValue: notify },
        { provide: LiveConnection, useValue: { watch: () => live } },
        {
          provide: CustomerProfileFacade,
          useValue: {
            getCustomerProfile$: () => profile$,
            getCustomerProfileLoading$: () => loading$,
            getCustomerProfileLoaded$: () => loaded$,
            getCustomerProfileUpdating$: () => updating$,
            getCustomerProfileError$: () => of(null),
            getCustomerProfileConflict$: () => conflict$,
            getCustomerProfileRefusal$: () => of(null),
            getCustomerProfileSavedVersion$: () => savedVersion$,
            clearRefusal: () => conflict$.next(null),
            refreshCustomerProfile,
            isCustomerProfileComplete$: () => of(true),
            updateCustomerProfile,
            loadCustomerProfile,
          },
        },
      ],
    }).overrideComponent(OwnProfileDialogComponent, { set: { imports: [], template: '' } });
    fixture = TestBed.createComponent(OwnProfileDialogComponent);
    dialog = fixture.componentInstance;
  });

  it('waits for the profile instead of showing an empty form', () => {
    open({ profile: null, loaded: false });
    expect(dialog.form.city).toBeUndefined();
    expect(loadCustomerProfile).toHaveBeenCalledTimes(1);

    profile$.next(stored);
    loaded$.next(true);
    loading$.next(false);

    expect(dialog.form).toMatchObject({ firstName: 'Ada', city: 'Berlin', email: 'ada@example.com' });
    expect(dialog.routing.invoicing).toEqual({ email: 'ap@example.com', cc: ['c@example.com'] });
  });

  it('does not load twice', () => {
    open({ profile: null, loading: true, loaded: false });
    expect(loadCustomerProfile).not.toHaveBeenCalled();
    expect(dialog.form.city).toBeUndefined();
  });

  it('shows a loaded profile right away', () => {
    open();
    expect(loadCustomerProfile).not.toHaveBeenCalled();
    expect(dialog.form.city).toBe('Berlin');
  });

  it('does not save a wrong address for e-invoices', () => {
    open();
    dialog.form = { customerType: 'business', country: 'DE', buyerReference: ' 991-12345-67 ', einvoiceEndpoint: 'x' };
    dialog.save();
    expect(updateCustomerProfile).not.toHaveBeenCalled();

    dialog.form.einvoiceEndpoint = '';
    dialog.save();
    expect(updateCustomerProfile).toHaveBeenCalledWith(
      expect.objectContaining({ buyerReference: '991-12345-67', einvoiceEndpoint: null }),
      'v1',
    );
    expect(updateCustomerProfile.mock.calls[0][0]).not.toHaveProperty('einvoiceFormat');
  });

  it('only changes the currency when it is another one and may change', () => {
    open();
    dialog.save();
    expect(updateCustomerProfile.mock.calls[0]).toHaveLength(2);

    dialog.currency = 'USD';
    dialog.save();
    expect(updateCustomerProfile.mock.calls[1].slice(1)).toEqual(['v1', 'USD']);

    dialog.isCurrencyChangeable = false;
    dialog.save();
    expect(updateCustomerProfile.mock.calls[2]).toHaveLength(2);
  });

  it('closes after saving', () => {
    open();
    updating$.next(true);
    updating$.next(false);

    expect(dialog.open()).toBe(false);
    expect(notify.success).toHaveBeenCalledWith('Billing profile saved.');
  });

  it('steps aside for the dialog of a reference and keeps what was typed', async () => {
    open();
    dialog.form.city = 'Hamburg';
    dialog.openReferenceCreate();
    fixture.detectChanges();
    expect(dialog.open()).toBe(false);

    dialog.referenceCreateOpen.set(false);
    dialog.onReferenceDialogClosed();
    await new Promise((resolve) => setTimeout(resolve));
    fixture.detectChanges();
    expect(dialog.open()).toBe(true);
    expect(dialog.form.city).toBe('Hamburg');
  });

  it('goes on with my changes after somebody else was faster', () => {
    open();
    dialog.form.city = 'Hamburg';
    conflict$.next({ ...stored, city: 'Bonn', phone: '2', version: 'v2' });
    expect(dialog.readValues()).toMatchObject({ city: 'Hamburg', billingCurrency: 'EUR' });

    dialog.continueWith({ ...dialog.toValues(dialog.conflict()!), city: 'Hamburg' });
    dialog.save();

    expect(dialog.conflict()).toBeNull();
    expect(updateCustomerProfile).toHaveBeenCalledWith(expect.objectContaining({ city: 'Hamburg', phone: '2' }), 'v2');
  });

  it('saves again with the new version when only the currency was refused', () => {
    open();
    savedVersion$.next('v2');
    dialog.save();

    expect(updateCustomerProfile.mock.calls[0][1]).toBe('v2');
  });

  it('keeps what was typed when the profile changes elsewhere', () => {
    open();
    dialog.form.city = 'Hamburg';
    live.next();
    profile$.next({ ...stored, city: 'Bonn', version: 'v2' });
    fixture.detectChanges();

    expect(refreshCustomerProfile).toHaveBeenCalledTimes(1);
    expect(dialog.form.city).toBe('Hamburg');
    dialog.save();
    expect(updateCustomerProfile.mock.calls[0][1]).toBe('v1');
  });
});
