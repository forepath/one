import { Injectable, inject } from '@angular/core';
import { catchError, map, of, type Observable } from 'rxjs';

import { OpencodeConfigurationService } from '../../services/opencode-configuration.service';
import type {
  ConfigurationTarget,
  OpencodeAgentInfoDto,
  OpencodeConfigDto,
  OpencodeMcpAuthCallbackPayload,
  OpencodeMcpAuthStartDto,
  OpencodeMcpServerDto,
  OpencodeMcpServerStatusDto,
  OpencodeProviderDto,
  UpsertOpencodeConfigPayload,
} from '../../types/configuration.types';

/** Configurations and what the editor looks up. The draft itself stays with the editor, so nothing is kept here. */
@Injectable()
export class ConfigurationFacade {
  private readonly service = inject(OpencodeConfigurationService);

  load(target: ConfigurationTarget): Observable<OpencodeConfigDto> {
    return this.service.getConfiguration(target);
  }

  save(target: ConfigurationTarget, payload: UpsertOpencodeConfigPayload): Observable<OpencodeConfigDto> {
    return this.service.saveConfiguration(target, payload);
  }

  /** Providers of the catalog, or none where it cannot be read. */
  searchProviders(search: string | undefined, limit: number): Observable<OpencodeProviderDto[]> {
    return this.service.listProviders({ search, limit }).pipe(
      map(({ providers }) => providers ?? []),
      catchError(() => of([])),
    );
  }

  findProvider(id: string): Observable<OpencodeProviderDto | null> {
    return this.service.getProvider(id).pipe(catchError(() => of(null)));
  }

  /** MCP servers of the registry, or none where it cannot be read. */
  searchMcpServers(search: string, limit: number): Observable<OpencodeMcpServerDto[]> {
    return this.service.listMcpServers({ search, limit }).pipe(
      map(({ servers }) => servers ?? []),
      catchError(() => of([])),
    );
  }

  findMcpServer(name: string): Observable<OpencodeMcpServerDto | null> {
    return this.service.getMcpServer(name).pipe(catchError(() => of(null)));
  }

  listAgents(clientId: string, agentId: string): Observable<OpencodeAgentInfoDto[]> {
    return this.service.listAgents(clientId, agentId).pipe(map(({ agents }) => agents ?? []));
  }

  /** State of the MCP servers of an environment, by their name. */
  listMcpStatuses(clientId: string, agentId: string): Observable<Record<string, OpencodeMcpServerStatusDto>> {
    return this.service
      .listMcpStatuses(clientId, agentId)
      .pipe(
        map(({ servers }) =>
          Object.fromEntries((servers ?? []).filter((server) => server?.name).map((server) => [server.name, server])),
        ),
      );
  }

  startMcpAuth(clientId: string, agentId: string, name: string): Observable<OpencodeMcpAuthStartDto> {
    return this.service.startMcpAuth(clientId, agentId, name);
  }

  completeMcpAuth(
    clientId: string,
    agentId: string,
    name: string,
    response: OpencodeMcpAuthCallbackPayload,
  ): Observable<OpencodeMcpServerStatusDto> {
    return this.service.completeMcpAuth(clientId, agentId, name, response);
  }
}
