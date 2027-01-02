import type { UpdateManagerCapabilities } from '../types/update-manager-run.types';

import type { UpdateManagerPackageManager } from './update-manager.constants';

export const UPDATE_MANAGER_CAPABILITIES: Record<UpdateManagerPackageManager, UpdateManagerCapabilities> = {
  apt: { upgrade: true, securityUpgrade: true, install: true, remove: true, hold: true },
  dnf: { upgrade: true, securityUpgrade: true, install: true, remove: true, hold: true },
  snap: { upgrade: true, securityUpgrade: false, install: true, remove: true, hold: false },
  flatpak: { upgrade: true, securityUpgrade: false, install: false, remove: true, hold: false },
  brew: { upgrade: true, securityUpgrade: false, install: true, remove: true, hold: true },
};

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
