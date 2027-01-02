import { areaApi, areaToken, extensionPoint } from '@forepath/shared/shared/util-contributor-contract';

import type {
  AuditLogsApi,
  DocumentBrandingApi,
  IssuerProfilesApi,
  OutputLanguageApi,
  ProviderSettingsApi,
  TenantsApi,
} from '../platform.api';
import type { CapabilitiesSource } from '../types/capabilities.types';
import type { ProfileLanguagesApi } from '../types/output-language.types';

export const AUDIT_LOGS = areaApi<AuditLogsApi>('platform', 1, 'audit-logs');
export const TENANTS = areaApi<TenantsApi>('platform', 1, 'tenants');
export const ISSUER_PROFILES = areaApi<IssuerProfilesApi>('platform', 1, 'issuer-profiles');
export const OUTPUT_LANGUAGE = areaApi<OutputLanguageApi>('platform', 1, 'output-language');
export const DOCUMENT_BRANDING = areaApi<DocumentBrandingApi>('platform', 1, 'document-branding');
export const PROVIDER_SETTINGS = areaApi<ProviderSettingsApi>('platform', 1, 'provider-settings');

/** What the application answers for the area. */
export const PROFILE_LANGUAGES = areaToken<ProfileLanguagesApi>('platform', 'profile-languages');

/** What each business area tells the console about itself. */
export const CAPABILITIES = extensionPoint<CapabilitiesSource>('platform', 'capabilities');
