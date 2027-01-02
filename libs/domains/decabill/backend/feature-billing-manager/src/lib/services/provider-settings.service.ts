import {
  addonSettingsCategory,
  type ProviderSettingDefinition,
  type ProviderSettingsKind,
} from '@forepath/decabill/backend/util-contributor-host';
import { SETTINGS, type SettingsApi } from '@forepath/settings-api';
import type { SettingDefinition } from '@forepath/shared/backend/util-settings-overrides';
import { Inject, Injectable, Logger, type OnApplicationBootstrap } from '@nestjs/common';

import { BILLING_SETTINGS } from '../constants/billing-settings.catalog';
import { DnsProviderFactory } from '../dns/providers/dns-provider.factory';
import { CollectionProviderFactory } from '../dunning/collection-providers/collection-provider.factory';
import { PaymentProcessorFactory } from '../payment-processors/payment-processor.factory';
import { PostalProviderFactory } from '../postal-providers/postal-provider.factory';

import { AddonModuleRegistryService } from './addon-module-registry.service';
import { ProviderModuleRegistryService } from './provider-module-registry.service';
import { ProviderRegistryService } from './provider-registry.service';

const SETTING_KEY_PATTERN = /^[A-Z][A-Z0-9_]{2,63}$/;
const SETTING_TYPES = new Set<string>([
  'string',
  'text',
  'secret',
  'boolean',
  'integer',
  'number',
  'enum',
  'url',
  'email',
  'cron',
  'timezone',
  'duration',
  'list',
  'color',
]);
/**
 * Keys a provider may never declare: infrastructure, cryptography, authentication, tenancy, code loading and process
 * variables stay environment-only (see the catalog header).
 */
const DENIED_KEYS = new Set([
  'ENCRYPTION_KEY',
  'BILLING_FILE_SIGNING_SECRET',
  'STATIC_API_KEY',
  'API_KEY',
  'PORT',
  'HOST',
  'HOSTNAME',
  'NODE_ENV',
  'NODE_OPTIONS',
  'PATH',
  'HOME',
  'TZ',
]);
const DENIED_PREFIXES = [
  'DB_',
  'DATABASE_',
  'TYPEORM_',
  'DYNAMIC_',
  'TENANTS',
  'KEYCLOAK_',
  'JWT_',
  'CORS_',
  'AUTH_',
  'AUTHENTICATION_',
  'SESSION_',
  'VALKEY_',
  'REDIS_',
  'OPENSEARCH_',
  'FILE_STORAGE_',
  'S3_',
  'RATE_LIMIT',
  'THROTTLE',
  'NODE_',
  'NPM_',
  'LD_',
  'SETTINGS_OVERRIDES',
];

export interface ProviderSettingsSource {
  kind: ProviderSettingsKind;
  /** Provider display name (group heading in the console). */
  group: string;
  /** Add-on module key (`kind: 'addon'`): the module's settings get their own category `addons_<moduleKey>`. */
  moduleKey?: string;
  settings: readonly ProviderSettingDefinition[] | undefined;
}

/**
 * Registers console settings declared by providers (built-in or `DYNAMIC_*` plugins) under Administration → Settings
 * → Providers, one category per provider kind and one group per provider, and settings declared by add-on modules
 * under Administration → Settings → Add-ons, one category per module (`addons_<moduleKey>`). The static catalog wins on key conflicts;
 * reserved keys are refused. Runs after all provider factories registered their providers.
 */
@Injectable()
export class ProviderSettingsService implements OnApplicationBootstrap {
  private readonly logger = new Logger(ProviderSettingsService.name);

  constructor(
    @Inject(SETTINGS) private readonly settings: SettingsApi,
    private readonly dnsProviders: DnsProviderFactory,
    private readonly paymentProcessors: PaymentProcessorFactory,
    private readonly postalProviders: PostalProviderFactory,
    private readonly collectionProviders: CollectionProviderFactory,
    private readonly providerModules: ProviderModuleRegistryService,
    private readonly providerRegistry: ProviderRegistryService,
    private readonly addonModules: AddonModuleRegistryService,
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    const definitions = buildProviderSettingDefinitions(this.collectSources(), (message) => this.logger.warn(message));

    if (definitions.length === 0) {
      return;
    }

    const added = await this.settings.addDefinitions(definitions);

    if (added.length > 0) {
      this.logger.log(`Registered provider settings: ${added.join(', ')}`);
    }
  }

