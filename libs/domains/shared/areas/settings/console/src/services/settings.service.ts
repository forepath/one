import { HttpClient, HttpParams } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import type { SettingsOverviewResponse, SettingStateView } from '@forepath/settings-api';
import { withVersion } from '@forepath/shared/frontend/util-versions';
import type { Observable } from 'rxjs';

import { SETTINGS_ENVIRONMENT } from '../constants/settings.tokens';
import type { SettingChange, SettingsTarget } from '../types/setting-change.types';

@Injectable()
export class SettingsService {
  private readonly http = inject(HttpClient);
  private readonly environment = inject(SETTINGS_ENVIRONMENT);

  /** Without a target, the server decides which level the person sees first. */
  getOverview(target: SettingsTarget | null): Observable<SettingsOverviewResponse> {
    return this.http.get<SettingsOverviewResponse>(this.url(), { params: this.params(target) });
  }

  saveChange({ key, value, version, target }: SettingChange): Observable<SettingStateView> {
    const options = { ...withVersion(version), params: this.params(target) };

    return value === null
      ? this.http.delete<SettingStateView>(this.url(key), options)
      : this.http.put<SettingStateView>(this.url(key), { value }, options);
  }

  private url(...parts: string[]): string {
    return [this.environment.apiUrl, this.environment.basePath, ...parts.map(encodeURIComponent)].join('/');
  }

  private params(target: SettingsTarget | null): HttpParams {
    return new HttpParams({
      fromObject: {
        ...(target ? { level: target.level } : {}),
        ...(target?.level === 'tenant' && target.tenantId ? { viewTenantId: target.tenantId } : {}),
      },
    });
  }
}
