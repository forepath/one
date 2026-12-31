import { buildDomainRegistrarMetadata } from '../shared/domain-registrar.metadata';

export const CLOUDFLARE_REGISTRAR_PROVIDER_ID = 'cloudflare-registrar';
export const CLOUDFLARE_REGISTRAR_PROVIDER_METADATA = buildDomainRegistrarMetadata(
  CLOUDFLARE_REGISTRAR_PROVIDER_ID,
  'Cloudflare Registrar',
);
