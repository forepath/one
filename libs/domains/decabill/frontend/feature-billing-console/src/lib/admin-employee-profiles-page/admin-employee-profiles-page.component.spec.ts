import { TestBed } from '@angular/core/testing';
import {
  AdminEmployeeProfilesFacade,
  AdminEmployeeProfilesService,
  EmployeeProfileFacade,
  type AdminEmployeeProfileListItem,
} from '@forepath/decabill/frontend/data-access-billing-console';
import { NotifyService } from '@forepath/shared/frontend/data-access-notification-center';
import { BehaviorSubject, of, throwError } from 'rxjs';

import { AdminEmployeeProfilesPageComponent } from './admin-employee-profiles-page.component';

jest.mock('../billing-country-options', () => ({
  BILLING_COUNTRY_OPTIONS: [],
  DEFAULT_BILLING_COUNTRY_CODE: '',
  getCountryDisplayName: (code: string) => code,
}));

const profile = (id: string, overrides: Partial<AdminEmployeeProfileListItem> = {}): AdminEmployeeProfileListItem =>
  ({
    id,
    userId: `u-${id}`,
    employeeNumber: `EMP-00000${id}`,
    firstName: 'Ada',
    lastName: `Admin ${id}`,
    isComplete: true,
    isFormer: false,
    userRole: 'admin',
    userEmail: `${id}@example.com`,
    createdAt: '2026-10-01T00:00:00Z',
    updatedAt: '2026-10-01T00:00:00Z',
    ...overrides,
  }) as AdminEmployeeProfileListItem;

