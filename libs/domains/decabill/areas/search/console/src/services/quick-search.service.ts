import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { QUICK_SEARCH_MAX_LENGTH, type QuickSearchRecord, type QuickSearchResponse } from '@decabill/search-api';
import type { Environment } from '@forepath/decabill/frontend/util-configuration';
import { ENVIRONMENT } from '@forepath/decabill/frontend/util-configuration';
import { map, type Observable } from 'rxjs';

/** Records of the signed-in user's console; the API only returns what the user may open. */
@Injectable({ providedIn: 'root' })
export class QuickSearchService {
  private readonly http = inject(HttpClient);
  private readonly environment = inject<Environment>(ENVIRONMENT);

  search(query: string): Observable<QuickSearchRecord[]> {
    return this.http
      .get<QuickSearchResponse>(`${this.environment.billing.urls.restApi}/quick-search`, {
        params: { q: query.slice(0, QUICK_SEARCH_MAX_LENGTH) },
      })
      .pipe(map((response) => response.items));
  }
}
