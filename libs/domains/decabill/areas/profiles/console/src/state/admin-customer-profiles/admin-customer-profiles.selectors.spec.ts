import { type AdminCustomerProfilesState, initialAdminCustomerProfilesState } from './admin-customer-profiles.reducer';
import {
  selectAdminCustomerProfiles,
  selectAdminCustomerProfilesCustomDataSaving,
  selectAdminCustomerProfileTrustScoreDetail,
  selectAdminCustomerProfileTrustScoreLoading,
  selectAdminCustomerProfileTrustScoreRefreshing,
  selectAdminCustomerProfilesCreating,
  selectAdminCustomerProfilesDeleting,
  selectAdminCustomerProfilesError,
  selectAdminCustomerProfilesMutationError,
  selectAdminCustomerProfilesLoading,
  selectAdminCustomerProfilesState,
  selectAdminCustomerProfilesUpdating,
} from './admin-customer-profiles.selectors';

describe('adminCustomerProfilesSelectors', () => {
  const state: AdminCustomerProfilesState = {
    ...initialAdminCustomerProfilesState,
    profiles: [
      {
        id: 'p-1',
        userId: 'u-1',
        customerNumber: 'C-1',
        isComplete: true,
        createdAt: '',
        updatedAt: '',
      },
    ],
    loading: true,
    creating: true,
    updating: true,
    deleting: true,
    customDataSaving: true,
    trustScoreDetail: {
      profileId: 'p-1',
      userId: 'u-1',
      score: 120,
      level: 'green',
      baseScore: 100,
      factors: [],
      computedAt: '',
      sources: [],
    },
    trustScoreLoading: true,
    trustScoreRefreshing: true,
    error: 'err',
    mutationError: 'write failed',
  };
  const rootState = { adminCustomerProfiles: state };

  it('selects state slice', () => {
    expect(selectAdminCustomerProfilesState(rootState as never)).toEqual(state);
  });

  it('selects profiles', () => {
    expect(selectAdminCustomerProfiles(rootState as never)).toEqual(state.profiles);
  });

  it('selects loading flags', () => {
    expect(selectAdminCustomerProfilesLoading(rootState as never)).toBe(true);
    expect(selectAdminCustomerProfilesCreating(rootState as never)).toBe(true);
    expect(selectAdminCustomerProfilesUpdating(rootState as never)).toBe(true);
    expect(selectAdminCustomerProfilesDeleting(rootState as never)).toBe(true);
    expect(selectAdminCustomerProfilesCustomDataSaving(rootState as never)).toBe(true);
  });

  it('selects error', () => {
    expect(selectAdminCustomerProfilesError(rootState as never)).toBe('err');
    expect(selectAdminCustomerProfilesMutationError(rootState as never)).toBe('write failed');
  });

  it('selects trust score detail state', () => {
    expect(selectAdminCustomerProfileTrustScoreDetail(rootState as never)).toEqual(state.trustScoreDetail);
    expect(selectAdminCustomerProfileTrustScoreLoading(rootState as never)).toBe(true);
    expect(selectAdminCustomerProfileTrustScoreRefreshing(rootState as never)).toBe(true);
  });
});
