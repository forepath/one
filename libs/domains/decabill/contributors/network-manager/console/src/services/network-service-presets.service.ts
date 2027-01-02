import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { API_URL } from '@forepath/shared/frontend/util-contributor-ui';
import type { Observable } from 'rxjs';

import type { NetworkServicePreset, NetworkServicePresets, NetworkServiceRef } from '../types/network-presets.types';
import { servicePath } from '../utils/network-paths.utils';

/** Presets that one service uses. */
@Injectable()
export class NetworkServicePresetsService {
  private readonly http = inject(HttpClient);
  private readonly apiUrl = inject(API_URL);

  listPresets(ref: NetworkServiceRef): Observable<NetworkServicePresets> {
    return this.http.get<NetworkServicePresets>(this.path(ref));
  }

  attachPreset(ref: NetworkServiceRef, presetId: string): Observable<NetworkServicePreset> {
    return this.http.post<NetworkServicePreset>(this.path(ref), { presetId });
  }

  saveOverrides(
    ref: NetworkServiceRef,
    assignmentId: string,
    overrides: Record<string, boolean>,
  ): Observable<NetworkServicePreset> {
    return this.http.put<NetworkServicePreset>(`${this.path(ref, assignmentId)}/overrides`, { overrides });
  }

  /** Applies the newest version of the preset now (confirms an update, or repeats a failed attempt). */
  updatePreset(ref: NetworkServiceRef, assignmentId: string): Observable<NetworkServicePreset> {
    return this.http.post<NetworkServicePreset>(`${this.path(ref, assignmentId)}/update`, {});
  }

  detachPreset(ref: NetworkServiceRef, assignmentId: string): Observable<void> {
    return this.http.delete<void>(this.path(ref, assignmentId));
  }

  private path(ref: NetworkServiceRef, assignmentId?: string): string {
    const presets = `${servicePath(this.apiUrl, ref)}/presets`;

    return assignmentId ? `${presets}/${encodeURIComponent(assignmentId)}` : presets;
  }
}
