import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { ENVIRONMENT, type EnvironmentWithLandingAndCommunication } from '@forepath/shared/frontend/util-configuration';
import { Observable } from 'rxjs';

import { PUBLIC_SERVICE_PLAN_OFFERINGS_PATH } from '../constants/service-plans.constants';
import type {
  PublicServicePlanOffering,
  PublicServicePlanOfferingsListParams,
} from '../types/portal-service-plans.types';

@Injectable({
  providedIn: 'root',
})
export class PublicServicePlanOfferingsService {
  private readonly http = inject(HttpClient);
  private readonly environment = inject<EnvironmentWithLandingAndCommunication>(ENVIRONMENT);

  private get apiUrl(): string {
    return this.environment.landing.urls.restApi ?? '';
  }

  listOfferings(params?: PublicServicePlanOfferingsListParams): Observable<PublicServicePlanOffering[]> {
    let httpParams = new HttpParams();

    if (params?.limit !== undefined) {
      httpParams = httpParams.set('limit', params.limit.toString());
    }

    if (params?.offset !== undefined) {
      httpParams = httpParams.set('offset', params.offset.toString());
    }

    if (params?.serviceTypeId !== undefined && params.serviceTypeId !== '') {
      httpParams = httpParams.set('serviceTypeId', params.serviceTypeId);
    }

    if (params?.currency) {
      httpParams = httpParams.set('currency', params.currency);
    }

    return this.http.get<PublicServicePlanOffering[]>(`${this.apiUrl}/${PUBLIC_SERVICE_PLAN_OFFERINGS_PATH}`, {
      params: httpParams,
    });
  }

  /** Cheapest offering; `currency` = ISO 4217 code of the prices (default: the tenant default currency). */
  getCheapestOffering(serviceTypeId?: string, currency?: string): Observable<PublicServicePlanOffering> {
    let httpParams = new HttpParams();

    if (serviceTypeId !== undefined && serviceTypeId !== '') {
      httpParams = httpParams.set('serviceTypeId', serviceTypeId);
    }

    if (currency) {
      httpParams = httpParams.set('currency', currency);
    }

    return this.http.get<PublicServicePlanOffering>(`${this.apiUrl}/${PUBLIC_SERVICE_PLAN_OFFERINGS_PATH}/cheapest`, {
      params: httpParams,
    });
  }
}
