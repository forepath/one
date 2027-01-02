import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import type { SpoolJob, SpoolJobList, SpoolJobQuery } from '@decabill/output-api';
import { ENVIRONMENT, type Environment } from '@forepath/decabill/frontend/util-configuration';
import type { Observable } from 'rxjs';

@Injectable({ providedIn: 'root' })
export class SpoolJobsService {
  private readonly http = inject(HttpClient);
  private readonly environment = inject<Environment>(ENVIRONMENT);

  private get baseUrl(): string {
    return `${this.environment.billing.urls.restApi}/admin/billing/spooler/jobs`;
  }

  list(query: SpoolJobQuery): Observable<SpoolJobList> {
    const params = new HttpParams({
      fromObject: Object.fromEntries(Object.entries(query).filter(([, value]) => value !== undefined)),
    });

    return this.http.get<SpoolJobList>(this.baseUrl, { params });
  }

  downloadFile(id: string): Observable<Blob> {
    return this.http.get(`${this.baseUrl}/${id}/file`, { responseType: 'blob' });
  }

  retry(id: string): Observable<SpoolJob> {
    return this.http.post<SpoolJob>(`${this.baseUrl}/${id}/retry`, {});
  }

  cancel(id: string): Observable<SpoolJob> {
    return this.http.post<SpoolJob>(`${this.baseUrl}/${id}/cancel`, {});
  }
}
