import { inject, Injectable } from '@angular/core';
import type { OwnCustomerApi } from '@decabill/profiles-api';

import { CustomerProfileFacade } from '../state/customer-profile/customer-profile.facade';

@Injectable()
export class OwnCustomerService implements OwnCustomerApi {
  private readonly facade = inject(CustomerProfileFacade);

  readonly profile$ = this.facade.getCustomerProfile$();
  readonly loading$ = this.facade.getCustomerProfileLoading$();
  readonly isUpdating$ = this.facade.getCustomerProfileUpdating$();
  readonly isComplete$ = this.facade.isCustomerProfileComplete$();

  load(): void {
    this.facade.loadCustomerProfile();
  }

  clear(): void {
    this.facade.clearCustomerProfile();
  }
}
