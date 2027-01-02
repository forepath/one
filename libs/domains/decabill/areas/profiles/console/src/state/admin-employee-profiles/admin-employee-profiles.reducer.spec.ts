import type { AdminEmployeeProfileDetail, AdminEmployeeProfileListItem } from '@decabill/profiles-api';

import {
  adminEmployeeProfileConflict,
  clearAdminEmployeeProfilesMutationError,
  deleteAdminEmployeeProfileFailure,
  createAdminEmployeeProfile,
  createAdminEmployeeProfileSuccess,
  deleteAdminEmployeeProfileSuccess,
  loadAdminEmployeeProfiles,
  loadAdminEmployeeProfilesFailure,
  loadAdminEmployeeProfilesSuccess,
  updateAdminEmployeeProfileSuccess,
} from './admin-employee-profiles.actions';
import { adminEmployeeProfilesReducer, initialAdminEmployeeProfilesState } from './admin-employee-profiles.reducer';

describe('adminEmployeeProfilesReducer', () => {
  const listItem: AdminEmployeeProfileListItem = {
    id: 'employee-1',
    userId: 'u-1',
    employeeNumber: 'EMP-000001',
    firstName: 'Ada',
    isComplete: true,
    isFormer: false,
    userRole: 'admin',
    createdAt: '2026-01-01',
    updatedAt: '2026-01-02',
  };
  const detail: AdminEmployeeProfileDetail = {
    ...listItem,
    id: 'employee-2',
    employeeNumber: 'EMP-000002',
    numberScope: '__shared__',
    version: 'v1',
    customData: { payroll: 'secret' },
    customDataVersion: 'd1',
  };

  it('keeps the rows while a page loads (replace-page) and stores the result', () => {
    const loading = adminEmployeeProfilesReducer(
      { ...initialAdminEmployeeProfilesState, profiles: [listItem] },
      loadAdminEmployeeProfiles({ search: ' emp ', page: 2, pageSize: 50 }),
    );

    expect(loading).toEqual(expect.objectContaining({ loading: true, search: 'emp', page: 2, pageSize: 50 }));
    expect(loading.profiles).toEqual([listItem]);

    const loaded = adminEmployeeProfilesReducer(loading, loadAdminEmployeeProfilesSuccess({ profiles: [], total: 7 }));

    expect(loaded).toEqual(expect.objectContaining({ loading: false, total: 7, profiles: [] }));
    expect(adminEmployeeProfilesReducer(loading, loadAdminEmployeeProfilesFailure({ error: 'x' })).error).toBe('x');
  });

  it('adds created rows and replaces updated rows without custom data or number scope', () => {
    const created = adminEmployeeProfilesReducer(
      { ...initialAdminEmployeeProfilesState, profiles: [listItem] },
      createAdminEmployeeProfileSuccess({ profile: detail }),
    );

    expect(created.profiles.map((profile) => profile.id)).toEqual(['employee-2', 'employee-1']);
    expect(created.profiles[0]).not.toHaveProperty('customData');
    expect(created.profiles[0]).not.toHaveProperty('numberScope');

    const updated = adminEmployeeProfilesReducer(
      created,
      updateAdminEmployeeProfileSuccess({ profile: { ...detail, city: 'Berlin', isFormer: true } }),
    );

    expect(updated.profiles[0]).toEqual(expect.objectContaining({ city: 'Berlin', isFormer: true }));
    expect(updated.profiles[0]).not.toHaveProperty('customData');
  });

  it('removes deleted rows', () => {
    const state = adminEmployeeProfilesReducer(
      { ...initialAdminEmployeeProfilesState, profiles: [listItem] },
      deleteAdminEmployeeProfileSuccess({ id: 'employee-1' }),
    );

    expect(state.profiles).toEqual([]);
  });

  it('keeps write errors apart from load errors and clears them', () => {
    const loadFailed = adminEmployeeProfilesReducer(
      initialAdminEmployeeProfilesState,
      loadAdminEmployeeProfilesFailure({ error: 'Load failed' }),
    );
    const writeFailed = adminEmployeeProfilesReducer(
      loadFailed,
      deleteAdminEmployeeProfileFailure({ error: 'Delete failed' }),
    );

    expect(writeFailed).toEqual(expect.objectContaining({ error: 'Load failed', mutationError: 'Delete failed' }));
    expect(
      adminEmployeeProfilesReducer(writeFailed, createAdminEmployeeProfile({ dto: { userId: 'u-1' } as never })),
    ).toEqual(expect.objectContaining({ error: 'Load failed', mutationError: null }));
    expect(
      adminEmployeeProfilesReducer(writeFailed, clearAdminEmployeeProfilesMutationError()).mutationError,
    ).toBeNull();
  });

  it('keeps what somebody else has saved until the person goes on', () => {
    const current = { id: 'p-1', version: 'v2' } as never;
    const refused = adminEmployeeProfilesReducer(
      { ...initialAdminEmployeeProfilesState, updating: true },
      adminEmployeeProfileConflict({ current }),
    );

    expect(refused).toMatchObject({ updating: false, conflict: current, mutationError: null });
    expect(adminEmployeeProfilesReducer(refused, clearAdminEmployeeProfilesMutationError()).conflict).toBeNull();
  });

  it('shows no sign of loading when it only looks again', () => {
    expect(
      adminEmployeeProfilesReducer(initialAdminEmployeeProfilesState, loadAdminEmployeeProfiles({ isQuiet: true }))
        .loading,
    ).toBe(false);
  });
});
