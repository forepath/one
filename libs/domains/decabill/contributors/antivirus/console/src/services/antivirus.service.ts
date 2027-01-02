import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { API_URL } from '@forepath/shared/frontend/util-contributor-ui';
import { Observable } from 'rxjs';

import type {
  AntivirusActionResponse,
  AntivirusFindingAction,
  AntivirusOverview,
  AntivirusQuarantineAction,
  AntivirusQuarantineResponse,
  AntivirusScan,
  AntivirusScanDetail,
  AntivirusScheduleInput,
  AntivirusSettingsInput,
  AntivirusSetupResponse,
  AntivirusSignatureUpdateResponse,
  AntivirusStartScanInput,
} from '../types/antivirus.types';

/** Antivirus API of a service (customer routes, or the admin routes in the admin console). */
@Injectable()
export class AntivirusService {
  private readonly http = inject(HttpClient);
  private readonly apiUrl = inject(API_URL);

  getOverview(subscriptionId: string, itemId: string, adminMode = false): Observable<AntivirusOverview> {
    return this.http.get<AntivirusOverview>(this.basePath(subscriptionId, itemId, adminMode));
  }

  getScan(subscriptionId: string, itemId: string, scanId: string, adminMode = false): Observable<AntivirusScanDetail> {
    return this.http.get<AntivirusScanDetail>(
      `${this.basePath(subscriptionId, itemId, adminMode)}/scans/${encodeURIComponent(scanId)}`,
    );
  }

  startScan(
    subscriptionId: string,
    itemId: string,
    input: AntivirusStartScanInput,
    adminMode = false,
  ): Observable<AntivirusScan> {
    return this.http.post<AntivirusScan>(`${this.basePath(subscriptionId, itemId, adminMode)}/scans`, input);
  }

  cancelScan(
    subscriptionId: string,
    itemId: string,
    scanId: string,
    adminMode = false,
  ): Observable<AntivirusActionResponse> {
    return this.http.post<AntivirusActionResponse>(
      `${this.basePath(subscriptionId, itemId, adminMode)}/scans/${encodeURIComponent(scanId)}/cancel`,
      {},
    );
  }

  runFindingAction(
    subscriptionId: string,
    itemId: string,
    scanId: string,
    findingId: string,
    action: AntivirusFindingAction,
    adminMode = false,
  ): Observable<AntivirusActionResponse> {
    return this.http.post<AntivirusActionResponse>(
      `${this.basePath(subscriptionId, itemId, adminMode)}/scans/${encodeURIComponent(scanId)}/findings/${encodeURIComponent(findingId)}/${action}`,
      {},
    );
  }

  listQuarantine(subscriptionId: string, itemId: string, adminMode = false): Observable<AntivirusQuarantineResponse> {
    return this.http.get<AntivirusQuarantineResponse>(`${this.basePath(subscriptionId, itemId, adminMode)}/quarantine`);
  }

  runQuarantineAction(
    subscriptionId: string,
    itemId: string,
    entryId: string,
    action: AntivirusQuarantineAction,
    adminMode = false,
  ): Observable<AntivirusActionResponse> {
    return this.http.post<AntivirusActionResponse>(
      `${this.basePath(subscriptionId, itemId, adminMode)}/quarantine/${encodeURIComponent(entryId)}/${action}`,
      {},
    );
  }

  updateSignatures(
    subscriptionId: string,
    itemId: string,
    adminMode = false,
  ): Observable<AntivirusSignatureUpdateResponse> {
    return this.http.post<AntivirusSignatureUpdateResponse>(
      `${this.basePath(subscriptionId, itemId, adminMode)}/signatures/update`,
      {},
    );
  }

  setSchedule(
    subscriptionId: string,
    itemId: string,
    input: AntivirusScheduleInput,
    adminMode = false,
  ): Observable<AntivirusActionResponse> {
    return this.http.put<AntivirusActionResponse>(
      `${this.basePath(subscriptionId, itemId, adminMode)}/schedule`,
      input,
    );
  }

  updateSettings(
    subscriptionId: string,
    itemId: string,
    input: AntivirusSettingsInput,
    adminMode = false,
  ): Observable<AntivirusActionResponse> {
    return this.http.put<AntivirusActionResponse>(
      `${this.basePath(subscriptionId, itemId, adminMode)}/settings`,
      input,
    );
  }

  install(subscriptionId: string, itemId: string, adminMode = false): Observable<AntivirusSetupResponse> {
    return this.http.post<AntivirusSetupResponse>(`${this.basePath(subscriptionId, itemId, adminMode)}/install`, {});
  }

  private basePath(subscriptionId: string, itemId: string, adminMode: boolean): string {
    return adminMode
      ? `${this.apiUrl}/admin/billing/subscriptions/${subscriptionId}/items/${itemId}/antivirus`
      : `${this.apiUrl}/subscriptions/${subscriptionId}/items/${itemId}/antivirus`;
  }
}
