import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { type Environment, ENVIRONMENT } from '@forepath/decabill/frontend/util-configuration';
import type { Observable } from 'rxjs';

import type { SubscriptionResponse } from '../types/billing.types';
import type { CustomerReferencesInput } from '../types/customer-references.types';

/** References on the future invoices of a subscription. */
@Injectable({ providedIn: 'root' })
export class SubscriptionReferencesService {
  private readonly http = inject(HttpClient);
  private readonly apiUrl = inject<Environment>(ENVIRONMENT).billing.urls.restApi;

  updateOwn(subscriptionId: string, customerReferences: CustomerReferencesInput): Observable<SubscriptionResponse> {
    return this.http.put<SubscriptionResponse>(`${this.apiUrl}/subscriptions/${subscriptionId}/references`, {
      customerReferences,
    });
  }

  updateForCustomer(
    subscriptionId: string,
    customerReferences: CustomerReferencesInput,
  ): Observable<SubscriptionResponse> {
    return this.http.put<SubscriptionResponse>(
      `${this.apiUrl}/admin/billing/subscriptions/${subscriptionId}/references`,
      { customerReferences },
    );
  }
}
