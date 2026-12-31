import { buildDomainRegistrarMetadata } from '../shared/domain-registrar.metadata';

export const OPENSRS_PROVIDER_ID = 'opensrs';
export const OPENSRS_PROVIDER_METADATA = buildDomainRegistrarMetadata(OPENSRS_PROVIDER_ID, 'OpenSRS');

/** Read when no plan names endings. */
export const OPENSRS_DEFAULT_TLDS = [
  'com',
  'net',
  'org',
  'info',
  'biz',
  'eu',
  'io',
  'co',
  'app',
  'dev',
  'shop',
  'online',
];

/**
 * Endings that need data the add-on does not ask for (`tld_data`), and .de, whose registry works without expiry dates
 * at OpenSRS.
 */
export const OPENSRS_UNSUPPORTED_TLDS: ReadonlySet<string> = new Set(
  (
    'de abogado aero ar asia au com.au net.au br com.br ca cl coop dk es fi fr hk hu it jobs law lv mx com.mx my no nu ' +
    'nyc pm pro pt re ro ru se sg tf us wf yt za co.za xxx scot tel'
  ).split(' '),
);
