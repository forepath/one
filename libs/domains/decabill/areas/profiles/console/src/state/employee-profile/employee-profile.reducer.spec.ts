import {
  clearEmployeeProfile,
  loadEmployeeProfile,
  loadEmployeeProfileFailure,
  loadEmployeeProfileSuccess,
} from './employee-profile.actions';
import { employeeProfileReducer, initialEmployeeProfileState } from './employee-profile.reducer';

const own = { id: 'p1', userId: 'u1', employeeNumber: ' EMP-000001 ', isComplete: true } as never;

describe('employeeProfileReducer', () => {
  it('stores the own profile, drops it on failure and on clear', () => {
    const loaded = employeeProfileReducer(initialEmployeeProfileState, loadEmployeeProfileSuccess({ profile: own }));

    expect(loaded.profile).toBe(own);
    expect(employeeProfileReducer(loaded, loadEmployeeProfile())).toMatchObject({ profile: own, loading: true });
    expect(employeeProfileReducer(loaded, loadEmployeeProfileFailure({ error: 'x' })).profile).toBeNull();
    expect(employeeProfileReducer(loaded, clearEmployeeProfile())).toEqual(initialEmployeeProfileState);
  });
});