  collectSources(): ProviderSettingsSource[] {
    const sources: ProviderSettingsSource[] = [];

    for (const provider of this.dnsProviders.list()) {
      sources.push({ kind: 'dns', group: provider.getDisplayName(), settings: provider.settings });
    }

    for (const type of this.paymentProcessors.getRegisteredTypes()) {
      const processor = this.paymentProcessors.getProcessor(type);

      sources.push({ kind: 'payment', group: processor.getDisplayName(), settings: processor.settings });
    }

    for (const type of this.postalProviders.getRegisteredTypes()) {
      const provider = this.postalProviders.findProvider(type);

      if (provider) {
        sources.push({ kind: 'postal', group: provider.getDisplayName(), settings: provider.settings });
      }
    }

    for (const type of this.collectionProviders.getRegisteredTypes()) {
      const provider = this.collectionProviders.findProvider(type);

      if (provider) {
        sources.push({ kind: 'collection', group: provider.getDisplayName(), settings: provider.settings });
      }
    }

    for (const module of this.providerModules.list()) {
      sources.push({
        kind: 'provisioning',
        group: this.providerRegistry.getProvider(module.id)?.displayName ?? module.id,
        settings: module.settings,
      });
    }

    for (const module of this.addonModules.list()) {
      sources.push({ kind: 'addon', group: module.displayName, moduleKey: module.key, settings: module.settings });
    }

    return sources;
  }
}

/** Validates provider-declared settings and maps them onto catalog definitions (pure; exported for tests). */
export function buildProviderSettingDefinitions(
  sources: readonly ProviderSettingsSource[],
  warn: (message: string) => void = () => undefined,
  staticCatalog: readonly SettingDefinition[] = BILLING_SETTINGS,
): SettingDefinition[] {
  const staticKeys = new Set(staticCatalog.map((definition) => definition.key));
  const result = new Map<string, SettingDefinition>();

  for (const source of sources) {
    for (const raw of source.settings ?? []) {
      const key = typeof raw?.key === 'string' ? raw.key.trim() : '';

      if (staticKeys.has(key)) {
        continue;
      }

      if (!SETTING_KEY_PATTERN.test(key) || isDeniedKey(key) || !SETTING_TYPES.has(raw.type)) {
        warn(`Ignoring provider setting '${key}' of ${source.group}: reserved or invalid key`);
        continue;
      }

      if (result.has(key)) {
        warn(`Ignoring duplicate provider setting '${key}' of ${source.group}`);
        continue;
      }

      result.set(key, {
        key,
        category: settingsCategory(source),
        type: raw.type,
        scope: raw.scope === 'global' ? 'global' : 'tenant',
        group: source.group.slice(0, 100),
        ...(raw.restartRequired ? { restartRequired: true } : {}),
        ...(raw.options ? { options: raw.options } : {}),
        ...(raw.min !== undefined ? { min: raw.min } : {}),
        ...(raw.max !== undefined ? { max: raw.max } : {}),
        ...(raw.defaultValue !== undefined ? { defaultValue: raw.defaultValue } : {}),
        ...(raw.maxLength !== undefined ? { maxLength: raw.maxLength } : {}),
        ...(raw.httpsOnly !== undefined ? { httpsOnly: raw.httpsOnly } : {}),
        ...(raw.pattern !== undefined ? { pattern: raw.pattern } : {}),
        ...(raw.title ? { title: raw.title.slice(0, 200) } : {}),
        ...(raw.description ? { description: raw.description.slice(0, 1000) } : {}),
      });
    }
  }

  return [...result.values()];
}

function settingsCategory(source: ProviderSettingsSource): string {
  return source.kind === 'addon' ? addonSettingsCategory(source.moduleKey ?? source.group) : `providers_${source.kind}`;
}

function isDeniedKey(key: string): boolean {
  return DENIED_KEYS.has(key) || DENIED_PREFIXES.some((prefix) => key.startsWith(prefix));
}
