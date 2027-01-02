import { DatePipe } from '@angular/common';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import type { AdminSupplierProfileListItem } from '@decabill/profiles-api';
import { CONSOLE_CAPABILITIES, COUNTRIES } from '@forepath/decabill/frontend/util-contributor-host';
import { NotifyService } from '@forepath/shared/frontend/data-access-notification-center';
import { LiveConnection } from '@forepath/shared/frontend/util-live';
import { BehaviorSubject, of, Subject, throwError } from 'rxjs';

import { AdminSupplierProfilesService } from '../../services/admin-supplier-profiles.service';
import { AdminSupplierProfilesFacade } from '../../state/admin-supplier-profiles/admin-supplier-profiles.facade';

import { AdminSupplierProfilesPageComponent } from './admin-supplier-profiles-page.component';

const profile = (id: string, isComplete = true): AdminSupplierProfileListItem =>
  ({
    id,
    supplierNumber: `S-${id}`,
    company: `Supplier ${id}`,
    isComplete,
    updatedAt: '2026-10-01T00:00:00Z',
  }) as AdminSupplierProfileListItem;

describe('AdminSupplierProfilesPageComponent (data list)', () => {
  let notify: { success: jest.Mock; error: jest.Mock; result: jest.Mock; info: jest.Mock; warning: jest.Mock };
  const lastResult = () => notify.result.mock.calls.at(-1)?.[0] as { tone: string; message: string } | undefined;
  let service: { delete: jest.Mock; getById: jest.Mock };
  let facade: Record<string, unknown>;
  let component: AdminSupplierProfilesPageComponent;
  let conflict$: BehaviorSubject<unknown>;
  let live: Subject<void>;

  beforeEach(() => {
    conflict$ = new BehaviorSubject<unknown>(null);
    live = new Subject();
    notify = { success: jest.fn(), error: jest.fn(), result: jest.fn(), info: jest.fn(), warning: jest.fn() };
    service = { delete: jest.fn(), getById: jest.fn() };
    facade = {
      profiles$: of([profile('s1'), profile('s2', false)]),
      loading$: of(false),
      creating$: of(false),
      updating$: of(false),
      deleting$: of(false),
      customDataSaving$: of(false),
      error$: of(null),
      mutationError$: of(null),
      conflict$,
      refusal$: of(null),
      refresh: jest.fn(),
      clearMutationError: jest.fn(() => conflict$.next(null)),
      total$: of(2),
      loadProfiles: jest.fn(),
      createProfile: jest.fn(),
      updateProfile: jest.fn(),
    };
    TestBed.configureTestingModule({
      providers: [
        { provide: LiveConnection, useValue: { watch: () => live } },
        { provide: NotifyService, useValue: notify },
        DatePipe,
        { provide: AdminSupplierProfilesFacade, useValue: facade },
        { provide: AdminSupplierProfilesService, useValue: service },
        { provide: COUNTRIES, useValue: [{ code: 'DE', name: 'Germany' }] },
        {
          provide: CONSOLE_CAPABILITIES,
          useValue: {
            isAccountingEnabled: signal(true),
            load: jest.fn(),
          },
        },
      ],
    });
    component = TestBed.runInInjectionContext(() => new AdminSupplierProfilesPageComponent());
  });

  it('shows completeness as State, the supplier as name, the supplier number, and no raw id column', () => {
    expect(component.columns[0]).toEqual(expect.objectContaining({ id: 'status', type: 'state' }));
    expect(component.columns[0].state?.(profile('s2', false))).toEqual(expect.objectContaining({ tone: 'warning' }));
    expect(component.columns[1]).toEqual(expect.objectContaining({ id: 'name', required: true }));
    expect(component.columns[2].value?.(profile('s1'))).toBe('S-s1');
    expect(component.columns.map((c) => c.id)).not.toContain('id');
  });

  it('bulk Delete calls delete per supplier profile with per-item results (incl. denied)', async () => {
    service.delete.mockImplementation((id: string) =>
      id === 's2' ? throwError(() => ({ status: 403 })) : of(undefined),
    );
    component.paging.page.set(2);
    component.selected.set(['s1', 's2']);

    await component.deleteSelected();

    expect(service.delete).toHaveBeenCalledTimes(2);
    expect(lastResult()?.message).toContain('1 done');
    expect(lastResult()?.message).toContain('1 not allowed');
    expect(component.selected()).toEqual([]);
    // Reloads the current page (replace-page), not page 1 / append.
    expect(facade['loadProfiles']).toHaveBeenLastCalledWith({ search: undefined, page: 2, pageSize: 25 });
  });

  it('saves the default expense account (trimmed, empty cleared) with accounting enabled', () => {
    service.getById.mockReturnValue(
      of({ id: 's1', version: 'v1', supplierNumber: 'S-s1', defaultExpenseAccountNumber: '3400' }),
    );
    component.openEditModal(profile('s1'));
    expect(component.editForm.defaultExpenseAccountNumber).toBe('3400');

    component.editForm.defaultExpenseAccountNumber = ' 4980 ';
    component.submitEdit();
    expect(facade['updateProfile']).toHaveBeenCalledWith(
      's1',
      expect.objectContaining({ defaultExpenseAccountNumber: '4980' }),
      'v1',
    );

    component.createForm.defaultExpenseAccountNumber = '';
    component.submitCreate();
    expect(facade['createProfile']).toHaveBeenCalledWith(
      expect.objectContaining({ defaultExpenseAccountNumber: null }),
    );
  });

  it('keeps a failed delete in the dialog and toasts a successful one', () => {
    const deleting$ = new BehaviorSubject(false);
    const mutationError$ = new BehaviorSubject<string | null>(null);

    Object.assign(facade, { deleting$, mutationError$, deleteProfile: jest.fn() });
    const page = TestBed.runInInjectionContext(() => new AdminSupplierProfilesPageComponent());

    page.ngOnInit();
    page.openDeleteModal(profile('s1'));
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
    expect(notify.success).toHaveBeenCalledWith('Supplier profile deleted.');
  });

  it('goes on with my changes after somebody else was faster', () => {
    const stored = {
      ...profile('s1'),
      city: 'Bonn',
      phone: '1',
      version: 'v1',
      customData: {},
      customDataVersion: 'd1',
    };

    service.getById.mockReturnValue(of(stored));
    component.openEditModal(profile('s1'));
    component.editForm.city = 'Hamburg';
    conflict$.next({ ...stored, city: 'Berlin', phone: '2', version: 'v2' });

    // Nothing that was typed is lost while the dialog is open
    expect(component.editForm.city).toBe('Hamburg');

    component.continueEdit({ ...component.toEditValues(component.conflict()!), city: 'Hamburg' });
    component.submitEdit();

    expect(component.conflict()).toBeNull();
    expect(component.editForm.phone).toBe('2');
    expect((facade['updateProfile'] as jest.Mock).mock.calls[0]).toEqual([
      's1',
      expect.objectContaining({ city: 'Hamburg', phone: '2' }),
      'v2',
    ]);
  });

  it('loads quietly when something has changed and leaves the form alone', () => {
    service.getById.mockReturnValue(of({ ...profile('s1'), city: 'Bonn', version: 'v1' }));
    component.openEditModal(profile('s1'));
    component.editForm.city = 'Hamburg';
    live.next();

    expect(facade['refresh']).toHaveBeenCalledTimes(1);
    expect(component.editForm.city).toBe('Hamburg');
  });
});
