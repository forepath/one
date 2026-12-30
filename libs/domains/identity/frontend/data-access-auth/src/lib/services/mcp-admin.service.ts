import { HttpClient, HttpParams } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { IDENTITY_AUTH_ENVIRONMENT } from '@forepath/identity/frontend';
import type { Observable } from 'rxjs';

import type {
  McpActivityList,
  McpActivityQuery,
  McpOperation,
  McpSettings,
  UpdateMcpSettings,
} from '../types/mcp.types';

/** Administration of the product's MCP server (`/mcp-settings`, administrators only). */
@Injectable({ providedIn: 'root' })
export class McpAdminService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = `${inject(IDENTITY_AUTH_ENVIRONMENT).apiUrl}/mcp-settings`;

  getSettings(): Observable<McpSettings> {
    return this.http.get<McpSettings>(this.baseUrl);
  }

  updateSettings(changes: UpdateMcpSettings): Observable<McpSettings> {
    return this.http.put<McpSettings>(this.baseUrl, changes);
  }

  listOperations(): Observable<McpOperation[]> {
    return this.http.get<McpOperation[]>(`${this.baseUrl}/operations`);
  }

  listActivity(query: McpActivityQuery): Observable<McpActivityList> {
    let params = new HttpParams().set('limit', query.limit).set('offset', query.offset);

    if (query.search?.trim()) {
      params = params.set('search', query.search.trim());
    }

    if (query.outcome) {
      params = params.set('outcome', query.outcome);
    }

    return this.http.get<McpActivityList>(`${this.baseUrl}/activity`, { params });
  }
}
