import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { API_URL } from '@forepath/shared/frontend/util-contributor-ui';
import type { Observable } from 'rxjs';

import type {
  CreateNetworkPresetInput,
  NetworkPreset,
  NetworkPresetAssignmentCounts,
  NetworkPresetDetail,
  NetworkPresetKind,
  NetworkPresetService,
  UpdateNetworkPresetInput,
} from '../types/network-presets.types';
import { addonPath } from '../utils/network-paths.utils';

/** Presets of the customer, or of every customer for admins, and the services they can be applied to. */
@Injectable()
export class NetworkPresetsService {
  private readonly http = inject(HttpClient);
  private readonly apiUrl = inject(API_URL);

  listPresets(kind: NetworkPresetKind, isAdmin: boolean): Observable<NetworkPreset[]> {
    return this.http.get<NetworkPreset[]>(this.path(isAdmin), { params: { kind } });
  }

  getPreset(presetId: string, isAdmin: boolean): Observable<NetworkPresetDetail> {
    return this.http.get<NetworkPresetDetail>(this.path(isAdmin, presetId));
  }

  createPreset(input: CreateNetworkPresetInput, isAdmin: boolean): Observable<NetworkPreset> {
    return this.http.post<NetworkPreset>(this.path(isAdmin), input);
  }

  updatePreset(presetId: string, input: UpdateNetworkPresetInput, isAdmin: boolean): Observable<NetworkPreset> {
    return this.http.put<NetworkPreset>(this.path(isAdmin, presetId), input);
  }

  deletePreset(presetId: string, isAdmin: boolean): Observable<void> {
    return this.http.delete<void>(this.path(isAdmin, presetId));
  }

  /** Services presets can be assigned to; admins ask for those of one customer. */
  listServices(isAdmin: boolean, userId?: string): Observable<NetworkPresetService[]> {
    return this.http.get<NetworkPresetService[]>(`${addonPath(this.apiUrl, isAdmin)}/services`, {
      params: isAdmin && userId ? { userId } : {},
    });
  }

  assignPreset(
    presetId: string,
    services: ReadonlyArray<Pick<NetworkPresetService, 'subscriptionId' | 'itemId'>>,
    isAdmin: boolean,
  ): Observable<NetworkPresetAssignmentCounts> {
    return this.http.post<NetworkPresetAssignmentCounts>(`${this.path(isAdmin, presetId)}/services`, {
      services: services.map(({ subscriptionId, itemId }) => ({ subscriptionId, itemId })),
    });
  }

  resumeRollout(presetId: string, isAdmin: boolean): Observable<NetworkPreset> {
    return this.http.post<NetworkPreset>(`${this.path(isAdmin, presetId)}/rollout`, {});
  }

  private path(isAdmin: boolean, presetId?: string): string {
    const presets = `${addonPath(this.apiUrl, isAdmin)}/presets`;

    return presetId === undefined ? presets : `${presets}/${encodeURIComponent(presetId)}`;
  }
}
