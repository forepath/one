/** API version of every Application Store document (repository, index, app, manifest). */
export const APP_STORE_API_VERSION = 'apps.decabill.io/v1';

/** Module key of the Application Store add-on (owner of the projects, records and rules it creates). */
export const APP_STORE_MODULE_KEY = 'application-store';

/** App names: DNS-label-like, also the folder name in the repository. */
export const APP_NAME_PATTERN = /^[a-z][a-z0-9-]{0,40}$/;
/** Installation names (instance of an app on one service), part of the compose project name. */
export const INSTALLATION_NAME_PATTERN = /^[a-z][a-z0-9-]{0,40}$/;
/** Env keys of a template (`.env` keys). */
export const ENV_KEY_PATTERN = /^[A-Z][A-Z0-9_]{0,63}$/;
/** Names of ports, HTTP endpoints, dependencies and outputs. */
export const ITEM_NAME_PATTERN = /^[a-z][a-z0-9-]{0,31}$/;
/** Compose service names. */
export const SERVICE_NAME_PATTERN = /^[a-z0-9][a-z0-9_.-]{0,62}$/;
/** Docker network names users may attach installations to. */
export const DOCKER_NETWORK_NAME_PATTERN = /^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,62}$/;
/** Categories of an app. */
export const CATEGORY_PATTERN = /^[a-z][a-z0-9-]{0,31}$/;

/** Prefix of the compose projects the store deploys (`as-<installation>`). */
export const COMPOSE_PROJECT_PREFIX = 'as-';
/** Shared ingress network the Traefik installation creates and HTTP apps join. */
export const INGRESS_NETWORK_NAME = 'decabill-ingress';
/** Keys of networks Decabill adds to a compose file; a template with one of them could join what belongs to others. */
export const RESERVED_NETWORK_KEY = /^\s*(?:decabill|dep|ext)-/i;
/**
 * Beginning of the names Decabill gives to containers on networks several applications share. Docker resolves the name
 * of a service, its `hostname` and its aliases without regard to upper and lower case.
 */
export const RESERVED_HOST_NAME = /^\s*(?:as|decabill)-/i;
/** Ownership labels (the Container Manager lists owned resources read-only). */
export const OWNER_LABEL = 'io.decabill.owner';
export const OWNER_REF_LABEL = 'io.decabill.owner-ref';
/** Fingerprint of the inline config files a service mounts: Docker recreates the container when it changes. */
export const CONFIGS_LABEL = 'io.decabill.configs';

/** Size limits of repository files (bytes). */
export const APP_STORE_LIMITS = {
  indexBytes: 2 * 1024 * 1024,
  signatureBytes: 4 * 1024,
  manifestBytes: 128 * 1024,
  composeBytes: 128 * 1024,
  readmeBytes: 128 * 1024,
  iconBytes: 64 * 1024,
  envValueChars: 4096,
  apps: 500,
  versionsPerApp: 100,
  envEntries: 200,
  portsPerRange: 200,
  /** Longest regular expression a template may use for an env pattern. */
  patternChars: 256,
} as const;

/** Where a template can be installed. */
export const TEMPLATE_TARGETS = ['server', 'swarm'] as const;
export type TemplateTarget = (typeof TEMPLATE_TARGETS)[number];

/** Host preparations a template may request (allowlisted; Decabill owns the scripts). */
export const HOST_PREPARATIONS = ['vm-max-map-count', 'gvisor'] as const;
export type HostPreparation = (typeof HOST_PREPARATIONS)[number];

/** Optional add-ons a template may require on the service. */
export const TEMPLATE_MODULES = ['dns-manager', 'network-manager', 'interconnect'] as const;
export type TemplateModule = (typeof TEMPLATE_MODULES)[number];

/** Exposure modes of a published port. */
export const PORT_MODES = ['private', 'localhost', 'address', 'public'] as const;
export type PortMode = (typeof PORT_MODES)[number];

/** Lint rules a trusted (official) repository may waive per service with a reason. */
export const LINT_EXCEPTION_RULES = ['docker-socket', 'host-path', 'capabilities', 'devices', 'runtime'] as const;
export type LintExceptionRule = (typeof LINT_EXCEPTION_RULES)[number];
