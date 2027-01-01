import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import type { Environment } from '@forepath/decabill/frontend/util-configuration';
import { ENVIRONMENT } from '@forepath/decabill/frontend/util-configuration';
import type { Observable } from 'rxjs';

import type { NetworkChangeResult } from './network-manager.types';
import type {
  CreateNetworkPresetInput,
  NetworkIpsMode,
  NetworkIpsSettingsInput,
  NetworkIpsState,
  NetworkPreset,
  NetworkPresetDetail,
  NetworkPresetKind,
  NetworkPresetService,
  NetworkServicePreset,
  NetworkServicePresets,
  UpdateNetworkPresetInput,
} from './network-presets.types';

const id = encodeURIComponent;

/** The service of a tab and the API area to use. */
export interface NetworkServiceRef {
  subscriptionId: string;
  itemId: string;
  adminMode: boolean;
}

/** IDS / IPS of a service and the presets of the Network add-on (customer or admin area). */
@Injectable({ providedIn: 'root' })
export class NetworkPresetsService {
  private readonly http = inject(HttpClient);
  private readonly environment = inject<Environment>(ENVIRONMENT);

  private root(admin: boolean): string {
    const api = this.environment.billing.urls.restApi;

    return admin ? `${api}/admin/billing` : api;
  }

  private base(admin: boolean): string {
    return `${this.root(admin)}/contributor/addon/network-manager`;
  }

  private item(ref: NetworkServiceRef): string {
    return `${this.root(ref.adminMode)}/subscriptions/${id(ref.subscriptionId)}/items/${id(ref.itemId)}/network-manager`;
  }

  // ---- IDS / IPS of a service ----

  ips(ref: NetworkServiceRef): Observable<NetworkIpsState> {
    return this.http.get<NetworkIpsState>(`${this.item(ref)}/ips`);
  }

  enableIps(ref: NetworkServiceRef, mode: NetworkIpsMode): Observable<{ started: boolean }> {
    return this.http.post<{ started: boolean }>(`${this.item(ref)}/ips/enable`, { mode });
  }

  disableIps(ref: NetworkServiceRef): Observable<{ started: boolean }> {
    return this.http.post<{ started: boolean }>(`${this.item(ref)}/ips/disable`, {});
  }

  saveIps(ref: NetworkServiceRef, settings: NetworkIpsSettingsInput): Observable<NetworkChangeResult> {
    return this.http.put<NetworkChangeResult>(`${this.item(ref)}/ips/settings`, settings);
  }

  blockAddress(ref: NetworkServiceRef, address: string): Observable<{ address: string }> {
    return this.http.post<{ address: string }>(`${this.item(ref)}/ips/block`, { address });
  }

  unblockAddress(ref: NetworkServiceRef, address: string): Observable<{ address: string }> {
    return this.http.post<{ address: string }>(`${this.item(ref)}/ips/unblock`, { address });
  }

  // ---- Presets of a service ----

  servicePresets(ref: NetworkServiceRef): Observable<NetworkServicePresets> {
    return this.http.get<NetworkServicePresets>(`${this.item(ref)}/presets`);
  }

  attachPreset(ref: NetworkServiceRef, presetId: string): Observable<NetworkServicePreset> {
    return this.http.post<NetworkServicePreset>(`${this.item(ref)}/presets`, { presetId });
  }

  saveOverrides(
    ref: NetworkServiceRef,
    assignmentId: string,
    overrides: Record<string, boolean>,
  ): Observable<NetworkServicePreset> {
    return this.http.put<NetworkServicePreset>(`${this.item(ref)}/presets/${id(assignmentId)}/overrides`, {
      overrides,
    });
  }

  /** Applies the newest version of the preset now (confirms an update, or repeats a failed attempt). */
  updateServicePreset(ref: NetworkServiceRef, assignmentId: string): Observable<NetworkServicePreset> {
    return this.http.post<NetworkServicePreset>(`${this.item(ref)}/presets/${id(assignmentId)}/update`, {});
  }

  detachPreset(ref: NetworkServiceRef, assignmentId: string): Observable<void> {
    return this.http.delete<void>(`${this.item(ref)}/presets/${id(assignmentId)}`);
  }

  // ---- Preset pages ----

  presets(kind: NetworkPresetKind, admin: boolean): Observable<NetworkPreset[]> {
    return this.http.get<NetworkPreset[]>(`${this.base(admin)}/presets`, { params: { kind } });
  }

  preset(presetId: string, admin: boolean): Observable<NetworkPresetDetail> {
    return this.http.get<NetworkPresetDetail>(`${this.base(admin)}/presets/${id(presetId)}`);
  }

  createPreset(input: CreateNetworkPresetInput, admin: boolean): Observable<NetworkPreset> {
    return this.http.post<NetworkPreset>(`${this.base(admin)}/presets`, input);
  }

  updatePreset(presetId: string, input: UpdateNetworkPresetInput, admin: boolean): Observable<NetworkPreset> {
    return this.http.put<NetworkPreset>(`${this.base(admin)}/presets/${id(presetId)}`, input);
  }

  deletePreset(presetId: string, admin: boolean): Observable<void> {
    return this.http.delete<void>(`${this.base(admin)}/presets/${id(presetId)}`);
  }

  /** Services presets can be assigned to; admins ask for those of one customer. */
  services(admin: boolean, userId?: string): Observable<NetworkPresetService[]> {
    return this.http.get<NetworkPresetService[]>(`${this.base(admin)}/services`, {
      params: admin && userId ? { userId } : {},
    });
  }

  assignPreset(
    presetId: string,
    services: ReadonlyArray<Pick<NetworkPresetService, 'subscriptionId' | 'itemId'>>,
    admin: boolean,
  ): Observable<{ assigned: number; skipped: number }> {
    return this.http.post<{ assigned: number; skipped: number }>(
      `${this.base(admin)}/presets/${id(presetId)}/services`,
      { services: services.map(({ subscriptionId, itemId }) => ({ subscriptionId, itemId })) },
    );
  }

  resumeRollout(presetId: string, admin: boolean): Observable<NetworkPreset> {
    return this.http.post<NetworkPreset>(`${this.base(admin)}/presets/${id(presetId)}/rollout`, {});
  }
}
