import type { SettingLabel } from '@forepath/shared/frontend/util-contributor-ui';

export const PROVISIONING_SETTING_LABELS: Readonly<Record<string, SettingLabel>> = {
  HETZNER_API_TOKEN: {
    title: $localize`:@@featureBillingSettings-title-HETZNER_API_TOKEN:Hetzner API token`,
    description: $localize`:@@featureBillingSettings-description-HETZNER_API_TOKEN:Default Hetzner token for server provisioning.`,
  },
  DIGITALOCEAN_API_TOKEN: {
    title: $localize`:@@featureBillingSettings-title-DIGITALOCEAN_API_TOKEN:DigitalOcean API token`,
    description: $localize`:@@featureBillingSettings-description-DIGITALOCEAN_API_TOKEN:Default DigitalOcean token for server provisioning.`,
  },
  VULTR_API_KEY: {
    title: $localize`:@@featureBillingSettings-title-VULTR_API_KEY:Vultr API key`,
    description: $localize`:@@featureBillingSettings-description-VULTR_API_KEY:Default Vultr key for server provisioning.`,
  },
  LINODE_API_TOKEN: {
    title: $localize`:@@featureBillingSettings-title-LINODE_API_TOKEN:Akamai (Linode) API token`,
    description: $localize`:@@featureBillingSettings-description-LINODE_API_TOKEN:Default Linode token for server provisioning.`,
  },
  AWS_PROVISIONING_ACCESS_KEY_ID: {
    title: $localize`:@@featureBillingSettings-title-AWS_PROVISIONING_ACCESS_KEY_ID:AWS access key ID`,
    description: $localize`:@@featureBillingSettings-description-AWS_PROVISIONING_ACCESS_KEY_ID:Access key of the default AWS account for server provisioning.`,
  },
  AWS_PROVISIONING_SECRET_ACCESS_KEY: {
    title: $localize`:@@featureBillingSettings-title-AWS_PROVISIONING_SECRET_ACCESS_KEY:AWS secret access key`,
    description: $localize`:@@featureBillingSettings-description-AWS_PROVISIONING_SECRET_ACCESS_KEY:Secret of the access key.`,
  },
  AZURE_PROVISIONING_TENANT_ID: {
    title: $localize`:@@featureBillingSettings-title-AZURE_PROVISIONING_TENANT_ID:Azure tenant ID`,
    description: $localize`:@@featureBillingSettings-description-AZURE_PROVISIONING_TENANT_ID:Directory of the default Azure app registration for server provisioning.`,
  },
  AZURE_PROVISIONING_CLIENT_ID: {
    title: $localize`:@@featureBillingSettings-title-AZURE_PROVISIONING_CLIENT_ID:Azure client ID`,
    description: $localize`:@@featureBillingSettings-description-AZURE_PROVISIONING_CLIENT_ID:Application ID of the app registration.`,
  },
  AZURE_PROVISIONING_CLIENT_SECRET: {
    title: $localize`:@@featureBillingSettings-title-AZURE_PROVISIONING_CLIENT_SECRET:Azure client secret`,
    description: $localize`:@@featureBillingSettings-description-AZURE_PROVISIONING_CLIENT_SECRET:Client secret of the app registration.`,
  },
  AZURE_PROVISIONING_SUBSCRIPTION_ID: {
    title: $localize`:@@featureBillingSettings-title-AZURE_PROVISIONING_SUBSCRIPTION_ID:Azure subscription ID`,
    description: $localize`:@@featureBillingSettings-description-AZURE_PROVISIONING_SUBSCRIPTION_ID:Subscription the servers are created in.`,
  },
  DATAFOREST_API_TOKEN: {
    title: $localize`:@@featureBillingSettings-title-DATAFOREST_API_TOKEN:dataforest API token`,
    description: $localize`:@@featureBillingSettings-description-DATAFOREST_API_TOKEN:Default dataforest token for server provisioning.`,
  },
  DATAFOREST_PROJECT_ID: {
    title: $localize`:@@featureBillingSettings-title-DATAFOREST_PROJECT_ID:dataforest project ID`,
    description: $localize`:@@featureBillingSettings-description-DATAFOREST_PROJECT_ID:Project of the dataforest team the servers are created in.`,
  },
  LETS_ENCRYPT_EMAIL: {
    title: $localize`:@@featureBillingSettings-title-LETS_ENCRYPT_EMAIL:Let’s Encrypt email`,
    description: $localize`:@@featureBillingSettings-description-LETS_ENCRYPT_EMAIL:Contact address for certificates of provisioned servers.`,
  },
  BILLING_ADDON_SSH_COMMAND_TIMEOUT_MS: {
    title: $localize`:@@featureBillingSettings-title-BILLING_ADDON_SSH_COMMAND_TIMEOUT_MS:Add-on script timeout (ms)`,
    description: $localize`:@@featureBillingSettings-description-BILLING_ADDON_SSH_COMMAND_TIMEOUT_MS:Timeout of add-on SSH scripts on servers.`,
  },
  BILLING_PUBLIC_API_URL: {
    title: $localize`:@@featureBillingSettings-title-BILLING_PUBLIC_API_URL:Public API URL`,
    description: $localize`:@@featureBillingSettings-description-BILLING_PUBLIC_API_URL:Public https base URL of this API including the prefix (e.g. https://billing.example.com/api). New servers fetch their scripts from it; empty keeps the scripts in the provider's user data.`,
  },
  BILLING_SCRIPT_REMOTE_DELIVERY: {
    title: $localize`:@@featureBillingSettings-title-BILLING_SCRIPT_REMOTE_DELIVERY:Remote script delivery`,
    description: $localize`:@@featureBillingSettings-description-BILLING_SCRIPT_REMOTE_DELIVERY:Providers that support it receive a small bootstrap script that fetches the full script from the public API URL.`,
  },
  BILLING_SCRIPT_PAYLOAD_TTL_MINUTES: {
    title: $localize`:@@featureBillingSettings-title-BILLING_SCRIPT_PAYLOAD_TTL_MINUTES:Script availability (minutes)`,
    description: $localize`:@@featureBillingSettings-description-BILLING_SCRIPT_PAYLOAD_TTL_MINUTES:How long a new server can fetch its script; it is removed earlier once the server confirmed it.`,
  },
  BILLING_CONTRIBUTOR_COLLECT_ENABLED: {
    title: $localize`:@@featureBillingSettings-title-BILLING_CONTRIBUTOR_COLLECT_ENABLED:Contributor collection`,
    description: $localize`:@@featureBillingSettings-description-BILLING_CONTRIBUTOR_COLLECT_ENABLED:Collects usage from integrated products.`,
  },
  STATUS_POLL_INTERVAL: {
    title: $localize`:@@featureBillingSettings-title-STATUS_POLL_INTERVAL:Dashboard status interval (ms)`,
    description: $localize`:@@featureBillingSettings-description-STATUS_POLL_INTERVAL:How often the dashboard status is pushed.`,
  },
  PROVISIONING_SCHEDULER_INTERVAL: {
    title: $localize`:@@featureBillingSettings-title-PROVISIONING_SCHEDULER_INTERVAL:Server provisioning: interval`,
    description: $localize`:@@featureBillingSettings-description-PROVISIONING_SCHEDULER_INTERVAL:How often the coordinator runs (e.g. 60000 or 1m).`,
  },
  PROVISIONING_SCHEDULER_BATCH_SIZE: {
    title: $localize`:@@featureBillingSettings-title-PROVISIONING_SCHEDULER_BATCH_SIZE:Server provisioning: batch size`,
    description: $localize`:@@featureBillingSettings-description-PROVISIONING_SCHEDULER_BATCH_SIZE:Items processed per run.`,
  },
  SCRIPT_PAYLOAD_CLEANUP_SCHEDULER_INTERVAL: {
    title: $localize`:@@featureBillingSettings-title-SCRIPT_PAYLOAD_CLEANUP_SCHEDULER_INTERVAL:Script cleanup: interval`,
    description: $localize`:@@featureBillingSettings-description-SCRIPT_PAYLOAD_CLEANUP_SCHEDULER_INTERVAL:How often expired scripts are removed (e.g. 300000 or 5m).`,
  },
  SERVER_TEARDOWN_RETRY_SCHEDULER_INTERVAL: {
    title: $localize`:@@featureBillingSettings-title-SERVER_TEARDOWN_RETRY_SCHEDULER_INTERVAL:Server deletion retries: interval`,
    description: $localize`:@@featureBillingSettings-description-SERVER_TEARDOWN_RETRY_SCHEDULER_INTERVAL:How often due retries of failed server deletions run (e.g. 60000 or 1m).`,
  },
  BILLING_ADDON_METRICS_COLLECT_INTERVAL: {
    title: $localize`:@@featureBillingSettings-title-BILLING_ADDON_METRICS_COLLECT_INTERVAL:Add-on metrics: interval`,
    description: $localize`:@@featureBillingSettings-description-BILLING_ADDON_METRICS_COLLECT_INTERVAL:How often add-on metrics scripts run over SSH (e.g. 300000 or 5m).`,
  },
  BILLING_ADDON_METRICS_RETENTION_DAYS: {
    title: $localize`:@@featureBillingSettings-title-BILLING_ADDON_METRICS_RETENTION_DAYS:Add-on metrics: retention (days)`,
    description: $localize`:@@featureBillingSettings-description-BILLING_ADDON_METRICS_RETENTION_DAYS:Add-on metric samples older than this are deleted.`,
  },
  BILLING_CONTRIBUTOR_COLLECT_INTERVAL: {
    title: $localize`:@@featureBillingSettings-title-BILLING_CONTRIBUTOR_COLLECT_INTERVAL:Contributor collection: interval`,
    description: $localize`:@@featureBillingSettings-description-BILLING_CONTRIBUTOR_COLLECT_INTERVAL:How often the coordinator runs (e.g. 60000 or 1m).`,
  },
};
