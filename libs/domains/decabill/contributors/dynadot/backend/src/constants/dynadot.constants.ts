import type { ProviderEnvDefaultField } from '@forepath/decabill/backend/util-contributor-host';

export const DYNADOT_PROVIDER_ID = 'dynadot';
export const DYNADOT_NAME = 'Dynadot';
export const DYNADOT_CREDENTIALS: readonly ProviderEnvDefaultField[] = [
  { envKey: 'DYNADOT_API_KEY', label: 'API key', sensitive: true, type: 'string', required: true },
  { envKey: 'DYNADOT_API_SECRET', label: 'API secret', sensitive: true, type: 'string', required: true },
];

/** Endings whose registries need data the add-on does not ask for. */
export const DYNADOT_UNSUPPORTED_TLDS: ReadonlySet<string> = new Set(
  (
    'aero asia au com.au net.au org.au br com.br ca cat cn com.cn net.cn org.cn es fr hk it jobs law lt lv nu nyc pm ' +
    'pro pt re ru se sg com.sg tf travel us wf yt'
  ).split(' '),
);

/** DNSSEC algorithm numbers (IANA) and the names Dynadot expects. */
export const DYNADOT_DS_ALGORITHMS: ReadonlyMap<number, string> = new Map([
  [5, 'rsa_sha1'],
  [7, 'rsa_sha1_nsec3_sha1'],
  [8, 'rsa_sha256'],
  [10, 'rsa_sha512'],
  [13, 'ecdsa_p256_sha256'],
  [14, 'ecdsa_p384_sha384'],
  [15, 'ed25519'],
  [16, 'ed448'],
]);
export const DYNADOT_DS_DIGESTS: ReadonlyMap<number, string> = new Map([
  [1, 'sha1'],
  [2, 'sha256'],
  [4, 'sha384'],
]);
/** Nameservers of domains with Dynadot DNS. */
export const DYNADOT_NAMESERVERS = ['ns1.dyna-ns.net', 'ns2.dyna-ns.net'];
