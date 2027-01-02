import { Injectable, inject } from '@angular/core';
import { Store } from '@ngrx/store';

import { clearEmployeeProfile, loadEmployeeProfile } from './employee-profile.actions';
import { selectEmployeeNumber, selectEmployeeProfile } from './employee-profile.selectors';

/** Own employee profile of the signed-in admin / manager (the console shows its number in admin mode). */
@Injectable({ providedIn: 'root' })
export class EmployeeProfileFacade {
  private readonly store = inject(Store);

  readonly profile$ = this.store.select(selectEmployeeProfile);
  readonly employeeNumber$ = this.store.select(selectEmployeeNumber);

  loadEmployeeProfile(): void {
    this.store.dispatch(loadEmployeeProfile());
  }

  clearEmployeeProfile(): void {
    this.store.dispatch(clearEmployeeProfile());
  }
}
