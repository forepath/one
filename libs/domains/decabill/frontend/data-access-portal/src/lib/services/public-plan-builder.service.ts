import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { ENVIRONMENT, type EnvironmentWithLandingAndCommunication } from '@forepath/shared/frontend/util-configuration';
import { Observable } from 'rxjs';

import {
  PUBLIC_APPLICATIONS_PATH,
  PUBLIC_DOMAIN_ENDINGS_PATH,
  PUBLIC_SERVICE_PLAN_OFFERINGS_PATH,
} from '../constants/service-plans.constants';
import type {
  PublicApplication,
  PublicDomainEnding,
  PublicPlanBuilderOptions,
  PublicPlanBuilderOptionsParams,
  PublicPlanEstimate,
  PublicPlanEstimateRequest,
} from '../types/public-plan-builder.types';

/** Price calculator, public app list and domain price list for websites (no sign-in). */
@Injectable({ providedIn: 'root' })
export class PublicPlanBuilderService {
  private readonly http = inject(HttpClient);
  private readonly environment = inject<EnvironmentWithLandingAndCommunication>(ENVIRONMENT);

  private get apiUrl(): string {
    return this.environment.landing.urls.restApi ?? '';
  }

  /** What a plan offers for the given provider and region, with final prices. */
  getOptions(planId: string, params: PublicPlanBuilderOptionsParams = {}): Observable<PublicPlanBuilderOptions> {
    let httpParams = new HttpParams();

    for (const [key, value] of Object.entries(params)) {
      if (value !== undefined && value !== '' && value !== false) {
        httpParams = httpParams.set(key, String(value));
      }
    }

    return this.http.get<PublicPlanBuilderOptions>(`${this.planUrl(planId)}/options`, { params: httpParams });
  }

  estimate(planId: string, request: PublicPlanEstimateRequest): Observable<PublicPlanEstimate> {
    return this.http.post<PublicPlanEstimate>(`${this.planUrl(planId)}/estimate`, request);
  }

  listApplications(): Observable<PublicApplication[]> {
    return this.http.get<PublicApplication[]>(`${this.apiUrl}/${PUBLIC_APPLICATIONS_PATH}`);
  }

  /** Domain endings that can be ordered; without a currency in the default one of the API. */
  listDomainEndings(currency?: string): Observable<PublicDomainEnding[]> {
    return this.http.get<PublicDomainEnding[]>(`${this.apiUrl}/${PUBLIC_DOMAIN_ENDINGS_PATH}`, {
      params: currency ? { currency } : {},
    });
  }

  private planUrl(planId: string): string {
    return `${this.apiUrl}/${PUBLIC_SERVICE_PLAN_OFFERINGS_PATH}/${encodeURIComponent(planId)}`;
  }
}
