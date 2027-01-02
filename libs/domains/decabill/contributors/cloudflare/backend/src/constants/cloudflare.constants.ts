import type { ProviderEnvDefaultField } from '@forepath/decabill/backend/util-contributor-host';

export const CLOUDFLARE_PROVIDER_ID = 'cloudflare';
export const CLOUDFLARE_NAME = 'Cloudflare';
export const CLOUDFLARE_CREDENTIALS: ProviderEnvDefaultField[] = [
  { envKey: 'CLOUDFLARE_API_TOKEN', label: 'API token', sensitive: true, type: 'string', required: true },
  { envKey: 'CLOUDFLARE_ACCOUNT_ID', label: 'Account ID', sensitive: false, type: 'string', required: true },
];

/** Ids of zones, records and accounts are 32 lower-case hex characters. */
export const CLOUDFLARE_ID_PATTERN = /^[0-9a-f]{32}$/;
/** Hard cap per listing (protects memory and the provider rate limit). */
export const CLOUDFLARE_MAX_PAGES = 50;
