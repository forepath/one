import { inject, Injectable } from '@angular/core';
import type { OwnEmployeeApi } from '@decabill/profiles-api';

import { EmployeeProfileFacade } from '../state/employee-profile/employee-profile.facade';

@Injectable()
export class OwnEmployeeService implements OwnEmployeeApi {
  private readonly facade = inject(EmployeeProfileFacade);

  readonly employeeNumber$ = this.facade.employeeNumber$;

  load(): void {
    this.facade.loadEmployeeProfile();
  }

  clear(): void {
    this.facade.clearEmployeeProfile();
  }
}
