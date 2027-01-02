import { Injectable, inject } from '@angular/core';
import type {
  AdminSupplierProfileDetail,
  AdminSupplierProfileListItem,
  ProfileListQuery,
  ProfilePage,
  ProfileTrustScore,
  SupplierProfileOverview,
} from '@decabill/profiles-api';
import { Observable } from 'rxjs';

import { AdminSupplierProfilesService } from '../../services/admin-supplier-profiles.service';

/** One supplier at a time, and suggestions for fields. The list of the page is in the store. */
@Injectable({ providedIn: 'root' })
export class SupplierDetailsFacade {
  private readonly service = inject(AdminSupplierProfilesService);

  list(params?: ProfileListQuery): Observable<ProfilePage<AdminSupplierProfileListItem>> {
    return this.service.list(params);
  }

  getById(id: string): Observable<AdminSupplierProfileDetail> {
    return this.service.getById(id);
  }

  getOverview(id: string): Observable<SupplierProfileOverview> {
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
