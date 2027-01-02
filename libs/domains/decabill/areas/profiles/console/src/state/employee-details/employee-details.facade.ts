import { Injectable, inject } from '@angular/core';
import type {
  AdminEmployeeProfileDetail,
  EmployeeProfileOverview,
  ProfileTrustScore,
  RevaluedEmployeeCosts,
} from '@decabill/profiles-api';
import { Observable } from 'rxjs';

import { AdminEmployeeProfilesService } from '../../services/admin-employee-profiles.service';
import type { RevalueEmployeeCostsDto } from '../../types/profile-requests.types';

/** One employee at a time, for details and for actions on several. The list is in the store. */
@Injectable({ providedIn: 'root' })
export class EmployeeDetailsFacade {
  private readonly service = inject(AdminEmployeeProfilesService);

  getById(id: string): Observable<AdminEmployeeProfileDetail> {
    return this.service.getById(id);
  }

  getOverview(id: string): Observable<EmployeeProfileOverview> {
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

  revalue(id: string, dto: RevalueEmployeeCostsDto): Observable<RevaluedEmployeeCosts> {
    return this.service.revalue(id, dto);
  }
}
