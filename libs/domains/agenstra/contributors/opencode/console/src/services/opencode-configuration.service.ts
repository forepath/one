import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { API_URL } from '@forepath/shared/frontend/util-contributor-ui';
import type { Observable } from 'rxjs';

import type {
  ConfigurationTarget,
  OpencodeAgentsListDto,
  OpencodeCatalogListParams,
  OpencodeCommandsListDto,
  OpencodeConfigDto,
  OpencodeMcpAuthCallbackPayload,
  OpencodeMcpAuthStartDto,
  OpencodeMcpServerDto,
  OpencodeMcpServersListDto,
  OpencodeMcpServerStatusDto,
  OpencodeMcpStatusListDto,
  OpencodeProviderDto,
  OpencodeProvidersListDto,
  UpsertOpencodeConfigPayload,
} from '../types/configuration.types';

/** Configuration of all levels, catalogs of providers and MCP servers, and the sign-in to MCP servers. */
@Injectable()
export class OpencodeConfigurationService {
  private readonly http = inject(HttpClient);
  private readonly apiUrl = inject(API_URL);

  listProviders(params?: OpencodeCatalogListParams): Observable<OpencodeProvidersListDto> {
    return this.http.get<OpencodeProvidersListDto>(`${this.apiUrl}/opencode/providers`, {
      params: this.catalogParams(params),
    });
  }

  getProvider(id: string): Observable<OpencodeProviderDto> {
    return this.http.get<OpencodeProviderDto>(`${this.apiUrl}/opencode/providers/${encodeURIComponent(id)}`);
  }

  listMcpServers(params?: OpencodeCatalogListParams): Observable<OpencodeMcpServersListDto> {
    return this.http.get<OpencodeMcpServersListDto>(`${this.apiUrl}/opencode/mcp-servers`, {
      params: this.catalogParams(params),
    });
  }

  getMcpServer(name: string): Observable<OpencodeMcpServerDto> {
    return this.http.get<OpencodeMcpServerDto>(`${this.apiUrl}/opencode/mcp-servers/${encodeURIComponent(name)}`);
  }

  getConfiguration(target: ConfigurationTarget): Observable<OpencodeConfigDto> {
    return this.http.get<OpencodeConfigDto>(this.configurationUrl(target));
  }

  saveConfiguration(target: ConfigurationTarget, payload: UpsertOpencodeConfigPayload): Observable<OpencodeConfigDto> {
    return this.http.put<OpencodeConfigDto>(this.configurationUrl(target), payload);
  }

  listAgents(clientId: string, agentId: string): Observable<OpencodeAgentsListDto> {
    return this.http.get<OpencodeAgentsListDto>(`${this.environmentUrl(clientId, agentId)}/config/agents`);
  }

  listCommands(clientId: string, agentId: string): Observable<OpencodeCommandsListDto> {
    return this.http.get<OpencodeCommandsListDto>(`${this.environmentUrl(clientId, agentId)}/config/commands`);
  }

  listMcpStatuses(clientId: string, agentId: string): Observable<OpencodeMcpStatusListDto> {
    return this.http.get<OpencodeMcpStatusListDto>(`${this.environmentUrl(clientId, agentId)}/mcp`);
  }

  startMcpAuth(clientId: string, agentId: string, name: string): Observable<OpencodeMcpAuthStartDto> {
    return this.http.post<OpencodeMcpAuthStartDto>(`${this.mcpAuthUrl(clientId, agentId, name)}`, {});
  }

  completeMcpAuth(
    clientId: string,
    agentId: string,
    name: string,
    response: OpencodeMcpAuthCallbackPayload,
  ): Observable<OpencodeMcpServerStatusDto> {
    return this.http.post<OpencodeMcpServerStatusDto>(`${this.mcpAuthUrl(clientId, agentId, name)}/callback`, response);
  }

  private configurationUrl({ layer, clientId, agentId }: ConfigurationTarget): string {
    if (layer === 'global') return `${this.apiUrl}/admin/opencode/config`;

    if (!clientId) throw new Error('clientId is required');

    if (layer === 'workspace') return `${this.apiUrl}/clients/${clientId}/opencode/config`;

    if (!agentId) throw new Error('agentId is required');

    return `${this.environmentUrl(clientId, agentId)}/config`;
  }

  private environmentUrl(clientId: string, agentId: string): string {
    return `${this.apiUrl}/clients/${clientId}/agents/${agentId}/opencode`;
  }

  private mcpAuthUrl(clientId: string, agentId: string, name: string): string {
    return `${this.environmentUrl(clientId, agentId)}/mcp/${encodeURIComponent(name)}/auth`;
  }

  private catalogParams(params?: OpencodeCatalogListParams): HttpParams {
    let httpParams = new HttpParams();
    const search = params?.search?.trim();

    if (search) httpParams = httpParams.set('search', search);

    if (params?.limit != null) httpParams = httpParams.set('limit', String(params.limit));

    if (params?.offset != null) httpParams = httpParams.set('offset', String(params.offset));

    return httpParams;
  }
}
