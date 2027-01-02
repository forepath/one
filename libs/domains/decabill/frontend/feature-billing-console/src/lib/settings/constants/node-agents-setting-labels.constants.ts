import type { SettingLabel } from '@forepath/shared/frontend/util-contributor-ui';

export const NODE_AGENTS_SETTING_LABELS: Readonly<Record<string, SettingLabel>> = {
  BILLING_NODE_AGENT_DELIVERY: {
    title: $localize`:@@featureBillingSettings-title-BILLING_NODE_AGENT_DELIVERY:Node agent delivery`,
    description: $localize`:@@featureBillingSettings-description-BILLING_NODE_AGENT_DELIVERY:New servers of supporting providers get the Decabill node agent; it receives the scripts and later operations over an encrypted connection instead of cloud-init and SSH.`,
  },
  BILLING_NODE_AGENT_ENROLLMENT_TTL_MINUTES: {
    title: $localize`:@@featureBillingSettings-title-BILLING_NODE_AGENT_ENROLLMENT_TTL_MINUTES:Node agent enrollment (minutes)`,
    description: $localize`:@@featureBillingSettings-description-BILLING_NODE_AGENT_ENROLLMENT_TTL_MINUTES:How long a new server can register its agent with the one-time token.`,
  },
  BILLING_NODE_AGENT_KEY_ROTATION_DAYS: {
    title: $localize`:@@featureBillingSettings-title-BILLING_NODE_AGENT_KEY_ROTATION_DAYS:Node agent key rotation (days)`,
    description: $localize`:@@featureBillingSettings-description-BILLING_NODE_AGENT_KEY_ROTATION_DAYS:Agents replace their identity key after this many days.`,
  },
  BILLING_NODE_AGENT_OFFLINE_AFTER_SECONDS: {
    title: $localize`:@@featureBillingSettings-title-BILLING_NODE_AGENT_OFFLINE_AFTER_SECONDS:Node agent offline after (seconds)`,
    description: $localize`:@@featureBillingSettings-description-BILLING_NODE_AGENT_OFFLINE_AFTER_SECONDS:An agent that was not heard from for this long counts as offline; operations then use SSH.`,
  },
  BILLING_NODE_AGENT_HEARTBEAT_SECONDS: {
    title: $localize`:@@featureBillingSettings-title-BILLING_NODE_AGENT_HEARTBEAT_SECONDS:Node agent heartbeat (seconds)`,
    description: $localize`:@@featureBillingSettings-description-BILLING_NODE_AGENT_HEARTBEAT_SECONDS:How often connected agents report that they are alive.`,
  },
  BILLING_NODE_AGENT_METRICS_SECONDS: {
    title: $localize`:@@featureBillingSettings-title-BILLING_NODE_AGENT_METRICS_SECONDS:Node agent metrics (seconds)`,
    description: $localize`:@@featureBillingSettings-description-BILLING_NODE_AGENT_METRICS_SECONDS:How often agents report host metrics (CPU, memory, disk, load, network).`,
  },
  BILLING_NODE_AGENT_METRICS_RETENTION_DAYS: {
    title: $localize`:@@featureBillingSettings-title-BILLING_NODE_AGENT_METRICS_RETENTION_DAYS:Node agent metrics retention (days)`,
    description: $localize`:@@featureBillingSettings-description-BILLING_NODE_AGENT_METRICS_RETENTION_DAYS:Host metrics reported by agents are deleted after this many days.`,
  },
  BILLING_NODE_AGENT_ACTION_TTL_HOURS: {
    title: $localize`:@@featureBillingSettings-title-BILLING_NODE_AGENT_ACTION_TTL_HOURS:Node agent operation expiry (hours)`,
    description: $localize`:@@featureBillingSettings-description-BILLING_NODE_AGENT_ACTION_TTL_HOURS:Queued operations that no agent picked up within this time expire.`,
  },
  BILLING_NODE_AGENT_LISTEN_PORT: {
    title: $localize`:@@featureBillingSettings-title-BILLING_NODE_AGENT_LISTEN_PORT:Node agent listener port`,
    description: $localize`:@@featureBillingSettings-description-BILLING_NODE_AGENT_LISTEN_PORT:TCP port of the agent's own TLS listener on the server (default 17443).`,
  },
  BILLING_NODE_AGENT_SOCKET_URL: {
    title: $localize`:@@featureBillingSettings-title-BILLING_NODE_AGENT_SOCKET_URL:Node agent connection URL`,
    description: $localize`:@@featureBillingSettings-description-BILLING_NODE_AGENT_SOCKET_URL:https URL agents connect to; empty: the origin of the public API URL.`,
  },
  NODE_AGENT_MAINTENANCE_SCHEDULER_INTERVAL: {
    title: $localize`:@@featureBillingSettings-title-NODE_AGENT_MAINTENANCE_SCHEDULER_INTERVAL:Node agents: maintenance interval`,
    description: $localize`:@@featureBillingSettings-description-NODE_AGENT_MAINTENANCE_SCHEDULER_INTERVAL:How often expired enrollments and operations are cleaned up and offline agents are reported (e.g. 60000 or 1m).`,
  },
};
