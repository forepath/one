import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import type { Environment } from '@forepath/decabill/frontend/util-configuration';
import { ENVIRONMENT } from '@forepath/decabill/frontend/util-configuration';
import type { Observable } from 'rxjs';

import type { ContributorNavigationResponse } from '../types/contributor-navigation.types';

/** Sidebar entries add-on modules contribute for the signed-in user. */
@Injectable({
  providedIn: 'root',
})
export class ContributorNavigationService {
  private readonly http = inject(HttpClient);
  private readonly environment = inject<Environment>(ENVIRONMENT);

  private get apiUrl(): string {
    return this.environment.billing.urls.restApi;
  }

  getNavigation(): Observable<ContributorNavigationResponse> {
    return this.http.get<ContributorNavigationResponse>(`${this.apiUrl}/contributor/navigation`);
  }
}
