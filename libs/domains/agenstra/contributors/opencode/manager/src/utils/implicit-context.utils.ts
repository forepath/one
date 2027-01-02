import type { AgentImplicitContextNames } from '@forepath/agenstra/backend/util-contributor-host';

const MAX_IMPLICIT_ENTRIES = 100;

function names(value: unknown): string[] {
  if (Array.isArray(value)) {
    return value
      .map((entry) => {
        if (typeof entry === 'string') {
          return entry;
        }

        if (entry && typeof entry === 'object') {
          const record = entry as Record<string, unknown>;
          const name = record['name'] ?? record['path'] ?? record['id'];

          return typeof name === 'string' ? name : undefined;
        }

        return undefined;
      })
      .filter((entry): entry is string => !!entry && entry.length <= 300)
      .slice(0, MAX_IMPLICIT_ENTRIES);
  }

  if (value && typeof value === 'object') {
    return Object.entries(value as Record<string, unknown>)
      .filter(
        ([, entry]) => !(entry && typeof entry === 'object' && (entry as Record<string, unknown>)['disabled'] === true),
      )
      .map(([key]) => key)
      .slice(0, MAX_IMPLICIT_ENTRIES);
  }

  return [];
}

/** Summarize an effective OpenCode configuration (v2 layered keys and OpenCode wire keys) by names only. */
export function implicitContextNamesOf(effective: Record<string, unknown>): AgentImplicitContextNames {
  return {
    instructions: names(effective['instructions']),
    skills: names(effective['skills']),
    mcpServers: names(effective['mcp'] ?? effective['mcp_servers']),
    commands: names(effective['commands'] ?? effective['command']),
    agents: names(effective['agents'] ?? effective['agent']),
    plugins: names(effective['plugins'] ?? effective['plugin']),
  };
}
