import {
  NODE_AGENT_DEFAULT_LISTEN_PORT,
  NODE_AGENT_SOCKET_NAMESPACE,
} from '@forepath/decabill/shared/util-node-agent-protocol';

/**
 * Node agent settings (console catalog, group "provisioning"; read per call so console changes apply at once).
 * Every value is clamped; invalid values fall back to the default.
 */

function readInt(env: NodeJS.ProcessEnv, key: string, fallback: number, min: number, max: number): number {
  const parsed = Number.parseInt(env[key]?.trim() ?? '', 10);

  return Number.isFinite(parsed) ? Math.min(max, Math.max(min, parsed)) : fallback;
}

/**
 * Agent delivery for new servers of providers flagged `supportsNodeAgent`. On by default; without an https public API
 * URL or an agent bundle, servers still get cloud-init delivery.
 */
export function isNodeAgentDeliveryEnabled(env: NodeJS.ProcessEnv = process.env): boolean {
  const value = (env['BILLING_NODE_AGENT_DELIVERY'] ?? '').trim().toLowerCase();

  return value === '' ? true : ['true', '1', 'yes', 'on'].includes(value);
}

export function nodeAgentEnrollmentTtlMinutes(env: NodeJS.ProcessEnv = process.env): number {
  return readInt(env, 'BILLING_NODE_AGENT_ENROLLMENT_TTL_MINUTES', 120, 10, 2880);
}

export function nodeAgentKeyRotationDays(env: NodeJS.ProcessEnv = process.env): number {
  return readInt(env, 'BILLING_NODE_AGENT_KEY_ROTATION_DAYS', 7, 1, 90);
}

export function nodeAgentOfflineAfterSeconds(env: NodeJS.ProcessEnv = process.env): number {
  return readInt(env, 'BILLING_NODE_AGENT_OFFLINE_AFTER_SECONDS', 90, 30, 3600);
}

export function nodeAgentHeartbeatSeconds(env: NodeJS.ProcessEnv = process.env): number {
  return readInt(env, 'BILLING_NODE_AGENT_HEARTBEAT_SECONDS', 30, 10, 300);
}

export function nodeAgentMetricsSeconds(env: NodeJS.ProcessEnv = process.env): number {
  return readInt(env, 'BILLING_NODE_AGENT_METRICS_SECONDS', 300, 60, 3600);
}

export function nodeAgentMetricsRetentionDays(env: NodeJS.ProcessEnv = process.env): number {
  return readInt(env, 'BILLING_NODE_AGENT_METRICS_RETENTION_DAYS', 30, 1, 365);
}

export function nodeAgentListenPort(env: NodeJS.ProcessEnv = process.env): number {
  return readInt(env, 'BILLING_NODE_AGENT_LISTEN_PORT', NODE_AGENT_DEFAULT_LISTEN_PORT, 1024, 65535);
}

/** Durable actions not picked up by the agent within this time expire (e.g. the server never came up). */
export function nodeActionQueueTtlHours(env: NodeJS.ProcessEnv = process.env): number {
  return readInt(env, 'BILLING_NODE_AGENT_ACTION_TTL_HOURS', 24, 1, 720);
}

/**
 * Socket URL agents connect to: explicit `BILLING_NODE_AGENT_SOCKET_URL` (https) or the origin of the public API URL
 * plus the agent namespace.
 */
export function resolveNodeAgentSocketUrl(publicApiBaseUrl: string, env: NodeJS.ProcessEnv = process.env): string {
  const explicit = env['BILLING_NODE_AGENT_SOCKET_URL']?.trim();

  if (explicit) {
    try {
      const url = new URL(explicit);

      if (url.protocol === 'https:' && !url.username && !url.password && !url.search && !url.hash) {
        return `${url.origin}${url.pathname.replace(/\/+$/, '')}`;
      }
    } catch {
      // fall through to the default
    }
  }

  return `${new URL(publicApiBaseUrl).origin}/${NODE_AGENT_SOCKET_NAMESPACE}`;
}
