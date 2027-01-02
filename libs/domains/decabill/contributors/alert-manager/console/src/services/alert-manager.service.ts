import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { API_URL } from '@forepath/shared/frontend/util-contributor-ui';
import { concat, last, type Observable } from 'rxjs';

import type {
  AlertChannel,
  AlertChannelInput,
  AlertDataset,
  AlertIncidentPage,
  AlertIncidentQuery,
  AlertPreset,
  AlertPresetInput,
  AlertRule,
  AlertRuleInput,
  AlertServiceOverview,
  AlertServiceRef,
  AlertServiceRow,
  AlertThreshold,
} from '../types/alert-manager.types';

const id = encodeURIComponent;

function ownerParams(admin: boolean, userId?: string | null): HttpParams {
  return admin && userId ? new HttpParams().set('userId', userId) : new HttpParams();
}

/** Alerts API of the caller (`alerts:read` / `alerts:write`) or in admin mode (`alerts:admin`, every customer). */
@Injectable()
export class AlertManagerService {
  private readonly http = inject(HttpClient);
  private readonly apiUrl = inject(API_URL);

  getOverview(service: AlertServiceRef, admin: boolean): Observable<AlertServiceOverview> {
    return this.http.get<AlertServiceOverview>(this.item(service, admin));
  }

  listDatasets(service: AlertServiceRef, admin: boolean): Observable<AlertDataset[]> {
    return this.http.get<AlertDataset[]>(`${this.item(service, admin)}/datasets`);
  }

  /** Limits of the active alerts, for the lines in charts. */
  listThresholds(service: AlertServiceRef, admin: boolean): Observable<AlertThreshold[]> {
    return this.http.get<AlertThreshold[]>(`${this.item(service, admin)}/thresholds`);
  }

  saveRule(
    service: AlertServiceRef,
    ruleId: string | null,
    rule: AlertRuleInput,
    admin: boolean,
  ): Observable<AlertRule> {
    const url = `${this.item(service, admin)}/rules`;

    return ruleId ? this.http.put<AlertRule>(`${url}/${id(ruleId)}`, rule) : this.http.post<AlertRule>(url, rule);
  }

  deleteRule(service: AlertServiceRef, ruleId: string, admin: boolean): Observable<void> {
    return this.http.delete<void>(`${this.item(service, admin)}/rules/${id(ruleId)}`);
  }

  setRuleEnabled(service: AlertServiceRef, ruleId: string, enabled: boolean, admin: boolean): Observable<AlertRule> {
    return this.http.put<AlertRule>(`${this.item(service, admin)}/rules/${id(ruleId)}/enabled`, { enabled });
  }

  /** `null` ends the mute. */
  muteRule(service: AlertServiceRef, ruleId: string, minutes: number | null, admin: boolean): Observable<AlertRule> {
    return this.http.put<AlertRule>(`${this.item(service, admin)}/rules/${id(ruleId)}/mute`, { minutes });
  }

  listServices(admin: boolean, userId?: string | null): Observable<AlertServiceRow[]> {
    return this.http.get<AlertServiceRow[]>(`${this.base(admin)}/services`, { params: ownerParams(admin, userId) });
  }

  listIncidents(query: AlertIncidentQuery, admin: boolean): Observable<AlertIncidentPage> {
    let params = ownerParams(admin, query.userId).set('limit', query.limit).set('offset', query.offset);

    if (query.itemId) params = params.set('itemId', query.itemId);

    if (query.status) params = params.set('status', query.status);

    return this.http.get<AlertIncidentPage>(`${this.base(admin)}/incidents`, { params });
  }

  listChannels(admin: boolean, userId?: string | null): Observable<AlertChannel[]> {
    return this.http.get<AlertChannel[]>(`${this.base(admin)}/channels`, { params: ownerParams(admin, userId) });
  }

  createChannel(channel: AlertChannelInput, admin: boolean): Observable<AlertChannel> {
    return this.http.post<AlertChannel>(`${this.base(admin)}/channels`, channel);
  }

