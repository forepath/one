/** Catalog add-on key, module key and service tab id of the first-party Update Manager add-on. */
export const UPDATE_MANAGER_ADDON_KEY = 'update-manager';
export const UPDATE_MANAGER_MODULE_KEY = 'update-manager';
export const UPDATE_MANAGER_TAB_ID = 'update-manager';

/** Module segment of the detached runs on the host (`/var/lib/decabill/update-manager/runs`). */
export const UPDATE_MANAGER_RUN_MODULE = 'update-manager';

/** Node-action purposes: diagnostics and actions, tooling setup. */
export const UPDATE_MANAGER_PURPOSE = 'update-manager';
export const UPDATE_MANAGER_SETUP_PURPOSE = 'update-manager-setup';

/** Catalog add-on config fields (admin defaults only). */
export const UPDATE_MANAGER_CONFIG_UNINSTALL_ON_DEACTIVATION = 'UPDATES_UNINSTALL_ON_DEACTIVATION';
export const UPDATE_MANAGER_CONFIG_DEFAULT_AUTOMATIC_UPDATES = 'UPDATES_DEFAULT_AUTOMATIC';

/** Package managers the Update Manager manages. */
export const UPDATE_MANAGER_PACKAGE_MANAGERS = ['apt', 'dnf', 'snap', 'flatpak', 'brew'] as const;
export type UpdateManagerPackageManager = (typeof UPDATE_MANAGER_PACKAGE_MANAGERS)[number];

/** Package managers that are detected and listed but not managed. */
export const UPDATE_MANAGER_UNSUPPORTED_MANAGERS = ['zypper', 'pacman', 'apk'] as const;
export type UpdateManagerUnsupportedManager = (typeof UPDATE_MANAGER_UNSUPPORTED_MANAGERS)[number];

/** Automatic updates of the system package manager (unattended-upgrades on apt, dnf-automatic on dnf). */
export const UPDATE_MANAGER_AUTOMATIC_MODES = ['off', 'security', 'all'] as const;
export type UpdateManagerAutomaticMode = (typeof UPDATE_MANAGER_AUTOMATIC_MODES)[number];
export const DEFAULT_UPDATE_MANAGER_AUTOMATIC_MODE: UpdateManagerAutomaticMode = 'security';

/** Upgrade scopes: every pending update, security updates only, or the selected packages. */
export const UPDATE_MANAGER_UPGRADE_SCOPES = ['all', 'security', 'packages'] as const;
export type UpdateManagerUpgradeScope = (typeof UPDATE_MANAGER_UPGRADE_SCOPES)[number];

/** Actions of a run (one detached task on the host). */
export const UPDATE_MANAGER_RUN_ACTIONS = [
  'refresh',
  'upgrade',
  'install',
  'remove',
  'hold',
  'unhold',
  'automatic-updates',
  'reboot',
  'install-tooling',
  'uninstall-tooling',
] as const;
export type UpdateManagerRunAction = (typeof UPDATE_MANAGER_RUN_ACTIONS)[number];

export const UPDATE_MANAGER_RUN_STATUSES = ['running', 'completed', 'failed'] as const;
export type UpdateManagerRunStatus = (typeof UPDATE_MANAGER_RUN_STATUSES)[number];

/** Most packages one install / remove / upgrade / hold request may name. */
export const UPDATE_MANAGER_MAX_PACKAGES = 200;

/** Caps of the overview (pending updates and held packages per manager). */
export const UPDATE_MANAGER_MAX_UPDATES_PER_MANAGER = 2000;
export const UPDATE_MANAGER_MAX_HELD_PER_MANAGER = 500;

/** Host package transactions in the history (newest first). */
export const UPDATE_MANAGER_MAX_HISTORY_ENTRIES = 50;

/** Runs listed per service (newest first). */
export const UPDATE_MANAGER_MAX_RUNS_LISTED = 50;

/** Log tail stored with a finished run and returned for a running one (bytes). */
export const UPDATE_MANAGER_STORED_LOG_BYTES = 16 * 1024;
export const UPDATE_MANAGER_LIVE_LOG_BYTES = 64 * 1024;

/** A run still "running" after this long is stopped and failed (hung package manager). */
export const UPDATE_MANAGER_RUN_MAX_DURATION_MS = 12 * 60 * 60 * 1000;

/**
 * Package names per manager. They end up in shell commands (always single-quoted as well): only the characters the
 * package formats allow.
 * Names start with a letter or digit and never end with `-`: apt reads a trailing `-` as "remove" in any command, so
 * `install openssh-server-` would remove it. apt names may end with `+` (`g++`); apt reads a trailing `+` as "install"
 * only when no package has that exact name, and the run scripts accept apt names only when that exact package exists.
 * - apt (Debian policy): lower-case letters, digits, `+`, `-`, `.`; at least two characters. apt can read names with
 *   `.` or `+` as regular expressions when no package has that exact name, so the run scripts check exact names first.
 * - dnf (RPM): letters, digits, `_`, `+`, `-`, `.`.
 * - snap: lower-case letters, digits and inner dashes, up to 40 characters.
 * - flatpak: reverse-DNS application ids with at least three segments.
 * - brew: formula names (lower-case letters, digits, `@`, `+`, `.`, `_`, `-`), no taps.
 */
