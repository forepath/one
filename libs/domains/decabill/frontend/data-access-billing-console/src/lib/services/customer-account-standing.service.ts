import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import type { Environment } from '@forepath/decabill/frontend/util-configuration';
import { ENVIRONMENT } from '@forepath/decabill/frontend/util-configuration';
import { Observable } from 'rxjs';

import type { CustomerAccountStanding } from '../types/customer-account-standing.types';

/** How well the signed-in user's own customer account stands, with the reasons. */
@Injectable({
  providedIn: 'root',
})
export class CustomerAccountStandingService {
  private readonly http = inject(HttpClient);
  private readonly environment = inject<Environment>(ENVIRONMENT);

  get(): Observable<CustomerAccountStanding> {
    return this.http.get<CustomerAccountStanding>(`${this.environment.billing.urls.restApi}/customer-account-standing`);
  }
}
