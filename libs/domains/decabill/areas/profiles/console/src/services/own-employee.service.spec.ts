import { TestBed } from '@angular/core/testing';
import { firstValueFrom, of } from 'rxjs';

import { EmployeeProfileFacade } from '../state/employee-profile/employee-profile.facade';

import { OwnEmployeeService } from './own-employee.service';

describe('OwnEmployeeService', () => {
  it('offers the number of the own employee profile', async () => {
    const facade = { employeeNumber$: of('E-1'), loadEmployeeProfile: jest.fn(), clearEmployeeProfile: jest.fn() };

    TestBed.configureTestingModule({
      providers: [OwnEmployeeService, { provide: EmployeeProfileFacade, useValue: facade }],
    });

    const service = TestBed.inject(OwnEmployeeService);

    await expect(firstValueFrom(service.employeeNumber$)).resolves.toBe('E-1');

    service.load();
    service.clear();
    expect(facade.loadEmployeeProfile).toHaveBeenCalledTimes(1);
    expect(facade.clearEmployeeProfile).toHaveBeenCalledTimes(1);
  });
});
