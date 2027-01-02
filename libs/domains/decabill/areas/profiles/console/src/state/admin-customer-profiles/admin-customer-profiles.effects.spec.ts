import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { Actions } from '@ngrx/effects';
import { provideMockActions } from '@ngrx/effects/testing';
import { type Observable, of, throwError } from 'rxjs';

import { AdminCustomerProfilesService } from '../../services/admin-customer-profiles.service';

import {
  adminCustomerProfileConflict,
  createAdminCustomerProfile,
  createAdminCustomerProfileFailure,
  createAdminCustomerProfileSuccess,
  deleteAdminCustomerProfile,
  deleteAdminCustomerProfileFailure,
  deleteAdminCustomerProfileSuccess,
  loadAdminCustomerProfiles,
  loadAdminCustomerProfileTrustScore,
  loadAdminCustomerProfileTrustScoreFailure,
  loadAdminCustomerProfileTrustScoreSuccess,
  loadAdminCustomerProfilesFailure,
  loadAdminCustomerProfilesSuccess,
  recomputeAdminCustomerProfileTrustScore,
  recomputeAdminCustomerProfileTrustScoreFailure,
  recomputeAdminCustomerProfileTrustScoreSuccess,
  saveAdminCustomerProfileCustomData,
  saveAdminCustomerProfileCustomDataFailure,
  saveAdminCustomerProfileCustomDataSuccess,
  updateAdminCustomerProfile,
  updateAdminCustomerProfileFailure,
  updateAdminCustomerProfileSuccess,
} from './admin-customer-profiles.actions';
import {
  createAdminCustomerProfile$,
  deleteAdminCustomerProfile$,
  loadAdminCustomerProfiles$,
  loadAdminCustomerProfileTrustScore$,
  recomputeAdminCustomerProfileTrustScore$,
  saveAdminCustomerProfileCustomData$,
  updateAdminCustomerProfile$,
} from './admin-customer-profiles.effects';

/** Only what a test needs of an answer. */
const answer = <T>(value: unknown): Observable<T> => of(value as T);

