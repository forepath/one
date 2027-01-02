import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { checkDecabillRegistrations } from '@forepath/decabill/backend';
import {
  integratedStack,
  navigationEntry,
  quickSearch,
  serviceConditions,
  serviceTab,
} from '@forepath/decabill/backend/util-contributor-host';
import { findWebhookEventCatalogViolations } from '@forepath/shared/backend';
import { cloudProvider, type CloudProvider } from '@forepath/shared/backend/util-cloud-providers';

import { CONTRIBUTORS } from './contributors';

const CONSOLE_ENTRIES = join(__dirname, '../console-entries.txt');

describe('CONTRIBUTORS', () => {
  const set = checkDecabillRegistrations(CONTRIBUTORS);
  const clouds = CONTRIBUTORS.flatMap(({ key, contributes = [] }) =>
    contributes
      .filter(({ type }) => type === cloudProvider.id)
      .map(({ value }) => [key, value as CloudProvider] as const),
  );

  it('fit together', () => {
    expect(set.leftOut).toEqual([]);
    expect(set.contributors.map(({ key }) => key)).toEqual(CONTRIBUTORS.map(({ key }) => key));
  });

  it('report problems of services within the tenant only', () => {
    const conditions = set.contributions(serviceConditions).flatMap(({ value }) => value);

    expect(conditions.length).toBeGreaterThan(5);

    for (const { name, select } of conditions) {
      expect([name, select]).toEqual([name, expect.stringMatching(/tenant_id = \$1/)]);
    }
  });

  // The console checks that it has something for each of them, see `contributor-uis.spec.ts` there.
  it('announce tabs, pages and quick search records in console-entries.txt', () => {
    const entries = [
      ...set.contributions(serviceTab).map(({ registration, value }) => `tab ${registration.key} ${value.id}`),
      ...set.contributions(navigationEntry).map(({ registration, value: { area, id } }) => {
        return `page ${registration.key} ${area === 'admin' ? '/administration/extensions' : '/addons'}/${id}`;
      }),
      ...new Set(
        set.contributions(quickSearch).map(({ registration, value }) => `record ${registration.key} ${value.type}`),
      ),
    ].sort();

    if (process.env.UPDATE_CONSOLE_ENTRIES === 'true' && !process.env.CI) {
      writeFileSync(CONSOLE_ENTRIES, `${entries.join('\n')}\n`);
    }

    expect(entries).toEqual(
      existsSync(CONSOLE_ENTRIES) ? readFileSync(CONSOLE_ENTRIES, 'utf8').trim().split('\n') : [],
    );
  });

  it('keep the keys of the products, which plans store', () => {
    expect(
      set.contributions(integratedStack).map(({ value: { key, legacyKeys, legacyDefault } }) => ({
        key,
        legacyKeys,
        legacyDefault,
      })),
    ).toEqual([
      { key: 'agenstra-controller', legacyKeys: ['controller'], legacyDefault: true },
      { key: 'agenstra-manager', legacyKeys: ['manager'] },
      { key: 'decabill-billing' },
    ]);
  });

  it('keep the names of their settings, which are stored at customers', () => {
    expect(
      set.settings.map(
        ({ key, type, group, maxLength, defaultValue }) =>
          `${group}: ${key} (${type})${maxLength ? ` up to ${maxLength}` : ''}${defaultValue ? ` default ${defaultValue}` : ''}`,
      ),
    ).toEqual([
      'Hetzner: HETZNER_API_TOKEN (secret)',
      'DigitalOcean: DIGITALOCEAN_API_TOKEN (secret)',
      'Vultr: VULTR_API_KEY (secret)',
      'Akamai (Linode): LINODE_API_TOKEN (secret)',
      'AWS: AWS_PROVISIONING_ACCESS_KEY_ID (secret)',
      'AWS: AWS_PROVISIONING_SECRET_ACCESS_KEY (secret)',
      'Azure: AZURE_PROVISIONING_TENANT_ID (string) up to 64',
      'Azure: AZURE_PROVISIONING_CLIENT_ID (string) up to 64',
      'Azure: AZURE_PROVISIONING_CLIENT_SECRET (secret)',
      'Azure: AZURE_PROVISIONING_SUBSCRIPTION_ID (string) up to 64',
      'dataforest: DATAFOREST_API_TOKEN (secret)',
      'dataforest: DATAFOREST_PROJECT_ID (string) up to 64',
      'Cloudflare: CLOUDFLARE_API_TOKEN (secret)',
      'Cloudflare: CLOUDFLARE_ACCOUNT_ID (string) up to 32',
      'OpenSRS: OPENSRS_USERNAME (string) up to 128',
      'OpenSRS: OPENSRS_API_KEY (secret)',
      'OpenSRS: OPENSRS_SANDBOX (boolean) default false',
      'Dynadot: DYNADOT_API_KEY (secret)',
      'Dynadot: DYNADOT_API_SECRET (secret)',
      'Dynadot: DYNADOT_SANDBOX (boolean) default false',
      'ResellerInterface: RESELLERINTERFACE_USERNAME (string) up to 128',
      'ResellerInterface: RESELLERINTERFACE_PASSWORD (secret)',
      'ResellerInterface: RESELLERINTERFACE_SANDBOX (boolean) default false',
      'Cloudflare Registrar: CLOUDFLARE_REGISTRAR_API_TOKEN (secret)',
      'Cloudflare Registrar: CLOUDFLARE_REGISTRAR_ACCOUNT_ID (string) up to 32',
      'Stripe: STRIPE_SECRET_KEY (secret)',
      'Stripe: STRIPE_WEBHOOK_SECRET (secret)',
      'Stripe: STRIPE_CHECKOUT_FRAUD_PROTECTION_ENABLED (boolean) default true',
      'Pingen: PINGEN_ENVIRONMENT (enum) default production',
      'Pingen: PINGEN_CLIENT_ID (string) up to 255',
      'Pingen: PINGEN_CLIENT_SECRET (secret) up to 255',
      'Pingen: PINGEN_ORGANISATION_ID (string) up to 36',
      'Pingen: PINGEN_WEBHOOK_SIGNING_KEY (secret) up to 32',
      'Pingen: PINGEN_DELIVERY_PRODUCT (enum) default cheap',
      'Pingen: PINGEN_PRINT_MODE (enum) default simplex',
      'Pingen: PINGEN_PRINT_SPECTRUM (enum) default grayscale',
      'Containers: BILLING_CONTAINER_MANAGER_COLLECT_INTERVAL (integer) default 60000',
      'Containers: BILLING_CONTAINER_MANAGER_COLLECT_CONCURRENCY (integer) default 3',
      'Containers: BILLING_CONTAINER_MANAGER_STATS_RETENTION_DAYS (integer) default 30',
      'DNS: BILLING_DNS_MAX_DOMAINS_PER_CUSTOMER (integer) default 10',
      'DNS: BILLING_DNS_PENDING_DOMAIN_DAYS (integer) default 30',
      'Domain: BILLING_DOMAIN_RENEWAL_LEAD_DAYS (integer) default 14',
      'Domain: BILLING_DOMAIN_MIN_BALANCE (integer) default 0',
      'Domain: BILLING_OUTBOUND_ADDRESSES (string) up to 500',
      'Antivirus: BILLING_ANTIVIRUS_COLLECT_INTERVAL (integer) default 300000',
      'Antivirus: BILLING_ANTIVIRUS_COLLECT_CONCURRENCY (integer) default 3',
      'Antivirus: BILLING_ANTIVIRUS_SCAN_RETENTION_DAYS (integer) default 90',
      'Antivirus: BILLING_ANTIVIRUS_DATABASE_MIRROR (url) up to 512',
      'Updates: BILLING_UPDATE_MANAGER_CHECK_INTERVAL (integer) default 21600000',
      'Updates: BILLING_UPDATE_MANAGER_CHECK_CONCURRENCY (integer) default 3',
      'Updates: BILLING_UPDATE_MANAGER_RUN_RETENTION_DAYS (integer) default 90',
      'Network: BILLING_NETWORK_MANAGER_COLLECT_INTERVAL (integer) default 900000',
      'Network: BILLING_NETWORK_MANAGER_COLLECT_CONCURRENCY (integer) default 3',
      'Network: BILLING_NETWORK_MANAGER_CHANGE_RETENTION_DAYS (integer) default 90',
      'Interconnect: BILLING_INTERCONNECT_MAX_NETWORKS_PER_CUSTOMER (integer) default 10',
      'Interconnect: BILLING_INTERCONNECT_MAX_MEMBERS_PER_NETWORK (integer) default 50',
      'Interconnect: BILLING_INTERCONNECT_MAX_EXTERNAL_MEMBERS_PER_NETWORK (integer) default 20',
      'Interconnect: BILLING_INTERCONNECT_MAX_LINKS_PER_MEMBER (integer) default 64',
      'Interconnect: BILLING_INTERCONNECT_MAX_SUBNETS_PER_MEMBER (integer) default 16',
      'Interconnect: BILLING_INTERCONNECT_MAX_PEERINGS_PER_NETWORK (integer) default 8',
      'Interconnect: BILLING_INTERCONNECT_OVERLAY_POOL_V4 (string) up to 18 default 10.200.0.0/16',
      'Interconnect: BILLING_INTERCONNECT_NETWORK_PREFIX_LENGTH (integer) default 24',
      'Interconnect: BILLING_INTERCONNECT_IPV6_ULA (boolean) default true',
      'Interconnect: BILLING_INTERCONNECT_PORT_RANGE_START (integer) default 51820',
      'Interconnect: BILLING_INTERCONNECT_PORT_RANGE_END (integer) default 52819',
      'Interconnect: BILLING_INTERCONNECT_ASN_RANGE_START (integer) default 4200000000',
      'Interconnect: BILLING_INTERCONNECT_ASN_RANGE_END (integer) default 4200099999',
      'Interconnect: BILLING_INTERCONNECT_DYNAMIC_ROUTING_ENABLED (boolean) default true',
      'Interconnect: BILLING_INTERCONNECT_PEERING_ENABLED (boolean) default true',
      'Interconnect: BILLING_INTERCONNECT_PEERING_INVITATION_TTL_HOURS (integer) default 72',
      'Interconnect: BILLING_INTERCONNECT_COLLECT_INTERVAL (integer) default 300000',
      'Interconnect: BILLING_INTERCONNECT_COLLECT_CONCURRENCY (integer) default 3',
      'Interconnect: BILLING_INTERCONNECT_RECONCILE_INTERVAL (integer) default 300000',
      'Interconnect: BILLING_INTERCONNECT_HANDSHAKE_STALE_SECONDS (integer) default 180',
      'Interconnect: BILLING_INTERCONNECT_CHANGE_RETENTION_DAYS (integer) default 90',
      'Application Store: BILLING_APP_STORE_REPOSITORY_URL (string) up to 512 default https://github.com/forepath/application-templates.git',
      'Application Store: BILLING_APP_STORE_REPOSITORY_REF (string) up to 128 default main',
      'Application Store: BILLING_APP_STORE_PUBLIC_KEYS (text) up to 8192 default -----BEGIN PUBLIC KEY-----\nMCowBQYDK2VwAyEAeKZjtieqkLJsU8D6CmcEQHCrRXq27pMrT4S+2Y4kiM4=\n-----END PUBLIC KEY-----',
      'Application Store: BILLING_APP_STORE_REFRESH_MINUTES (integer) default 360',
      'Application Store: BILLING_APP_STORE_RECONCILE_INTERVAL (integer) default 30000',
      'Application Store: BILLING_APP_STORE_COLLECT_INTERVAL (integer) default 300000',
      'Application Store: BILLING_APP_STORE_MAX_INSTALLATIONS_PER_SERVICE (integer) default 25',
      'Application Store: BILLING_APP_STORE_ALLOW_INSECURE_SOURCES (boolean) default false',
      'Backups: BILLING_BACKUPS_INTERVAL (integer) default 30000',
      'Backups: BILLING_BACKUPS_CONCURRENCY (integer) default 5',
      'Backups: BILLING_BACKUPS_TIMEZONE (string) up to 64 default Europe/Berlin',
      'Backups: BILLING_BACKUPS_MAX_HOURS (integer) default 24',
      'Backups: BILLING_BACKUPS_HISTORY_DAYS (integer) default 90',
      'Backups: BILLING_BACKUPS_SAFETY_DAYS (integer) default 14',
      'Alerts: BILLING_ALERTS_MAX_CHANNELS (integer) default 20',
      'Alerts: BILLING_ALERTS_MAX_PRESETS (integer) default 20',
      'Alerts: BILLING_ALERTS_MAX_RULES (integer) default 50',
      'Alerts: BILLING_ALERTS_MESSAGES_PER_HOUR (integer) default 60',
      'Alerts: BILLING_ALERTS_CUSTOMER_MESSAGES_PER_HOUR (integer) default 200',
      'Alerts: BILLING_ALERTS_HISTORY_DAYS (integer) default 90',
      'Alerts: BILLING_ALERTS_CONCURRENCY (integer) default 4',
      'Alerts: BILLING_ALERTS_PROVIDER_CALLS (integer) default 30',
    ]);
    expect([...new Set(set.settings.map(({ category, scope }) => `${category} (${scope})`))]).toEqual([
      'providers_provisioning (global)',
      'providers_dns (tenant)',
      'providers_payment (global)',
      'providers_postal (tenant)',
      'addons_container-manager (tenant)',
      'addons_dns-manager (tenant)',
      'addons_domain-manager (tenant)',
      'addons_antivirus (tenant)',
      'addons_update-manager (tenant)',
      'addons_network-manager (tenant)',
      'addons_interconnect (tenant)',
      'addons_application-store (tenant)',
      'addons_backup-manager (tenant)',
      'addons_alert-manager (tenant)',
    ]);
  });

  it('name the settings that need a restart', () => {
    expect(set.settings.filter(({ restartRequired }) => restartRequired).map(({ key }) => key)).toEqual([
      'STRIPE_SECRET_KEY',
      'STRIPE_WEBHOOK_SECRET',
      'BILLING_CONTAINER_MANAGER_COLLECT_INTERVAL',
      'BILLING_ANTIVIRUS_COLLECT_INTERVAL',
      'BILLING_UPDATE_MANAGER_CHECK_INTERVAL',
      'BILLING_NETWORK_MANAGER_COLLECT_INTERVAL',
      'BILLING_INTERCONNECT_COLLECT_INTERVAL',
      'BILLING_INTERCONNECT_RECONCILE_INTERVAL',
      'BILLING_APP_STORE_RECONCILE_INTERVAL',
      'BILLING_APP_STORE_COLLECT_INTERVAL',
      'BILLING_BACKUPS_INTERVAL',
    ]);
  });

  it('keep the location and server type that orders without a choice get', () => {
    expect(
      clouds.map(([key, { defaults, currency }]) => `${key}: ${defaults.location} ${defaults.serverType} ${currency}`),
    ).toEqual([
      'hetzner: fsn1 cx11 EUR',
      'digital-ocean: fra1 s-1vcpu-1gb USD',
      'vultr: fra vc2-1c-1gb USD',
      'linode: eu-central g6-nanode-1 USD',
      'aws: eu-central-1 t3.micro USD',
      'azure: germanywestcentral Standard_B2ats_v2 EUR',
      'dataforest: fra01 entry-c1-m2-s20 EUR',
    ]);
  });

  it('name their webhook events in the API description', () => {
    const spec = readFileSync(
      join(__dirname, '../../../../libs/domains/decabill/backend/feature-billing-manager/spec/openapi.yaml'),
      'utf8',
    );
    const [, documented] = /\n {4}DecabillWebhookEventType:\n([\s\S]*?)\n {4}\w+:/.exec(spec) ?? [];
    const events = set.events.filter(({ webhook }) => webhook).map(({ type }) => type);

    expect(events.length).toBeGreaterThan(0);
    expect(events.filter((type) => !documented?.includes(`- ${type}\n`))).toEqual([]);
    expect(findWebhookEventCatalogViolations(events)).toEqual({ invalid: [], duplicates: [] });
  });

  it('keep the names of their tasks, which hidden tasks refer to', () => {
    expect(
      set
        .contributions(serviceConditions)
        .flatMap(({ value }) => value.map(({ name, severity }) => `${name} ${severity}`)),
    ).toEqual([
      'antivirus_threats danger',
      'antivirus_scanner_down danger',
      'antivirus_signatures_outdated warning',
      'reboot_required warning',
      'security_updates_pending warning',
      'interconnect_link_down warning',
      'app_installations_failing warning',
      'backups_failed danger',
      'backups_overdue warning',
      'backups_no_target warning',
      'alerts_active danger',
    ]);
  });
});
