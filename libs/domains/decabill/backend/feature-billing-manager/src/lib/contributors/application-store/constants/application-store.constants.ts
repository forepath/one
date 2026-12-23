import { APP_STORE_MODULE_KEY } from '@forepath/decabill/shared/util-app-store';

/** Catalog addon key and module key of the first-party Application Store add-on. */
export const APP_STORE_ADDON_KEY = APP_STORE_MODULE_KEY;
export { APP_STORE_MODULE_KEY };
export const APP_STORE_DISPLAY_NAME = 'Application Store';
/** Required module (installations are Container Manager compose projects). */
export const APP_STORE_REQUIRED_MODULE_KEY = 'container-manager';
/** Optional modules: hostnames (DNS Manager), firewall openings (Network Manager). */
export const APP_STORE_DNS_MODULE_KEY = 'dns-manager';
export const APP_STORE_NETWORK_MODULE_KEY = 'network-manager';

export const APP_STORE_TAB_ID = 'application-store';
export const APP_STORE_NAVIGATION_ENTRY_ID = 'application-store';
export const APP_STORE_NAVIGATION_ICON = 'grid-3x3-gap';
/** Installed applications (customer: own, admin: all). */
export const APP_STORE_INSTALLATIONS_ENTRY_ID = 'applications';
/** Template repositories (admin only). */
export const APP_STORE_REPOSITORIES_ENTRY_ID = 'template-repositories';

export const APP_STORE_SYNC_JOB = 'sync-application-store';
export const APP_STORE_RECONCILE_JOB = 'reconcile-application-store';
export const APP_STORE_COLLECT_JOB = 'collect-application-store';

/** Name of the default repository row (from the environment / settings). */
export const DEFAULT_REPOSITORY_NAME = 'official';
export const DEFAULT_REPOSITORY_URL = 'https://github.com/forepath/application-templates.git';
export const DEFAULT_REPOSITORY_REF = 'main';
/**
 * Public Ed25519 key of the official templates (forepath/application-templates, keys/official.pub). Used while
 * BILLING_APP_STORE_PUBLIC_KEYS is not set; the private key exists only as the repository's CI secret.
 */
export const DEFAULT_REPOSITORY_PUBLIC_KEYS = `-----BEGIN PUBLIC KEY-----
MCowBQYDK2VwAyEAeKZjtieqkLJsU8D6CmcEQHCrRXq27pMrT4S+2Y4kiM4=
-----END PUBLIC KEY-----`;

/** Installation name of the shared ingress (Traefik) of a service. */
export const INGRESS_INSTALLATION_NAME = 'ingress';

/** API error codes. */
export const APP_STORE_ERROR_CODES = {
  notInstallable: 'APP_STORE_TEMPLATE_NOT_INSTALLABLE',
  invalidValues: 'APP_STORE_INVALID_VALUES',
  nameTaken: 'APP_STORE_NAME_TAKEN',
  busy: 'APP_STORE_INSTALLATION_BUSY',
  dependencyInUse: 'APP_STORE_DEPENDENCY_IN_USE',
  moduleMissing: 'APP_STORE_MODULE_MISSING',
  portInUse: 'APP_STORE_PORT_IN_USE',
  ingressConflict: 'APP_STORE_INGRESS_CONFLICT',
  updateNotAllowed: 'APP_STORE_UPDATE_NOT_ALLOWED',
  confirmName: 'APP_STORE_CONFIRM_NAME',
} as const;

/** Customer-facing statuses of an installation. */
export const APP_INSTALLATION_STATUSES = [
  'queued',
  'installing',
  'running',
  'degraded',
  'stopped',
  'updating',
  'removing',
  'failed',
] as const;
export type AppInstallationStatus = (typeof APP_INSTALLATION_STATUSES)[number];

export const APP_OPERATION_KINDS = ['install', 'update', 'reconfigure', 'redeploy', 'uninstall'] as const;
export type AppOperationKind = (typeof APP_OPERATION_KINDS)[number];

export const APP_OPERATION_STATUSES = ['queued', 'running', 'succeeded', 'failed'] as const;
export type AppOperationStatus = (typeof APP_OPERATION_STATUSES)[number];

export const APP_REPOSITORY_STATUSES = ['pending', 'ok', 'error', 'untrusted', 'disabled'] as const;
export type AppRepositoryStatus = (typeof APP_REPOSITORY_STATUSES)[number];

/** Writes per minute and user (installs, changes, removals). */
export const APP_STORE_WRITE_THROTTLE = { default: { limit: 20, ttl: 60_000 } };
