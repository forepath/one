import {
  builtinMcpServerLabel,
  type OpencodeBuiltinMcpPackage,
  type OpencodeBuiltinMcpRemote,
  type OpencodeBuiltinMcpServer,
} from '@forepath/agenstra/shared/util-opencode-mcp-servers';
import type { OpencodeBuiltinProvider } from '@forepath/agenstra/shared/util-opencode-providers';

/** A provider of the catalog, also where the server leaves out empty lists. */
export function normalizeCatalogProvider(
  provider: Pick<OpencodeBuiltinProvider, 'id' | 'name' | 'npm' | 'api'> & Partial<OpencodeBuiltinProvider>,
): OpencodeBuiltinProvider {
  return {
    id: provider.id,
    name: provider.name,
    env: provider.env ?? [],
    models: provider.models ?? [],
    npm: provider.npm,
    api: provider.api,
  };
}

/** A server of the MCP registry, also where the registry has no title or description. */
export function normalizeCatalogMcpServer(server: {
  name: string;
  title: string;
  description: string;
  version: string;
  status: string;
  websiteUrl?: string;
  packages?: readonly unknown[];
  remotes?: readonly unknown[];
}): OpencodeBuiltinMcpServer {
  return {
    name: server.name,
    title: server.title || server.name,
    description: server.description || server.title || server.name,
    version: server.version,
    status: server.status,
    websiteUrl: server.websiteUrl,
    packages: Array.isArray(server.packages) ? (server.packages as OpencodeBuiltinMcpPackage[]) : [],
    remotes: Array.isArray(server.remotes) ? (server.remotes as OpencodeBuiltinMcpRemote[]) : [],
  };
}

export function builtinProviderLabel(provider: { id: string; name: string }): string {
  return `${provider.name} (${provider.id})`;
}

export function builtinModelLabel(model: { id: string; name: string }): string {
  return model.name === model.id ? model.id : `${model.name} (${model.id})`;
}

export function builtinMcpServerOptionLabel(server: OpencodeBuiltinMcpServer): string {
  const label = builtinMcpServerLabel(server);

  return server.status === 'deprecated' ? `${label} (deprecated)` : label;
}
