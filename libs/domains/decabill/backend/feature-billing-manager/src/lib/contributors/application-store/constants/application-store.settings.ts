import type { ProviderSettingDefinition } from '@forepath/decabill/backend/util-contributor-host';

import {
  DEFAULT_REPOSITORY_PUBLIC_KEYS,
  DEFAULT_REPOSITORY_REF,
  DEFAULT_REPOSITORY_URL,
} from './application-store.constants';

/**
 * Console settings of the Application Store (Administration → Settings → Add-ons → Application Store). The SSH key
 * for private repositories is environment-only (`BILLING_APP_STORE_SSH_PRIVATE_KEY`), never a console setting.
 */
export const APP_STORE_SETTINGS: readonly ProviderSettingDefinition[] = [
  {
    key: 'BILLING_APP_STORE_REPOSITORY_URL',
    type: 'string',
    maxLength: 512,
    // http is accepted here; fetching refuses it unless BILLING_APP_STORE_ALLOW_INSECURE_SOURCES is on.
    pattern:
      '^(https?://[A-Za-z0-9.-]+(:[0-9]{1,5})?/[A-Za-z0-9._~/-]+|ssh://git@[A-Za-z0-9.-]+(:[0-9]{1,5})?/[A-Za-z0-9._~/-]+|git@[A-Za-z0-9.-]+:[A-Za-z0-9._~/-]+)$',
    defaultValue: DEFAULT_REPOSITORY_URL,
    title: 'Template repository',
    description:
      'Git repository of the official templates (https or SSH). With an SSH key configured it is cloned over SSH first, otherwise (or when SSH fails) over https.',
  },
  {
    key: 'BILLING_APP_STORE_REPOSITORY_REF',
    type: 'string',
    maxLength: 128,
    pattern: '^[A-Za-z0-9][A-Za-z0-9._/-]{0,127}$',
    defaultValue: DEFAULT_REPOSITORY_REF,
    title: 'Template repository branch or tag',
    description: 'Branch or tag of the official templates.',
  },
  {
    key: 'BILLING_APP_STORE_PUBLIC_KEYS',
    type: 'text',
    maxLength: 8192,
    defaultValue: DEFAULT_REPOSITORY_PUBLIC_KEYS,
    title: 'Template signing keys',
    description:
      'Ed25519 public keys (PEM) the index of the official templates must be signed with. Defaults to the key of the official forepath templates; replace it when you point the repository at your own templates.',
  },
  {
    key: 'BILLING_APP_STORE_REFRESH_MINUTES',
    type: 'integer',
    min: 5,
    max: 10_080,
    defaultValue: '360',
    title: 'Repository refresh (minutes)',
    description: 'How often template repositories are fetched.',
  },
  {
    key: 'BILLING_APP_STORE_RECONCILE_INTERVAL',
    type: 'integer',
    min: 15_000,
    max: 3_600_000,
    defaultValue: '30000',
    restartRequired: true,
    title: 'Installation queue interval (ms)',
    description: 'How often queued installs, updates and removals are picked up when no request started them.',
  },
  {
    key: 'BILLING_APP_STORE_COLLECT_INTERVAL',
    type: 'integer',
    min: 60_000,
    max: 86_400_000,
    defaultValue: '300000',
    restartRequired: true,
    title: 'Installation status interval (ms)',
    description: 'How often the status of installed applications is checked.',
  },
  {
    key: 'BILLING_APP_STORE_MAX_INSTALLATIONS_PER_SERVICE',
    type: 'integer',
    min: 1,
    max: 200,
    defaultValue: '25',
    title: 'Installations per service',
    description: 'Most applications on one service (the shared ingress included).',
  },
  {
    key: 'BILLING_APP_STORE_ALLOW_INSECURE_SOURCES',
    type: 'boolean',
    defaultValue: 'false',
    title: 'Allow insecure repositories (development)',
    description:
      'Allows http and private-network repository URLs. Only for local development: repositories are fetched without TLS.',
  },
];

function int(env: NodeJS.ProcessEnv, key: string, fallback: number, min: number, max: number): number {
  const raw = Number.parseInt(env[key]?.trim() ?? '', 10);

  return Number.isFinite(raw) ? Math.min(max, Math.max(min, raw)) : fallback;
}

export function appStoreRepositoryUrl(env: NodeJS.ProcessEnv = process.env): string {
  return env['BILLING_APP_STORE_REPOSITORY_URL']?.trim() || DEFAULT_REPOSITORY_URL;
}

export function appStoreRepositoryRef(env: NodeJS.ProcessEnv = process.env): string {
  const ref = env['BILLING_APP_STORE_REPOSITORY_REF']?.trim() ?? '';

  return /^[A-Za-z0-9][A-Za-z0-9._/-]{0,127}$/.test(ref) && !ref.includes('..') ? ref : DEFAULT_REPOSITORY_REF;
}

export function appStorePublicKeys(env: NodeJS.ProcessEnv = process.env): string {
  return (env['BILLING_APP_STORE_PUBLIC_KEYS'] ?? DEFAULT_REPOSITORY_PUBLIC_KEYS).replace(/\\n/g, '\n').trim();
}

/** Private key for SSH clones (environment only; `\n` escapes allowed). */
export function appStoreSshPrivateKey(env: NodeJS.ProcessEnv = process.env): string {
  return (env['BILLING_APP_STORE_SSH_PRIVATE_KEY'] ?? '').replace(/\\n/g, '\n').trim();
}

/** Extra known_hosts lines for SSH hosts other than github.com (environment only). */
export function appStoreSshKnownHosts(env: NodeJS.ProcessEnv = process.env): string {
  return (env['BILLING_APP_STORE_SSH_KNOWN_HOSTS'] ?? '').replace(/\\n/g, '\n').trim();
}

export function appStoreRefreshMinutes(env: NodeJS.ProcessEnv = process.env): number {
  return int(env, 'BILLING_APP_STORE_REFRESH_MINUTES', 360, 5, 10_080);
}

export function appStoreReconcileIntervalMs(env: NodeJS.ProcessEnv = process.env): number {
  return int(env, 'BILLING_APP_STORE_RECONCILE_INTERVAL', 30_000, 15_000, 3_600_000);
}

export function appStoreCollectIntervalMs(env: NodeJS.ProcessEnv = process.env): number {
  return int(env, 'BILLING_APP_STORE_COLLECT_INTERVAL', 300_000, 60_000, 86_400_000);
}

export function appStoreMaxInstallationsPerService(env: NodeJS.ProcessEnv = process.env): number {
  return int(env, 'BILLING_APP_STORE_MAX_INSTALLATIONS_PER_SERVICE', 25, 1, 200);
}

export function appStoreAllowInsecureSources(env: NodeJS.ProcessEnv = process.env): boolean {
  return env['BILLING_APP_STORE_ALLOW_INSECURE_SOURCES']?.trim().toLowerCase() === 'true';
}

/** Let's Encrypt contact of the shared ingress (platform-wide, may be empty). */
export function appStoreAcmeEmail(env: NodeJS.ProcessEnv = process.env): string {
  const email = env['LETS_ENCRYPT_EMAIL']?.trim() ?? '';

  return /^[^\s@'"<>]{1,64}@[A-Za-z0-9.-]{1,253}\.[A-Za-z]{2,63}$/.test(email) ? email : '';
}
