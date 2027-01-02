import type { JsonObject } from '@forepath/agenstra/shared/util-opencode-config';
import {
  seedMcpServerFromCatalog,
  type OpencodeBuiltinMcpServer,
} from '@forepath/agenstra/shared/util-opencode-mcp-servers';

/** Entry for a server of the registry, or `null` where the registry does not say how to start or reach it. */
export function createMcpServerEntry(server: OpencodeBuiltinMcpServer): JsonObject | null {
  const seed = seedMcpServerFromCatalog(server);

  if (!seed) return null;

  const entry: JsonObject = {
    type: seed.type,
    registry: seed.registry ?? server.name,
    secretEnv: [...seed.secretEnv],
    secretHeaders: [...seed.secretHeaders],
  };

  if (seed.type === 'local') {
    entry['command'] = [...(seed.command ?? [])];

    if (Object.keys(seed.environment ?? {}).length > 0) entry['environment'] = { ...seed.environment };
  } else {
    entry['url'] = seed.url ?? '';

    if (Object.keys(seed.headers ?? {}).length > 0) entry['headers'] = { ...seed.headers };
  }

  return entry;
}

/** The entry with another type. What only the other type knows is left out. */
export function withMcpServerType(entry: JsonObject, type: string): JsonObject {
  const next: JsonObject = { ...entry, type };

  for (const field of type === 'local' ? ['url', 'headers', 'oauth'] : ['command', 'environment', 'cwd']) {
    delete next[field];
  }

  if (type === 'local') {
    if (!Array.isArray(next['command'])) next['command'] = [];
  } else if (typeof next['url'] !== 'string') {
    next['url'] = '';
  }

  for (const field of ['secretEnv', 'secretHeaders']) {
    if (!Array.isArray(next[field])) next[field] = [];
  }

  return next;
}

/** Whether the registry hints at a sign-in with OAuth. */
export function suggestsOauth(server: OpencodeBuiltinMcpServer | undefined): boolean {
  return (server?.remotes ?? []).some((remote) =>
    [remote.url, ...(remote.headers ?? []).flatMap(({ description, name }) => [description, name])].some(
      (text) => typeof text === 'string' && /oauth/i.test(text),
    ),
  );
}
