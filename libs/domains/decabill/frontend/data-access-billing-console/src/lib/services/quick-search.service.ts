import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import type { Environment } from '@forepath/decabill/frontend/util-configuration';
import { ENVIRONMENT } from '@forepath/decabill/frontend/util-configuration';
import { map, type Observable } from 'rxjs';

import type { QuickSearchRecord, QuickSearchResponse } from '../types/quick-search.types';

/** Shorter texts are not searched by the API. */
export const QUICK_SEARCH_MIN_LENGTH = 2;
export const QUICK_SEARCH_MAX_LENGTH = 100;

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