  updateChannel(channelId: string, channel: AlertChannelInput, admin: boolean): Observable<AlertChannel> {
    return this.http.put<AlertChannel>(`${this.base(admin)}/channels/${id(channelId)}`, channel);
  }

  deleteChannel(channelId: string, admin: boolean): Observable<void> {
    return this.http.delete<void>(`${this.base(admin)}/channels/${id(channelId)}`);
  }

  setDefaultChannel(channelId: string, admin: boolean): Observable<AlertChannel> {
    return this.http.post<AlertChannel>(`${this.base(admin)}/channels/${id(channelId)}/default`, {});
  }

  requestCode(channelId: string, admin: boolean): Observable<AlertChannel> {
    return this.http.post<AlertChannel>(`${this.base(admin)}/channels/${id(channelId)}/code`, {});
  }

  confirmChannel(channelId: string, code: string, admin: boolean): Observable<AlertChannel> {
    return this.http.post<AlertChannel>(`${this.base(admin)}/channels/${id(channelId)}/confirm`, { code });
  }

  rotateSecret(channelId: string, admin: boolean): Observable<AlertChannel> {
    return this.http.post<AlertChannel>(`${this.base(admin)}/channels/${id(channelId)}/secret`, {});
  }

  testChannel(channelId: string, admin: boolean): Observable<void> {
    return this.http.post<void>(`${this.base(admin)}/channels/${id(channelId)}/test`, {});
  }

  listPresets(admin: boolean, userId?: string | null): Observable<AlertPreset[]> {
    return this.http.get<AlertPreset[]>(`${this.base(admin)}/presets`, { params: ownerParams(admin, userId) });
  }

  savePreset(presetId: string | null, preset: AlertPresetInput, admin: boolean): Observable<AlertPreset> {
    const url = `${this.base(admin)}/presets`;

    return presetId
      ? this.http.put<AlertPreset>(`${url}/${id(presetId)}`, preset)
      : this.http.post<AlertPreset>(url, preset);
  }

  /** `keepRules`: services keep the alerts of the preset as their own. */
  deletePreset(presetId: string, keepRules: boolean, admin: boolean): Observable<void> {
    return this.http.delete<void>(`${this.base(admin)}/presets/${id(presetId)}`, { params: { keepRules } });
  }

  assignPreset(presetId: string, itemIds: string[], admin: boolean): Observable<AlertPreset> {
    return this.http.post<AlertPreset>(`${this.base(admin)}/presets/${id(presetId)}/services`, { itemIds });
  }

  applyPresetUpdate(presetId: string, itemId: string, admin: boolean): Observable<AlertPreset> {
    return this.http.post<AlertPreset>(`${this.base(admin)}/presets/${id(presetId)}/services/${id(itemId)}/update`, {});
  }

  detachPreset(presetId: string, itemId: string, keepRules: boolean, admin: boolean): Observable<AlertPreset> {
    return this.http.delete<AlertPreset>(`${this.base(admin)}/presets/${id(presetId)}/services/${id(itemId)}`, {
      params: { keepRules },
    });
  }

  /** One request after the other; the first failure ends them. At least one service has to change. */
  changePresetServices(
    presetId: string,
    { added, removed, keepRules }: { added: readonly string[]; removed: readonly string[]; keepRules: boolean },
    admin: boolean,
  ): Observable<AlertPreset> {
    return concat(
      ...(added.length > 0 ? [this.assignPreset(presetId, [...added], admin)] : []),
      ...removed.map((itemId) => this.detachPreset(presetId, itemId, keepRules, admin)),
    ).pipe(last());
  }

  private root(admin: boolean): string {
    return admin ? `${this.apiUrl}/admin/billing` : this.apiUrl;
  }

  private base(admin: boolean): string {
    return `${this.root(admin)}/contributor/addon/alert-manager`;
  }

  private item({ subscriptionId, itemId }: AlertServiceRef, admin: boolean): string {
    return `${this.root(admin)}/subscriptions/${id(subscriptionId)}/items/${id(itemId)}/alert-manager`;
  }
}
