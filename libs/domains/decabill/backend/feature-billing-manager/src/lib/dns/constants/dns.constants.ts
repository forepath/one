/** Built-in DNS provider (`BILLING_DEFAULT_DNS_PROVIDER` falls back to it). */
export const DEFAULT_DNS_PROVIDER = 'cloudflare';

/**
 * `platform`: a zone of the operator (shared zones; one may host the generated service hostnames).
 * `customer`: a zone of a customer's own domain, hosted at the operator's DNS provider account.
 */
export const DNS_ZONE_KINDS = ['platform', 'customer'] as const;
export type DnsZoneKind = (typeof DNS_ZONE_KINDS)[number];

/** `pending`: nameservers not delegated yet (customer zones); `error`: the provider rejected / lost the zone. */
export const DNS_ZONE_STATUSES = ['pending', 'active', 'error'] as const;
export type DnsZoneStatus = (typeof DNS_ZONE_STATUSES)[number];

/** `zone`: a whole (customer) zone; `subdomain`: everything under one label of a platform zone. */
export const DNS_GRANT_SCOPES = ['zone', 'subdomain'] as const;
export type DnsGrantScope = (typeof DNS_GRANT_SCOPES)[number];

export const DNS_GRANT_ACCESS_MODES = ['read', 'write'] as const;
export type DnsGrantAccess = (typeof DNS_GRANT_ACCESS_MODES)[number];

/**
 * How a plan offers a platform zone for subdomains:
 * - `generated`: a label is generated when the DNS Manager add-on is activated;
 * - `custom`: the customer claims a label of their choice;
 * - `custom_or_generated`: either (the customer decides).
 */
export const DNS_LABEL_MODES = ['generated', 'custom', 'custom_or_generated'] as const;
export type DnsLabelMode = (typeof DNS_LABEL_MODES)[number];

export const DNS_RECORD_TYPES = ['A', 'AAAA', 'CNAME', 'TXT', 'MX', 'SRV', 'CAA', 'NS'] as const;
export type DnsRecordType = (typeof DNS_RECORD_TYPES)[number];

/** Never manageable through a subdomain grant (no sub-delegation of a shared zone). */
export const DNS_SUBDOMAIN_FORBIDDEN_RECORD_TYPES: readonly DnsRecordType[] = ['NS'];

/** TTL `1` means "automatic" (provider default); otherwise seconds in this range. */
export const DNS_RECORD_TTL_AUTO = 1;
export const DNS_RECORD_TTL_MIN = 60;
export const DNS_RECORD_TTL_MAX = 86_400;

export const DNS_RECORD_CONTENT_MAX_LENGTH = 2048;
/** Single TXT character-string limit is 255; providers split longer values, we cap the whole value. */
export const DNS_TXT_CONTENT_MAX_LENGTH = 2048;

export const DNS_MANAGER_MODULE_KEY = 'dns-manager';
export const DNS_MANAGER_ADDON_KEY = 'dns-manager';
export const DNS_MANAGER_TAB_ID = 'dns-manager';

/** Addon config fields of the DNS Manager module (admin defaults on the catalog add-on). */
export const DNS_MANAGER_CONFIG_DEFAULT_ACCESS = 'DNS_DEFAULT_ACCESS';
export const DNS_MANAGER_CONFIG_RECORD_QUOTA = 'DNS_RECORD_QUOTA';
export const DNS_MANAGER_CONFIG_SUBDOMAIN_LIMIT = 'DNS_SUBDOMAIN_LIMIT';
export const DNS_MANAGER_CONFIG_ALLOW_CUSTOMER_ZONES = 'DNS_ALLOW_CUSTOMER_ZONES';

export const DEFAULT_DNS_GRANT_ACCESS: DnsGrantAccess = 'write';
export const DEFAULT_DNS_RECORD_QUOTA = 50;
export const MAX_DNS_RECORD_QUOTA = 1000;
export const DEFAULT_DNS_SUBDOMAIN_LIMIT = 3;
export const MAX_DNS_SUBDOMAIN_LIMIT = 50;
/** Customer zones per service (self-service). */
export const MAX_DNS_CUSTOMER_ZONES_PER_SERVICE = 5;

/**
 * Labels a customer may never claim in a shared zone (operator infrastructure, mail autodiscovery, ACME).
 * Matched exactly and as prefix for `ns<digits>`.
 */
export const RESERVED_DNS_LABELS: readonly string[] = [
  'www',
  'mail',
  'smtp',
  'imap',
  'pop',
  'pop3',
  'mx',
  'ns',
  'dns',
  'api',
  'admin',
  'root',
  'ftp',
  'sftp',
  'ssh',
  'vpn',
  'autodiscover',
  'autoconfig',
  'webmail',
  'cpanel',
  'whm',
  'localhost',
  'status',
  'billing',
  'console',
  'portal',
  'dashboard',
  'support',
  'help',
  'docs',
  'static',
  'cdn',
  'assets',
  'auth',
  'login',
  'sso',
  'id',
  'account',
  'accounts',
  'keycloak',
  'wildcard',
];

/** Customer-chosen subdomain labels: 3-63 characters, no leading / trailing hyphen (double hyphens: see utils). */
export const DNS_CUSTOM_LABEL_PATTERN = /^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$/;