describe('AdminCustomerProfilesEffects', () => {
  let actions$: Actions;
  let service: jest.Mocked<AdminCustomerProfilesService>;
  const profile = {
    id: 'p-1',
    userId: 'u-1',
    customerNumber: 'C-1',
    isComplete: true,
    createdAt: '2024-01-01',
    updatedAt: '2024-01-01',
  };

  beforeEach(() => {
    service = {
      list: jest.fn(),
      getById: jest.fn(),
      getTrustScore: jest.fn(),
      recomputeTrustScore: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
      updateCurrency: jest.fn(),
      delete: jest.fn(),
      addCustomData: jest.fn(),
      updateCustomData: jest.fn(),
      deleteCustomData: jest.fn(),
    } as never;
    TestBed.configureTestingModule({
      providers: [provideMockActions(() => actions$), { provide: AdminCustomerProfilesService, useValue: service }],
    });
    actions$ = TestBed.inject(Actions);
  });

  describe('loadAdminCustomerProfiles$', () => {
    it('returns an empty page with total 0', (done) => {
      actions$ = of(loadAdminCustomerProfiles({}));
      service.list.mockReturnValue(answer({ items: [], total: 0, limit: 25, offset: 0 }));

      loadAdminCustomerProfiles$(actions$, service).subscribe((result) => {
        expect(result).toEqual(loadAdminCustomerProfilesSuccess({ profiles: [], total: 0 }));
        expect(service.list).toHaveBeenCalledWith({ limit: 25, offset: 0, search: undefined });
        done();
      });
    });

    it('loads exactly the requested page with the total in one request (replace-page)', (done) => {
      actions$ = of(loadAdminCustomerProfiles({ search: 'ada', page: 3, pageSize: 50 }));
      service.list.mockReturnValue(of({ items: [profile], total: 101, limit: 50, offset: 100 }));

      loadAdminCustomerProfiles$(actions$, service).subscribe((result) => {
        expect(result).toEqual(loadAdminCustomerProfilesSuccess({ profiles: [profile] as never, total: 101 }));
        expect(service.list).toHaveBeenCalledTimes(1);
        expect(service.list).toHaveBeenCalledWith({ limit: 50, offset: 100, search: 'ada' });
        done();
      });
    });

    it('returns failure on error', (done) => {
      actions$ = of(loadAdminCustomerProfiles({}));
      service.list.mockReturnValue(throwError(() => new Error('Load failed')));

      loadAdminCustomerProfiles$(actions$, service).subscribe((result) => {
        expect(result).toEqual(loadAdminCustomerProfilesFailure({ error: 'Load failed' }));
        done();
      });
    });

    it('normalizes non-Error failures', (done) => {
      actions$ = of(loadAdminCustomerProfiles({}));
      service.list.mockReturnValue(throwError(() => 'network'));

      loadAdminCustomerProfiles$(actions$, service).subscribe((result) => {
        expect(result).toEqual(loadAdminCustomerProfilesFailure({ error: 'network' }));
        done();
      });
    });
  });

  describe('createAdminCustomerProfile$', () => {
    it('returns success', (done) => {
      const dto = { userId: 'u-1', firstName: 'Ada', lastName: 'Lovelace', email: 'ada@example.com' };

      actions$ = of(createAdminCustomerProfile({ dto }));
      service.create.mockReturnValue(answer(profile));

      createAdminCustomerProfile$(actions$, service).subscribe((result) => {
        expect(result).toEqual(createAdminCustomerProfileSuccess({ profile: profile as never }));
        done();
      });
    });

    it('returns failure on error', (done) => {
      actions$ = of(
        createAdminCustomerProfile({
          dto: { userId: 'u-1', firstName: 'Ada', lastName: 'Lovelace', email: 'ada@example.com' },
        }),
      );
      service.create.mockReturnValue(throwError(() => new Error('Create failed')));

      createAdminCustomerProfile$(actions$, service).subscribe((result) => {
        expect(result).toEqual(createAdminCustomerProfileFailure({ error: 'Create failed' }));
        done();
      });
    });
  });

  describe('updateAdminCustomerProfile$', () => {
    it('returns success', (done) => {
      const dto = { firstName: 'Ada', lastName: 'Lovelace', email: 'ada@example.com', country: 'DE' };

      actions$ = of(updateAdminCustomerProfile({ id: 'p-1', dto, version: 'v1' }));
      service.update.mockReturnValue(answer(profile));

      updateAdminCustomerProfile$(actions$, service).subscribe((result) => {
        expect(result).toEqual(updateAdminCustomerProfileSuccess({ profile: profile as never }));
        done();
      });
    });

    it('returns failure on error', (done) => {
      actions$ = of(
        updateAdminCustomerProfile({
          id: 'p-1',
          dto: { firstName: 'Ada', lastName: 'Lovelace', email: 'ada@example.com', country: 'DE' },
          version: 'v1',
        }),
      );
      service.update.mockReturnValue(throwError(() => new Error('Update failed')));

      updateAdminCustomerProfile$(actions$, service).subscribe((result) => {
        expect(result).toEqual(updateAdminCustomerProfileFailure({ error: 'Update failed' }));
        done();
      });
    });

    it('changes the billing currency after the profile when given', (done) => {
      const detail = { ...profile, billingCurrency: 'USD', effectiveCurrency: 'USD' };

      actions$ = of(updateAdminCustomerProfile({ id: 'p-1', dto: {}, version: 'v1', currency: 'USD' }));
      service.update.mockReturnValue(answer({ ...profile, version: 'v2' }));
      service.updateCurrency.mockReturnValue(answer(detail));

      updateAdminCustomerProfile$(actions$, service).subscribe((result) => {
        expect(service.updateCurrency).toHaveBeenCalledWith('p-1', 'USD', 'v2');
        expect(result).toEqual(updateAdminCustomerProfileSuccess({ profile: detail as never }));
        done();
      });
    });

    it('keeps the billing currency without a currency', (done) => {
      actions$ = of(updateAdminCustomerProfile({ id: 'p-1', dto: {}, version: 'v1' }));
      service.update.mockReturnValue(answer(profile));

      updateAdminCustomerProfile$(actions$, service).subscribe(() => {
        expect(service.updateCurrency).not.toHaveBeenCalled();
        done();
      });
    });
  });

  describe('deleteAdminCustomerProfile$', () => {
    it('returns success', (done) => {
      actions$ = of(deleteAdminCustomerProfile({ id: 'p-1' }));
      service.delete.mockReturnValue(answer(null));

      deleteAdminCustomerProfile$(actions$, service).subscribe((result) => {
        expect(result).toEqual(deleteAdminCustomerProfileSuccess({ id: 'p-1' }));
        done();
      });
    });

    it('returns failure on error', (done) => {
      actions$ = of(deleteAdminCustomerProfile({ id: 'p-1' }));
      service.delete.mockReturnValue(throwError(() => new Error('Delete failed')));

      deleteAdminCustomerProfile$(actions$, service).subscribe((result) => {
        expect(result).toEqual(deleteAdminCustomerProfileFailure({ error: 'Delete failed' }));
        done();
      });
    });
  });

  describe('loadAdminCustomerProfileTrustScore$', () => {
    it('returns success', (done) => {
      const detail = { profileId: 'p-1', userId: 'u-1', score: 120, level: 'green', baseScore: 100, factors: [] };

      actions$ = of(loadAdminCustomerProfileTrustScore({ id: 'p-1' }));
      service.getTrustScore.mockReturnValue(answer(detail));

      loadAdminCustomerProfileTrustScore$(actions$, service).subscribe((result) => {
        expect(result).toEqual(loadAdminCustomerProfileTrustScoreSuccess({ detail: detail as never }));
        done();
      });
    });

    it('returns failure on error', (done) => {
      actions$ = of(loadAdminCustomerProfileTrustScore({ id: 'p-1' }));
      service.getTrustScore.mockReturnValue(throwError(() => new Error('Trust load failed')));

      loadAdminCustomerProfileTrustScore$(actions$, service).subscribe((result) => {
        expect(result).toEqual(loadAdminCustomerProfileTrustScoreFailure({ error: 'Trust load failed' }));
        done();
      });
    });
  });

  describe('recomputeAdminCustomerProfileTrustScore$', () => {
    it('returns success', (done) => {
      const detail = { profileId: 'p-1', userId: 'u-1', score: 95, level: 'yellow', baseScore: 100, factors: [] };

      actions$ = of(recomputeAdminCustomerProfileTrustScore({ id: 'p-1' }));
      service.recomputeTrustScore.mockReturnValue(answer(detail));

      recomputeAdminCustomerProfileTrustScore$(actions$, service).subscribe((result) => {
        expect(result).toEqual(recomputeAdminCustomerProfileTrustScoreSuccess({ detail: detail as never }));
        done();
      });
    });

    it('returns failure on error', (done) => {
      actions$ = of(recomputeAdminCustomerProfileTrustScore({ id: 'p-1' }));
      service.recomputeTrustScore.mockReturnValue(throwError(() => new Error('Trust recompute failed')));

      recomputeAdminCustomerProfileTrustScore$(actions$, service).subscribe((result) => {
        expect(result).toEqual(recomputeAdminCustomerProfileTrustScoreFailure({ error: 'Trust recompute failed' }));
        done();
      });
    });
  });

  describe('when somebody else was faster', () => {
    const current = { id: 'p-1', version: 'v2' } as never;
    const conflict = new HttpErrorResponse({ status: 409, error: { code: 'ENTRY_CHANGED', current } });

    it('offers what is saved now instead of a message', (done) => {
      actions$ = of(updateAdminCustomerProfile({ id: 'p-1', dto: {}, version: 'v1' }));
      service.update.mockReturnValue(throwError(() => conflict));

      updateAdminCustomerProfile$(actions$, service).subscribe((result) => {
        expect(result).toEqual(adminCustomerProfileConflict({ current }));
        done();
      });
    });

    it('does the same for custom data', (done) => {
      const change = { stored: { customData: {}, customDataVersion: 'd1' }, next: { crm: '1' } };

      actions$ = of(saveAdminCustomerProfileCustomData({ id: 'p-1', change }));
      service.addCustomData.mockReturnValue(throwError(() => conflict));

      saveAdminCustomerProfileCustomData$(actions$, service).subscribe((result) => {
        expect(result).toEqual(adminCustomerProfileConflict({ current }));
        done();
      });
    });

    it('remembers the version of a profile whose currency was refused', (done) => {
      actions$ = of(updateAdminCustomerProfile({ id: 'p-1', dto: {}, version: 'v1', currency: 'USD' }));
      service.update.mockReturnValue(answer({ id: 'p-1', version: 'v2' }));
      service.updateCurrency.mockReturnValue(throwError(() => new Error('Something is still open')));

      updateAdminCustomerProfile$(actions$, service).subscribe((result) => {
        expect(result).toEqual(
          updateAdminCustomerProfileFailure({ error: 'Something is still open', savedVersion: 'v2' }),
        );
        done();
      });
    });
  });

  describe('saveAdminCustomerProfileCustomData$', () => {
    it('applies add, update, and delete mutations', (done) => {
      const detail = {
        id: 'p-1',
        userId: 'u-1',
        isComplete: true,
        customData: { keep: '2', added: 'a' },
        createdAt: '',
        updatedAt: '',
      };

      actions$ = of(
        saveAdminCustomerProfileCustomData({
          id: 'p-1',
          change: {
            stored: { customData: { keep: '1', remove: 'x' }, customDataVersion: 'd1' },
            next: { keep: '2', added: 'a' },
          },
        }),
      );
      service.updateCustomData.mockReturnValue(
        answer({ ...detail, customData: { keep: '2', remove: 'x' }, customDataVersion: 'd2' }),
      );
      service.addCustomData.mockReturnValue(
        answer({ ...detail, customData: { keep: '2', remove: 'x', added: 'a' }, customDataVersion: 'd3' }),
      );
      service.deleteCustomData.mockReturnValue(answer(detail));

      saveAdminCustomerProfileCustomData$(actions$, service).subscribe((result) => {
        expect(service.updateCustomData).toHaveBeenCalledWith('p-1', 'keep', { value: '2' }, 'd1');
        expect(service.addCustomData).toHaveBeenCalledWith('p-1', { key: 'added', value: 'a' }, 'd2');
        expect(service.deleteCustomData).toHaveBeenCalledWith('p-1', 'remove', 'd3');
        expect(result).toEqual(saveAdminCustomerProfileCustomDataSuccess({ detail: detail as never }));
        done();
      });
    });

    it('reloads detail when there are no mutations', (done) => {
      const detail = {
        id: 'p-1',
        userId: 'u-1',
        isComplete: true,
        customData: { erpId: 'ERP-1' },
        createdAt: '',
        updatedAt: '',
      };

      actions$ = of(
        saveAdminCustomerProfileCustomData({
          id: 'p-1',
          change: { stored: { customData: { erpId: 'ERP-1' }, customDataVersion: 'd1' }, next: { erpId: 'ERP-1' } },
        }),
      );
      service.getById.mockReturnValue(answer(detail));

      saveAdminCustomerProfileCustomData$(actions$, service).subscribe((result) => {
        expect(service.getById).toHaveBeenCalledWith('p-1');
        expect(result).toEqual(saveAdminCustomerProfileCustomDataSuccess({ detail: detail as never }));
        done();
      });
    });

    it('returns failure on error', (done) => {
      actions$ = of(
        saveAdminCustomerProfileCustomData({
          id: 'p-1',
          change: { stored: { customData: {}, customDataVersion: 'd1' }, next: { erpId: 'ERP-1' } },
        }),
      );
      service.addCustomData.mockReturnValue(throwError(() => new Error('Save failed')));

      saveAdminCustomerProfileCustomData$(actions$, service).subscribe((result) => {
        expect(result).toEqual(saveAdminCustomerProfileCustomDataFailure({ error: 'Save failed' }));
        done();
      });
    });
  });
});
