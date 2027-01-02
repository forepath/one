import { TestBed } from '@angular/core/testing';
import { MockStore, provideMockStore } from '@ngrx/store/testing';
import { firstValueFrom } from 'rxjs';

import { clearEmployeeProfile, loadEmployeeProfile } from './employee-profile.actions';
import { EmployeeProfileFacade } from './employee-profile.facade';
import { initialEmployeeProfileState } from './employee-profile.reducer';

describe('EmployeeProfileFacade', () => {
  it('loads, clears and reads the own profile', async () => {
    const profile = { id: 'p1', employeeNumber: 'EMP-000001' };

    TestBed.configureTestingModule({
      providers: [provideMockStore({ initialState: { employeeProfile: { ...initialEmployeeProfileState, profile } } })],
    });

    const facade = TestBed.inject(EmployeeProfileFacade);
    const dispatch = jest.spyOn(TestBed.inject(MockStore), 'dispatch');

    facade.loadEmployeeProfile();
    facade.clearEmployeeProfile();

    expect(dispatch.mock.calls).toEqual([[loadEmployeeProfile()], [clearEmployeeProfile()]]);
    await expect(firstValueFrom(facade.profile$)).resolves.toEqual(profile);
    await expect(firstValueFrom(facade.employeeNumber$)).resolves.toBe('EMP-000001');
  });
});