export const UPDATE_MANAGER_PACKAGE_NAME_PATTERNS: Record<UpdateManagerPackageManager, RegExp> = {
  apt: /^[a-z0-9][a-z0-9+.-]{0,126}[a-z0-9+]$/,
  dnf: /^[A-Za-z0-9_](?:[A-Za-z0-9_.+-]{0,126}[A-Za-z0-9_])?$/,
  snap: /^[a-z0-9](?:[a-z0-9-]{0,38}[a-z0-9])?$/,
  flatpak: /^[A-Za-z][A-Za-z0-9_-]*(?:\.[A-Za-z0-9_-]+){2,15}$/,
  brew: /^[a-z0-9](?:[a-z0-9@+._-]{0,126}[a-z0-9])?$/,
};

/** Linux user owning a Homebrew prefix (brew runs as that user, never as root). */
export const UPDATE_MANAGER_BREW_OWNER_PATTERN = /^[a-z_][a-z0-9_-]{0,31}$/;

/** Packages that are never removed (exact names) per manager: removing them breaks access or the system. */
export const UPDATE_MANAGER_PROTECTED_PACKAGES: Record<UpdateManagerPackageManager, readonly string[]> = {
  apt: [
    'apt',
    'base-files',
    'bash',
    'cloud-init',
    'coreutils',
    'dpkg',
    'init',
    'libc6',
    'login',
    'openssh-server',
    'passwd',
    'sudo',
    'systemd',
    'systemd-sysv',
    'unattended-upgrades',
    'util-linux',
  ],
  dnf: [
    'bash',
    'cloud-init',
    'coreutils',
    'dnf',
    'dnf-automatic',
    'dnf-plugins-core',
    'filesystem',
    'glibc',
    'kernel',
    'kernel-core',
    'kernel-modules',
    'openssh-server',
    'passwd',
    'python3-dnf-plugin-versionlock',
    'rpm',
    'setup',
    'sudo',
    'systemd',
    'util-linux',
  ],
  snap: ['snapd', 'core', 'core18', 'core20', 'core22', 'core24'],
  flatpak: [],
  brew: [],
};

/** Prefix patterns of protected packages (kernels, boot loaders) per manager. */
export const UPDATE_MANAGER_PROTECTED_PREFIXES: Record<UpdateManagerPackageManager, readonly string[]> = {
  apt: ['linux-image-', 'linux-generic', 'linux-virtual', 'linux-modules-', 'grub', 'shim'],
  dnf: ['kernel-', 'grub2', 'shim'],
  snap: [],
  flatpak: [],
  brew: [],
};

/** Packages of other add-ons that stay while that add-on is active (module key → packages / prefixes). */
export const UPDATE_MANAGER_ADDON_PROTECTED_PACKAGES: Record<
  string,
  { names: readonly string[]; prefixes: readonly string[] }
> = {
  'container-manager': {
    names: [
      'containerd.io',
      'docker-buildx-plugin',
      'docker-ce',
      'docker-ce-cli',
      'docker-compose-plugin',
      'docker.io',
    ],
    prefixes: [],
  },
  antivirus: { names: ['clamd'], prefixes: ['clamav'] },
};

/** Tooling the Update Manager installs (only the packages that were missing are recorded and removed again). */
export const UPDATE_MANAGER_TOOLING_PACKAGES = {
  apt: ['unattended-upgrades'],
  dnf: ['dnf-automatic', 'dnf-plugins-core', 'python3-dnf-plugin-versionlock'],
} as const;

/** Decabill-owned files on the host. */
export const UPDATE_MANAGER_HOST_DIR = '/etc/decabill/update-manager';
export const UPDATE_MANAGER_APT_AUTO_FILE = '/etc/apt/apt.conf.d/21decabill-auto-upgrades';
export const UPDATE_MANAGER_APT_ORIGINS_FILE = '/etc/apt/apt.conf.d/52decabill-unattended-upgrades';

/**
 * Pending Network Manager changes on the host (`<changeId>.pending`, waiting for confirmation or rollback). A reboot now
 * would lose the change or its rollback, so the reboot is refused. Kept here (no import from the other contributor).
 */
export const UPDATE_MANAGER_NETWORK_PENDING_GLOB = '/etc/decabill/network/pending/*.pending';

/** Error code of the overview when the host cannot be reached for the add-on (console shows a notice). */
export const UPDATE_MANAGER_UNREACHABLE_CODE = 'UPDATE_MANAGER_UNREACHABLE';
