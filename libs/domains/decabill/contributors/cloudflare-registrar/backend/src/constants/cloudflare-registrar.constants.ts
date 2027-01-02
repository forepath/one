import type { RegistrarCredential } from '@forepath/decabill/backend/util-contributor-host';

export const CLOUDFLARE_REGISTRAR_PROVIDER_ID = 'cloudflare-registrar';
export const CLOUDFLARE_REGISTRAR_NAME = 'Cloudflare Registrar';
/** Own names: the registrar needs other rights (and may be another account) than the DNS provider. */
export const CLOUDFLARE_REGISTRAR_CREDENTIALS: readonly RegistrarCredential[] = [
  { envKey: 'CLOUDFLARE_REGISTRAR_API_TOKEN', label: 'API token', sensitive: true, type: 'string', required: true },
  {
    envKey: 'CLOUDFLARE_REGISTRAR_ACCOUNT_ID',
    label: 'Account ID',
    sensitive: false,
    type: 'string',
    required: true,
    maxLength: 32,
    pattern: '^[0-9a-fA-F]{32}$',
  },
];
