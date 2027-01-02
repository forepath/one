import { addonSettingsCategory } from '@forepath/decabill/backend/util-contributor-host';
import { defineSettings } from '@forepath/shared/backend/util-settings-overrides';

import {
  APP_STORE_DISPLAY_NAME,
  APP_STORE_MODULE_KEY,
  DEFAULT_REPOSITORY_PUBLIC_KEYS,
  DEFAULT_REPOSITORY_REF,
  DEFAULT_REPOSITORY_URL,
} from './application-store.constants';

/** Administrators find all settings under Administration → Settings → Add-ons → Application Store. */
const PAGE = {
  category: addonSettingsCategory(APP_STORE_MODULE_KEY),
  group: APP_STORE_DISPLAY_NAME,
  scope: 'tenant',
} as const;
const EMAIL_PATTERN = /^[^\s@'"<>]{1,64}@[A-Za-z0-9.-]{1,253}\.[A-Za-z]{2,63}$/;
/** Numbers outside the limits become the limit, everything else the default. */
const bounded =
  (fallback: number, min: number, max: number) =>
  (raw: string | undefined): number => {
    const value = Number.parseInt(raw ?? '', 10);

    return Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : fallback;
  };
/** Keys in one line have `\n` between their lines. */
const multiline = (raw: string | undefined): string => (raw ?? '').replace(/\\n/g, '\n').trim();

/** What belongs to private repositories comes from the environment only and is no setting of the console. */
export const APP_STORE_SETTINGS = defineSettings(APP_STORE_MODULE_KEY, {
  repositoryUrl: {
    ...PAGE,
    env: 'BILLING_APP_STORE_REPOSITORY_URL',
    type: 'string',
    maxLength: 512,
    // http is accepted here; fetching refuses it unless BILLING_APP_STORE_ALLOW_INSECURE_SOURCES is on.
    pattern:
      '^(https?://[A-Za-z0-9.-]+(:[0-9]{1,5})?/[A-Za-z0-9._~/-]+|ssh://git@[A-Za-z0-9.-]+(:[0-9]{1,5})?/[A-Za-z0-9._~/-]+|git@[A-Za-z0-9.-]+:[A-Za-z0-9._~/-]+)$',
    default: DEFAULT_REPOSITORY_URL,
    title: 'Template repository',
    description:
      'Git repository of the official templates (https or SSH). With an SSH key configured it is cloned over SSH first, otherwise (or when SSH fails) over https.',
  },
  repositoryRef: {
    ...PAGE,
    env: 'BILLING_APP_STORE_REPOSITORY_REF',
    type: 'string',
    maxLength: 128,
    pattern: '^[A-Za-z0-9][A-Za-z0-9._/-]{0,127}$',
    default: DEFAULT_REPOSITORY_REF,
    title: 'Template repository branch or tag',
    description: 'Branch or tag of the official templates.',
    parse: (raw = ''): string =>
      /^[A-Za-z0-9][A-Za-z0-9._/-]{0,127}$/.test(raw) && !raw.includes('..') ? raw : DEFAULT_REPOSITORY_REF,
  },
  publicKeys: {
    ...PAGE,
    env: 'BILLING_APP_STORE_PUBLIC_KEYS',
    type: 'text',
    maxLength: 8192,
    default: DEFAULT_REPOSITORY_PUBLIC_KEYS,
    // No key: nothing of the repository is trusted.
    emptyCounts: true,
    title: 'Template signing keys',
    description:
      'Ed25519 public keys (PEM) the index of the official templates must be signed with. Defaults to the key of the official forepath templates; replace it when you point the repository at your own templates.',
    parse: multiline,
  },
  refreshMinutes: {
    ...PAGE,
    env: 'BILLING_APP_STORE_REFRESH_MINUTES',
    type: 'integer',
    min: 5,
    max: 10_080,
    default: '360',
    title: 'Repository refresh (minutes)',
    description: 'How often template repositories are fetched.',
    parse: bounded(360, 5, 10_080),
  },
  reconcileIntervalMs: {
    ...PAGE,
    env: 'BILLING_APP_STORE_RECONCILE_INTERVAL',
    type: 'integer',
    min: 15_000,
    max: 3_600_000,
    default: '30000',
    restartRequired: true,
    title: 'Installation queue interval (ms)',
    description: 'How often queued installs, updates and removals are picked up when no request started them.',
    parse: bounded(30_000, 15_000, 3_600_000),
  },
  collectIntervalMs: {
    ...PAGE,
    env: 'BILLING_APP_STORE_COLLECT_INTERVAL',
    type: 'integer',
    min: 60_000,
    max: 86_400_000,
    default: '300000',
    restartRequired: true,
    title: 'Installation status interval (ms)',
    description: 'How often the status of installed applications is checked.',
    parse: bounded(300_000, 60_000, 86_400_000),
  },
  maxInstallationsPerService: {
    ...PAGE,
    env: 'BILLING_APP_STORE_MAX_INSTALLATIONS_PER_SERVICE',
    type: 'integer',
    min: 1,
    max: 200,
    default: '25',
    title: 'Installations per service',
    description: 'Most applications on one service (the shared ingress included).',
    parse: bounded(25, 1, 200),
  },
  allowInsecureSources: {
    ...PAGE,
    env: 'BILLING_APP_STORE_ALLOW_INSECURE_SOURCES',
    type: 'boolean',
    default: false,
    title: 'Allow insecure repositories (development)',
    description:
      'Allows http and private-network repository URLs. Only for local development: repositories are fetched without TLS.',
  },
  sshPrivateKey: {
    env: 'BILLING_APP_STORE_SSH_PRIVATE_KEY',
    type: 'secret',
    description: 'Private key for template repositories over SSH. Line breaks may be written as \\n.',
    parse: multiline,
  },
  sshKnownHosts: {
    env: 'BILLING_APP_STORE_SSH_KNOWN_HOSTS',
    type: 'text',
    description: 'Lines of a known_hosts file for SSH servers other than github.com.',
    parse: multiline,
  },
  acmeEmail: {
    env: 'LETS_ENCRYPT_EMAIL',
    type: 'email',
    description:
      "Contact of the shared ingress at Let's Encrypt. A setting of Decabill, without it there is no contact.",
    parse: (raw = ''): string => (EMAIL_PATTERN.test(raw) ? raw : ''),
  },
  executablePath: {
    env: 'PATH',
    type: 'string',
    description: 'Where git and ssh are found on the server of Decabill.',
  },
});