describe('AdminEmployeeProfilesPageComponent (data list)', () => {
  let notify: { success: jest.Mock; error: jest.Mock; result: jest.Mock; info: jest.Mock; warning: jest.Mock };
  const lastResult = () => notify.result.mock.calls.at(-1)?.[0] as { tone: string; message: string } | undefined;
  let service: { delete: jest.Mock; getById: jest.Mock; revalue: jest.Mock };
  let facade: Record<string, unknown>;
  let ownProfile: { loadEmployeeProfile: jest.Mock };
  let component: AdminEmployeeProfilesPageComponent;

  beforeEach(() => {
    notify = { success: jest.fn(), error: jest.fn(), result: jest.fn(), info: jest.fn(), warning: jest.fn() };
    service = { delete: jest.fn(), getById: jest.fn(), revalue: jest.fn() };
    ownProfile = { loadEmployeeProfile: jest.fn() };
    facade = {
      profiles$: of([profile('1'), profile('2', { isComplete: false, isFormer: true, userRole: 'user' })]),
      loading$: of(false),
      creating$: of(false),
      updating$: of(false),
      deleting$: of(false),
      customDataSaving$: of(false),
      error$: of(null),
      mutationError$: of(null),
      clearMutationError: jest.fn(),
      total$: of(2),
      loadProfiles: jest.fn(),
      createProfile: jest.fn(),
      updateProfile: jest.fn(),
      saveCustomData: jest.fn(),
    };
    TestBed.configureTestingModule({
      providers: [
        { provide: NotifyService, useValue: notify },
        { provide: AdminEmployeeProfilesFacade, useValue: facade },
        { provide: AdminEmployeeProfilesService, useValue: service },
        { provide: EmployeeProfileFacade, useValue: ownProfile },
      ],
    });
    component = TestBed.runInInjectionContext(() => new AdminEmployeeProfilesPageComponent());
  });

  it('shows completeness as State, the employee as name, the employee number and the role', () => {
    expect(component.columns[0]).toEqual(expect.objectContaining({ id: 'status', type: 'state' }));
    expect(component.columns[1]).toEqual(expect.objectContaining({ id: 'name', required: true }));
    expect(component.columns[1].value?.(profile('1'))).toBe('Ada Admin 1');
    expect(component.columns[2].value?.(profile('1'))).toBe('EMP-000001');
    expect(component.columns.map((c) => c.id)).toEqual(expect.arrayContaining(['account', 'role']));
    expect(component.columns.map((c) => c.id)).not.toContain('id');
  });

  it('labels the role of the account, deleted accounts included', () => {
    expect(component.roleLabel(profile('1'))).toBe('Admin');
    expect(component.roleLabel(profile('1', { userRole: 'manager' }))).toBe('Manager');
    expect(component.roleLabel(profile('1', { userRole: null, isFormer: true }))).toBe('Deleted account');
  });

  it('offers the same row actions as customers without the customer-only ones', () => {
    expect(component.rowMenu().map((item) => item.id)).toEqual([
      'open',
      'custom-data',
      'edit',
      'revalue',
      'delete',
      'copy-id',
    ]);
  });

  it('only creates for a chosen account, without the number in the payload', () => {
    component.submitCreate();
    expect(facade['createProfile']).not.toHaveBeenCalled();

    component.createForm = { ...component.createForm, userId: 'u-9', firstName: 'Max' };
    component.submitCreate();
    expect(facade['createProfile']).toHaveBeenCalledWith(expect.objectContaining({ userId: 'u-9', firstName: 'Max' }));
  });

  it('edits without sending the employee number; an empty country clears it', () => {
    service.getById.mockReturnValue(of({ ...profile('1'), country: 'DE', customData: {}, numberScope: '__shared__' }));
    component.openEditModal(profile('1'));
    expect(component.editForm.employeeNumber).toBe('EMP-000001');

    component.editForm.country = '';
    component.submitEdit();

    const [id, dto] = (facade['updateProfile'] as jest.Mock).mock.calls[0];

    expect(id).toBe('1');
    expect(dto).not.toHaveProperty('employeeNumber');
    expect(dto).not.toHaveProperty('id');
    expect(dto.country).toBe('');
  });

  it('shows the internal rate as money, or None', () => {
    const column = component.columns.find((c) => c.id === 'internalRate');

    expect(column?.value?.(profile('1'))).toBe('None');
    expect(column?.value?.(profile('1', { hourlyCostRateNet: 45, hourlyCostRateCurrency: 'EUR' }))).toContain('45');
  });

  it('creates without rate fields when no rate is entered, with them when one is', () => {
    component.createForm = { ...component.createForm, userId: 'u-9' };
    component.submitCreate();
    expect((facade['createProfile'] as jest.Mock).mock.calls[0][0]).not.toHaveProperty('hourlyCostRateNet');

    component.createRate = {
      amount: '42.5',
      currency: 'usd',
      prices: [
        { currency: 'EUR', amount: '40' },
        { currency: 'USD', amount: '1' },
      ],
      hadRate: false,
    };
    component.submitCreate();
    expect((facade['createProfile'] as jest.Mock).mock.calls[1][0]).toEqual(
      expect.objectContaining({
        hourlyCostRateNet: 42.5,
        hourlyCostRateCurrency: 'USD',
        hourlyCostRatePrices: [{ currency: 'EUR', amount: 40 }],
      }),
    );
  });

  it('loads the stored rate on edit and sends null when it is cleared', () => {
    service.getById.mockReturnValue(
      of({
        ...profile('1', { hourlyCostRateNet: 50, hourlyCostRateCurrency: 'CHF' }),
        customData: {},
        numberScope: '__shared__',
        hourlyCostRatePrices: [{ currency: 'EUR', amount: 52 }],
      }),
    );
    component.openEditModal(profile('1'));
    expect(component.editRate).toEqual({
      amount: '50',
      currency: 'CHF',
      prices: [{ currency: 'EUR', amount: '52' }],
      hadRate: true,
    });

    component.editRate.amount = '';
    component.submitEdit();

    const [, dto] = (facade['updateProfile'] as jest.Mock).mock.calls[0];

    expect(dto.hourlyCostRateNet).toBeNull();
    expect(dto).not.toHaveProperty('hourlyCostRatePrices');
  });

  it('revalues the hours of an employee and reports the counts', () => {
    service.revalue.mockReturnValue(of({ cleared: 2, valued: 7 }));
    component.openRevalueModal(profile('1'));
    component.revalueFrom = '2026-11-01';
    component.submitRevalue();

    expect(service.revalue).toHaveBeenCalledWith('1', { from: '2026-11-01' });
    expect(notify.success).toHaveBeenCalledWith(expect.stringContaining('7'));
    expect(notify.success).toHaveBeenCalledWith(expect.stringContaining('2'));
    expect(component.revalueModalOpen()).toBe(false);
    expect(component.revaluing()).toBe(false);
  });

  it('keeps the revalue modal open with an error when it fails', () => {
    service.revalue.mockReturnValue(throwError(() => ({ status: 500 })));
    component.openRevalueModal(profile('1'));
    component.submitRevalue();

    expect(service.revalue).toHaveBeenCalledWith('1', {});
    expect(component.revalueError()).toBeTruthy();
    expect(notify.success).not.toHaveBeenCalled();
  });

  it('bulk Delete calls delete per profile, reloads the page and the own profile', async () => {
    service.delete.mockImplementation((id: string) =>
      id === '2' ? throwError(() => ({ status: 403 })) : of(undefined),
    );
    component.paging.page.set(2);
    component.selected.set(['1', '2']);

    await component.deleteSelected();

    expect(service.delete).toHaveBeenCalledTimes(2);
    expect(lastResult()?.message).toContain('1 done');
    expect(lastResult()?.message).toContain('1 not allowed');
    expect(component.selected()).toEqual([]);
    expect(facade['loadProfiles']).toHaveBeenLastCalledWith({ search: undefined, page: 2, pageSize: 25 });
    expect(ownProfile.loadEmployeeProfile).toHaveBeenCalled();
  });

  it('keeps a failed delete in the dialog and toasts a successful one', () => {
    const deleting$ = new BehaviorSubject(false);
    const mutationError$ = new BehaviorSubject<string | null>(null);

    Object.assign(facade, { deleting$, mutationError$, deleteProfile: jest.fn() });
    const page = TestBed.runInInjectionContext(() => new AdminEmployeeProfilesPageComponent());

    page.ngOnInit();
    page.openDeleteModal(profile('1'));
    expect(facade['clearMutationError']).toHaveBeenCalled();

    deleting$.next(true);
    mutationError$.next('Still referenced');
    deleting$.next(false);
    expect(page.deleteModalOpen()).toBe(true);
    expect(page.mutationError()).toBe('Still referenced');
    expect(notify.error).not.toHaveBeenCalled();

    deleting$.next(true);
    mutationError$.next(null);
    deleting$.next(false);
    expect(page.deleteModalOpen()).toBe(false);
    expect(notify.success).toHaveBeenCalledWith('Employee profile deleted.');
  });
});
