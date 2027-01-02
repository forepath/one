import { initialAdminEmployeeProfilesState } from './admin-employee-profiles.reducer';
import {
  selectAdminEmployeeProfiles,
  selectAdminEmployeeProfilesCreating,
  selectAdminEmployeeProfilesLoading,
} from './admin-employee-profiles.selectors';

describe('adminEmployeeProfilesSelectors', () => {
  const profile = { id: 'employee-1', employeeNumber: 'E-00001' } as never;

  it('selectAdminEmployeeProfiles returns profiles', () => {
    expect(
      selectAdminEmployeeProfiles.projector({
        ...initialAdminEmployeeProfilesState,
        profiles: [profile],
      }),
    ).toEqual([profile]);
  });

  it('selectAdminEmployeeProfilesLoading returns loading flag', () => {
    expect(
      selectAdminEmployeeProfilesLoading.projector({
        ...initialAdminEmployeeProfilesState,
        loading: true,
      }),
    ).toBe(true);
  });

  it('selectAdminEmployeeProfilesCreating returns creating flag', () => {
    expect(
      selectAdminEmployeeProfilesCreating.projector({
        ...initialAdminEmployeeProfilesState,
        creating: true,
      }),
    ).toBe(true);
  });
});
