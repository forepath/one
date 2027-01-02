import { HttpClient, HttpParams } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { type Environment, ENVIRONMENT } from '@forepath/decabill/frontend/util-configuration';
import type { Observable } from 'rxjs';

import type { EmployeeTimeEntriesParams, PaginatedEmployeeTimeEntries } from '../types/profile-detail.types';

/** Time entries of an employee in all projects, newest first. */
@Injectable({ providedIn: 'root' })
export class EmployeeTimeEntriesService {
  private readonly http = inject(HttpClient);
  private readonly apiUrl = inject<Environment>(ENVIRONMENT).billing.urls.restApi;

  list(id: string, params: EmployeeTimeEntriesParams = {}): Observable<PaginatedEmployeeTimeEntries> {
    let httpParams = new HttpParams();

    if (params.limit != null) httpParams = httpParams.set('limit', String(params.limit));

    if (params.offset != null) httpParams = httpParams.set('offset', String(params.offset));

    if (params.from) httpParams = httpParams.set('from', params.from);

    if (params.to) httpParams = httpParams.set('to', params.to);

    return this.http.get<PaginatedEmployeeTimeEntries>(
      `${this.apiUrl}/admin/billing/employee-profiles/${id}/time-entries`,
      { params: httpParams },
    );
  }
}
