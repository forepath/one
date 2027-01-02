import {
  clearAdminCustomerProfilesMutationError,
  createAdminCustomerProfile,
  createAdminCustomerProfileFailure,
  createAdminCustomerProfileSuccess,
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
  updateAdminCustomerProfileFailure,
  updateAdminCustomerProfileSuccess,
} from './admin-customer-profiles.actions';
import { adminCustomerProfilesReducer, initialAdminCustomerProfilesState } from './admin-customer-profiles.reducer';

describe('adminCustomerProfilesReducer', () => {
  const listItem = {
    id: 'p-1',
    userId: 'u-1',
    customerNumber: 'C-1',
    isComplete: false,
    createdAt: '2024-01-01',
    updatedAt: '2024-01-01',
  };
  const trustDetail = {
    profileId: 'p-1',
    userId: 'u-1',
    score: 120,
    level: 'green' as const,
    baseScore: 100,
    computedAt: '2024-01-03',
    factors: [],
    sources: ['internal_billing'],
  };
  const profileResponse = {
    id: 'p-1',
    userId: 'u-1',
    customerNumber: 'C-1',
    firstName: 'Ada',
    lastName: 'Lovelace',
    version: 'v1',
    email: 'ada@example.com',
    country: 'DE',
    createdAt: '2024-01-01',
    updatedAt: '2024-01-02',
  };

  it('sets loading, page window and search on load (current rows stay until the page arrives)', () => {
    const state = adminCustomerProfilesReducer(
      { ...initialAdminCustomerProfilesState, profiles: [listItem] },
      loadAdminCustomerProfiles({ search: ' ada ', page: 2, pageSize: 50 }),
    );

    expect(state.loading).toBe(true);
    expect(state.profiles).toEqual([listItem]);
    expect(state).toEqual(expect.objectContaining({ page: 2, pageSize: 50, search: 'ada' }));
    expect(state.error).toBeNull();
  });

  it('replaces the rows with the loaded page and stores the total', () => {
    const state = adminCustomerProfilesReducer(
      { ...initialAdminCustomerProfilesState, loading: true, profiles: [{ ...listItem, id: 'old' }] },
      loadAdminCustomerProfilesSuccess({ profiles: [listItem], total: 42 }),
    );

    expect(state.profiles).toEqual([listItem]);
    expect(state.total).toBe(42);
    expect(state.loading).toBe(false);
  });

  it('stores error on load failure', () => {
    const state = adminCustomerProfilesReducer(
      { ...initialAdminCustomerProfilesState, loading: true },
      loadAdminCustomerProfilesFailure({ error: 'Load failed' }),
    );

    expect(state.loading).toBe(false);
    expect(state.error).toBe('Load failed');
  });

  it('sets creating on create', () => {
    const state = adminCustomerProfilesReducer(
      initialAdminCustomerProfilesState,
      createAdminCustomerProfile({
        dto: { userId: 'u-1', firstName: 'Ada', lastName: 'Lovelace', email: 'ada@example.com' },
      }),
    );

    expect(state.creating).toBe(true);
  });

  it('prepends profile on create success', () => {
    const state = adminCustomerProfilesReducer(
      { ...initialAdminCustomerProfilesState, profiles: [listItem], creating: true },
      createAdminCustomerProfileSuccess({ profile: profileResponse }),
    );

    expect(state.creating).toBe(false);
    expect(state.profiles).toHaveLength(2);
    expect(state.profiles[0].firstName).toBe('Ada');
  });

  it('stores error on create failure', () => {
    const state = adminCustomerProfilesReducer(
      { ...initialAdminCustomerProfilesState, creating: true },
      createAdminCustomerProfileFailure({ error: 'Create failed' }),
    );

    expect(state.creating).toBe(false);
    expect(state.mutationError).toBe('Create failed');
    expect(state.error).toBeNull();
  });

  it('updates profile on update success', () => {
    const state = adminCustomerProfilesReducer(
      { ...initialAdminCustomerProfilesState, profiles: [listItem], updating: true },
      updateAdminCustomerProfileSuccess({ profile: profileResponse }),
    );

    expect(state.updating).toBe(false);
    expect(state.profiles[0].firstName).toBe('Ada');
    expect(state.profiles[0].updatedAt).toBe('2024-01-02');
  });

  it('stores error on update failure', () => {
    const state = adminCustomerProfilesReducer(
      { ...initialAdminCustomerProfilesState, updating: true },
      updateAdminCustomerProfileFailure({ error: 'Update failed' }),
    );

    expect(state.updating).toBe(false);
    expect(state.mutationError).toBe('Update failed');
    expect(state.error).toBeNull();
  });

  it('removes profile on delete success', () => {
    const state = adminCustomerProfilesReducer(
      { ...initialAdminCustomerProfilesState, profiles: [listItem], deleting: true },
      deleteAdminCustomerProfileSuccess({ id: 'p-1' }),
    );

    expect(state.deleting).toBe(false);
    expect(state.profiles).toEqual([]);
  });

  it('stores error on delete failure', () => {
    const state = adminCustomerProfilesReducer(
      { ...initialAdminCustomerProfilesState, deleting: true },
      deleteAdminCustomerProfileFailure({ error: 'Delete failed' }),
    );

    expect(state.deleting).toBe(false);
    expect(state.mutationError).toBe('Delete failed');
    expect(state.error).toBeNull();
  });

  it('stores trust detail on load success', () => {
    const loadingState = adminCustomerProfilesReducer(
      { ...initialAdminCustomerProfilesState, profiles: [listItem] },
      loadAdminCustomerProfileTrustScore({ id: 'p-1' }),
    );
    const state = adminCustomerProfilesReducer(
      loadingState,
      loadAdminCustomerProfileTrustScoreSuccess({ detail: trustDetail }),
    );

    expect(state.trustScoreLoading).toBe(false);
    expect(state.trustScoreDetail?.score).toBe(120);
    expect(state.profiles[0].trustLevel).toBe('green');
  });

  it('stores trust detail on recompute success', () => {
    const refreshingState = adminCustomerProfilesReducer(
      { ...initialAdminCustomerProfilesState, profiles: [listItem] },
      recomputeAdminCustomerProfileTrustScore({ id: 'p-1' }),
    );
    const state = adminCustomerProfilesReducer(
      refreshingState,
      recomputeAdminCustomerProfileTrustScoreSuccess({ detail: trustDetail }),
    );

    expect(state.trustScoreRefreshing).toBe(false);
    expect(state.trustScoreDetail?.level).toBe('green');
  });

  it('stores trust errors', () => {
    const loadErrorState = adminCustomerProfilesReducer(
      { ...initialAdminCustomerProfilesState, trustScoreLoading: true },
      loadAdminCustomerProfileTrustScoreFailure({ error: 'Trust load failed' }),
    );
    const recomputeErrorState = adminCustomerProfilesReducer(
      { ...initialAdminCustomerProfilesState, trustScoreRefreshing: true },
      recomputeAdminCustomerProfileTrustScoreFailure({ error: 'Trust recompute failed' }),
    );

    expect(loadErrorState.mutationError).toBe('Trust load failed');
    expect(recomputeErrorState.mutationError).toBe('Trust recompute failed');
  });

  it('tracks custom data saving lifecycle', () => {
    const savingState = adminCustomerProfilesReducer(
      initialAdminCustomerProfilesState,
      saveAdminCustomerProfileCustomData({
        id: 'p-1',
        change: { stored: { customData: {}, customDataVersion: 'd1' }, next: { erpId: 'ERP-1' } },
      }),
    );
    const successState = adminCustomerProfilesReducer(
      savingState,
      saveAdminCustomerProfileCustomDataSuccess({
        detail: {
          id: 'p-1',
          userId: 'u-1',
          customerNumber: 'C-1',
          isComplete: true,
          version: 'v1',
          numberScope: '__shared__',
          customData: { erpId: 'ERP-1' },
          customDataVersion: 'd2',
          createdAt: '',
          updatedAt: '',
        },
      }),
    );
    const failureState = adminCustomerProfilesReducer(
      savingState,
      saveAdminCustomerProfileCustomDataFailure({ error: 'Save failed' }),
    );

    expect(savingState.customDataSaving).toBe(true);
    expect(successState.customDataSaving).toBe(false);
    expect(failureState.customDataSaving).toBe(false);
    expect(failureState.mutationError).toBe('Save failed');
  });

  it('keeps write errors apart from load errors and clears them', () => {
    const loadFailed = adminCustomerProfilesReducer(
      initialAdminCustomerProfilesState,
      loadAdminCustomerProfilesFailure({ error: 'Load failed' }),
    );
    const writeFailed = adminCustomerProfilesReducer(
      loadFailed,
      updateAdminCustomerProfileFailure({ error: 'Update failed' }),
    );

    expect(writeFailed).toEqual(expect.objectContaining({ error: 'Load failed', mutationError: 'Update failed' }));
    // A new write clears only its own error.
    expect(adminCustomerProfilesReducer(writeFailed, createAdminCustomerProfile({ dto: { userId: 'u-1' } }))).toEqual(
      expect.objectContaining({ error: 'Load failed', mutationError: null }),
    );
    expect(
      adminCustomerProfilesReducer(writeFailed, clearAdminCustomerProfilesMutationError()).mutationError,
    ).toBeNull();
  });
});
