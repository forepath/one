import { initialEmployeeProfileState } from './employee-profile.reducer';
import {
  selectEmployeeNumber,
  selectEmployeeProfile,
  selectEmployeeProfileLoading,
} from './employee-profile.selectors';

const own = { id: 'p1', userId: 'u1', employeeNumber: ' EMP-000001 ', isComplete: true } as never;

describe('selectors of the own employee profile', () => {
  const state = { employeeProfile: { ...initialEmployeeProfileState, profile: own, loading: true } };

  it('reads the profile', () => {
    expect(selectEmployeeProfile(state)).toBe(own);
    expect(selectEmployeeProfileLoading(state)).toBe(true);
  });

  it('gives the number without spaces, or null', () => {
    expect(selectEmployeeNumber(state)).toBe('EMP-000001');
    expect(selectEmployeeNumber.projector(null)).toBeNull();
  });
});
