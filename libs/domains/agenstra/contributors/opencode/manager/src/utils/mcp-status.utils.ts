import { isPlatformContextMcpServerKey } from '@forepath/agenstra/shared/util-opencode-config';

import type { OpencodeMcpServerStatusDto } from '../dto/agent-opencode-config.dto';

export function mapSingleMcpStatus(name: string, raw: unknown): OpencodeMcpServerStatusDto {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { name, status: 'failed', error: 'Invalid MCP status payload' };
  }

  const entry = raw as Record<string, unknown>;
  const status = entry['status'];

  if (
    status === 'connected' ||
    status === 'disabled' ||
    status === 'failed' ||
    status === 'needs_auth' ||
    status === 'needs_client_registration'
  ) {
    return {
      name,
      status,
      error: typeof entry['error'] === 'string' ? entry['error'] : undefined,
    };
  }

  return {
    name,
    status: 'failed',
    error: typeof entry['error'] === 'string' ? entry['error'] : `Unknown MCP status: ${String(status)}`,
  };
}

export function mapMcpStatusRecord(data: Record<string, unknown> | null | undefined): OpencodeMcpServerStatusDto[] {
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    return [];
  }

  const servers: OpencodeMcpServerStatusDto[] = [];

  for (const [name, raw] of Object.entries(data)) {
    // The platform context server is managed by Agenstra, not part of the user's MCP configuration.
    if (!name.trim() || isPlatformContextMcpServerKey(name)) {
      continue;
    }

    servers.push(mapSingleMcpStatus(name, raw));
  }

  servers.sort((a, b) => a.name.localeCompare(b.name));

  return servers;
}
