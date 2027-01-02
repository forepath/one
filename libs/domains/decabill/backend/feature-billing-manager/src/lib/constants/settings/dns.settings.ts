import { DEFAULT_DNS_PROVIDER } from '@forepath/decabill/backend/util-contributor-host';
import type { SettingDefinition } from '@forepath/shared/backend/util-settings-overrides';

import { tenantSetting } from '../../utils/setting-definitions.utils';

export const DNS_SETTINGS: readonly SettingDefinition[] = [
  // Providers (credentials and provider-specific options; grouped per provider). Plugin providers add their own
  // settings to these categories at startup (ProviderSettingsSourcesService).
  tenantSetting('providers_dns', 'BILLING_DEFAULT_DNS_PROVIDER', 'string', {
    maxLength: 64,
    pattern: '^[a-z0-9][a-z0-9-]{0,62}$',
    defaultValue: DEFAULT_DNS_PROVIDER,
  }),
  // Legacy service hostname zone (adopted as a platform zone at startup; DNS zones replace these).
  tenantSetting('providers_dns', 'CLOUDFLARE_ZONE_ID', 'string', { group: 'Legacy', maxLength: 64 }),
  tenantSetting('providers_dns', 'DNS_BASE_DOMAIN', 'string', { group: 'Legacy', maxLength: 253 }),
];
