import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import type { Environment } from '@forepath/decabill/frontend/util-configuration';
import { ENVIRONMENT } from '@forepath/decabill/frontend/util-configuration';
import { Observable } from 'rxjs';

import type {
  ScriptResponse,
  CreateScriptDto,
  IntegratedStackChildAddons,
  ListParams,
  UpdateChildAddonsDto,
  UpdateScriptDto,
} from '../types/billing.types';

@Injectable({
  providedIn: 'root',
})
export class ScriptsService {
  private readonly http = inject(HttpClient);
  private readonly environment = inject<Environment>(ENVIRONMENT);

  private get apiUrl(): string {
    return this.environment.billing.urls.restApi;
  }

  listScripts(params?: ListParams): Observable<ScriptResponse[]> {
    let httpParams = new HttpParams();

    if (params?.limit !== undefined) {
      httpParams = httpParams.set('limit', params.limit.toString());
    }

    if (params?.offset !== undefined) {
      httpParams = httpParams.set('offset', params.offset.toString());
    }

    if (params?.search?.trim()) {
      httpParams = httpParams.set('search', params.search.trim());
    }

    return this.http.get<ScriptResponse[]>(`${this.apiUrl}/scripts`, { params: httpParams });
  }

  getScript(id: string): Observable<ScriptResponse> {
    return this.http.get<ScriptResponse>(`${this.apiUrl}/scripts/${id}`);
  }

  createScript(dto: CreateScriptDto): Observable<ScriptResponse> {
    return this.http.post<ScriptResponse>(`${this.apiUrl}/scripts`, dto);
  }

  updateScript(id: string, dto: UpdateScriptDto): Observable<ScriptResponse> {
    return this.http.post<ScriptResponse>(`${this.apiUrl}/scripts/${id}`, dto);
  }

  deleteScript(id: string): Observable<void> {
    return this.http.delete<void>(`${this.apiUrl}/scripts/${id}`);
  }

  /** Integrated stacks with their child addons (admin). */
  listIntegratedStacks(): Observable<IntegratedStackChildAddons[]> {
    return this.http.get<IntegratedStackChildAddons[]>(`${this.apiUrl}/integrated-stacks`);
  }

  updateIntegratedStackChildAddons(key: string, dto: UpdateChildAddonsDto): Observable<IntegratedStackChildAddons> {
    return this.http.put<IntegratedStackChildAddons>(
      `${this.apiUrl}/integrated-stacks/${encodeURIComponent(key)}/child-addons`,
      dto,
    );
  }
}
