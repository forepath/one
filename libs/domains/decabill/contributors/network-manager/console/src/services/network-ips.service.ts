import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { API_URL } from '@forepath/shared/frontend/util-contributor-ui';
import type { Observable } from 'rxjs';

import type { NetworkChangeResult } from '../types/network-manager.types';
import type {
  NetworkIpsMode,
  NetworkIpsSettingsInput,
  NetworkIpsState,
  NetworkServiceRef,
} from '../types/network-presets.types';
import { servicePath } from '../utils/network-paths.utils';

/** IDS / IPS of one service. */
@Injectable()
export class NetworkIpsService {
  private readonly http = inject(HttpClient);
  private readonly apiUrl = inject(API_URL);

  getState(ref: NetworkServiceRef): Observable<NetworkIpsState> {
    return this.http.get<NetworkIpsState>(this.path(ref));
  }

  enable(ref: NetworkServiceRef, mode: NetworkIpsMode): Observable<{ started: boolean }> {
    return this.http.post<{ started: boolean }>(`${this.path(ref)}/enable`, { mode });
  }

  disable(ref: NetworkServiceRef): Observable<{ started: boolean }> {
    return this.http.post<{ started: boolean }>(`${this.path(ref)}/disable`, {});
  }

  saveSettings(ref: NetworkServiceRef, settings: NetworkIpsSettingsInput): Observable<NetworkChangeResult> {
    return this.http.put<NetworkChangeResult>(`${this.path(ref)}/settings`, settings);
  }

  blockAddress(ref: NetworkServiceRef, address: string): Observable<{ address: string }> {
    return this.http.post<{ address: string }>(`${this.path(ref)}/block`, { address });
  }

  unblockAddress(ref: NetworkServiceRef, address: string): Observable<{ address: string }> {
    return this.http.post<{ address: string }>(`${this.path(ref)}/unblock`, { address });
  }

  private path(ref: NetworkServiceRef): string {
    return `${servicePath(this.apiUrl, ref)}/ips`;
  }
}
