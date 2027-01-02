import { Injectable, inject } from '@angular/core';
import type { AdminCustomerProfileDetail, CustomerProfileOverview, ProfileTrustScore } from '@decabill/profiles-api';
import { Observable } from 'rxjs';

import { AdminCustomerProfilesService } from '../../services/admin-customer-profiles.service';

/** One customer at a time, for details and for actions on several. The list is in the store. */
@Injectable({ providedIn: 'root' })
export class CustomerDetailsFacade {
  private readonly service = inject(AdminCustomerProfilesService);

  getById(id: string): Observable<AdminCustomerProfileDetail> {
    return this.service.getById(id);
  }

  getOverview(id: string): Observable<CustomerProfileOverview> {
    return this.service.getOverview(id);
  }

  getTrustScore(id: string): Observable<ProfileTrustScore> {
    return this.service.getTrustScore(id);
  }

  recomputeTrustScore(id: string): Observable<ProfileTrustScore> {
    return this.service.recomputeTrustScore(id);
  }

  delete(id: string): Observable<void> {
    return this.service.delete(id);
  }
}
