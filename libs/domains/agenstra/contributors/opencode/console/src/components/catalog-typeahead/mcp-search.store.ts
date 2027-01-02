import { Injectable, inject } from '@angular/core';
import {
  filterBuiltinMcpServersByAllowDeny,
  unusedBuiltinMcpServers,
  type OpencodeBuiltinMcpServer,
} from '@forepath/agenstra/shared/util-opencode-mcp-servers';
import { map, type Observable } from 'rxjs';

import { CATALOG_SEARCH_LIMIT } from '../../constants/editor.constants';
import { ConfigurationFacade } from '../../state/configuration/configuration.facade';
import type { McpSearchField, CatalogOption } from '../../types/editor.types';
import { builtinMcpServerOptionLabel, normalizeCatalogMcpServer } from '../../utils/catalog.utils';
import { CatalogStore } from '../configuration-editor/catalog.store';
import { DraftStore } from '../configuration-editor/draft.store';
import { McpServersStore } from '../mcp-section/mcp-servers.store';

import { CatalogSearchStore } from './catalog-search.store';

/** Search in the MCP servers of the registry. */
@Injectable()
export class McpSearchStore extends CatalogSearchStore<OpencodeBuiltinMcpServer, McpSearchField> {
  private readonly facade = inject(ConfigurationFacade);
  private readonly catalog = inject(CatalogStore);
  private readonly draft = inject(DraftStore);
  private readonly servers = inject(McpServersStore);

  describe(server: OpencodeBuiltinMcpServer): CatalogOption {
    return { key: server.name, label: builtinMcpServerOptionLabel(server) };
  }

  protected searchCatalog(term: string): Observable<OpencodeBuiltinMcpServer[]> {
    return this.facade
      .searchMcpServers(term, CATALOG_SEARCH_LIMIT)
      .pipe(map((servers) => servers.map((server) => normalizeCatalogMcpServer(server))));
  }

  protected keepItems(servers: readonly OpencodeBuiltinMcpServer[]): void {
    this.catalog.keepMcpServers(servers);
  }

  protected filterFor(
    field: McpSearchField,
    servers: readonly OpencodeBuiltinMcpServer[],
  ): readonly OpencodeBuiltinMcpServer[] {
    if (field !== 'servers') return unusedBuiltinMcpServers(servers, this.draft.stringListItems(field));

    const allowed = filterBuiltinMcpServersByAllowDeny(
      servers,
      this.draft.stringListItems('mcp_allow'),
      this.draft.stringListItems('mcp_deny'),
    );
    const keys = this.servers.mcpServerEntries().map(({ key }) => key);
    const names = keys.flatMap((key) => this.servers.findRegistryServer(key)?.name ?? []);

    return unusedBuiltinMcpServers(allowed, [...keys, ...names]);
  }
}
