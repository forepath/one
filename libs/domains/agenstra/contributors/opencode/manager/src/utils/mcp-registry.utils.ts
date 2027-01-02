import { type JsonObject, migrateConfigV1ToV2 } from '@forepath/agenstra/shared/util-opencode-config';
import { mcpServerConfigKey } from '@forepath/agenstra/shared/util-opencode-mcp-servers';

import { isPlainJsonObject } from './plain-object.utils';

/**
 * Manager has no MCP catalog DB: drop `registry` when the map key does not match
 * {@link mcpServerConfigKey}(registry). Controller sync re-verifies transport against the catalog.
 */
export function stripMismatchedMcpRegistryClaims(overlay: JsonObject | null | undefined): JsonObject {
  const config = migrateConfigV1ToV2(overlay ?? {});
  const mcp = isPlainJsonObject(config['mcp']) ? { ...(config['mcp'] as JsonObject) } : null;

  if (!mcp || !isPlainJsonObject(mcp['servers'])) {
    return config;
  }

  const servers = { ...(mcp['servers'] as JsonObject) };
  let changed = false;

  for (const [key, value] of Object.entries(servers)) {
    if (!isPlainJsonObject(value)) {
      continue;
    }

    const entry = { ...value };
    const registry = typeof entry['registry'] === 'string' ? entry['registry'].trim() : '';

    if (!registry || mcpServerConfigKey(registry) === key.trim()) {
      continue;
    }

    delete entry['registry'];
    servers[key] = entry;
    changed = true;
  }

  if (!changed) {
    return config;
  }

  mcp['servers'] = servers;
  config['mcp'] = mcp;

  return config;
}

/**
 * Remove every MCP `registry` claim (nested or flat wire). Used before manager /sync prepare so
 * catalog identity cannot be asserted without controller catalog verification.
 */
export function stripAllMcpRegistryClaims(overlay: JsonObject | null | undefined): JsonObject {
  const config = structuredClone(migrateConfigV1ToV2(overlay ?? {}));
  const mcp = config['mcp'];

  if (!isPlainJsonObject(mcp)) {
    return config;
  }

  if (isPlainJsonObject(mcp['servers'])) {
    const servers = { ...(mcp['servers'] as JsonObject) };

    for (const [key, value] of Object.entries(servers)) {
      if (!isPlainJsonObject(value) || value['registry'] === undefined) {
        continue;
      }

      const entry = { ...value };

      delete entry['registry'];
      servers[key] = entry;
    }

    mcp['servers'] = servers;
    config['mcp'] = mcp;

    return config;
  }

  // Flat OpenCode wire shape under mcp.
  const nextMcp: JsonObject = {};

  for (const [key, value] of Object.entries(mcp)) {
    if (!isPlainJsonObject(value)) {
      nextMcp[key] = value;
      continue;
    }

    const entry = { ...value };

    delete entry['registry'];
    nextMcp[key] = entry;
  }

  config['mcp'] = nextMcp;

  return config;
}
