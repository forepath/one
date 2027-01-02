import {
  DEFAULT_SPECIFIER_ALLOWLIST_PREFIXES,
  DYNAMIC_PROVIDER_PLUGIN_PATH_ENV,
} from '@forepath/shared/backend/util-dynamic-provider-registry';
import { getEnvironmentSettingValue } from '@forepath/shared/backend/util-settings-overrides';
import { type RegistrationProblem, SHARED_BACKEND_PACKAGES } from '@forepath/shared/shared/util-contributor-contract';
import { CONTRIBUTOR_SIGNING_KEYS } from '@forepath/shared/shared/util-release-keys';
import { splitPublicKeyPems } from '@forepath/shared/shared/util-release-signing';
import type { LoggerService } from '@nestjs/common';

import { CONTRIBUTOR_TRUSTED_KEYS } from './constants/package-settings.constants';
import {
  type ContributorPackage,
  type ContributorPackages,
  type ContributorPackagesOptions,
  loadContributorPackages,
} from './contributor-packages';
import { type HostModules, shareHostModules } from './host-modules';
import { packageListName, readConfirmations } from './package-confirmations';

export interface InstalledPackagesOptions {
  /** Start of the variable names, for example `DECABILL`. */
  application: string;
  /** Libraries of the application that packages may use. */
  hostModules: HostModules;
  /** Variables from before packages were checked. Their packages keep running and only show a warning. */
  oldLists?: readonly string[];
  /** Further name scopes that packages may have. */
  allowedPrefixes?: readonly string[];
  appRoot: string;
  /** Our public keys. Only tests replace them. */
  officialKeys?: readonly string[];
}

const isSamePackage = (a: ContributorPackage, b: ContributorPackage): boolean =>
  a.name === b.name && a.checksum === b.checksum;

/** Checks and loads what the operator has installed, before the application starts. */
export async function loadInstalledPackages(options: InstalledPackagesOptions): Promise<ContributorPackages> {
  const { application, hostModules, oldLists = [], allowedPrefixes = [], appRoot } = options;
  const pluginPath = getEnvironmentSettingValue(DYNAMIC_PROVIDER_PLUGIN_PATH_ENV)?.trim() || undefined;
  const common: Omit<ContributorPackagesOptions, 'list' | 'listName'> = {
    pluginPath,
    appRoot,
    allowedPrefixes: [...DEFAULT_SPECIFIER_ALLOWLIST_PREFIXES, ...allowedPrefixes],
    officialKeys: options.officialKeys ?? CONTRIBUTOR_SIGNING_KEYS,
    operatorKeys: splitPublicKeyPems(getEnvironmentSettingValue(CONTRIBUTOR_TRUSTED_KEYS) ?? ''),
    confirmed: readConfirmations(application),
  };
  const listName = packageListName(application);
  const list = getEnvironmentSettingValue(listName);

  if (list?.trim() && pluginPath) {
    shareHostModules({ modules: hostModules, packages: SHARED_BACKEND_PACKAGES, appRoot, pluginPath });
  }

  const { packages, external } = await loadContributorPackages({ ...common, list, listName });

  for (const oldList of oldLists) {
    const old = await loadContributorPackages({
      ...common,
      list: getEnvironmentSettingValue(oldList),
      listName: oldList,
      keepRunning: true,
      checkOnly: true,
    });

    // One package can be in several lists.
    for (const entry of old.packages) {
      if (!packages.some((known) => isSamePackage(entry, known))) packages.push(entry);
    }
  }

  return { packages, external };
}

/** Some mistakes only show next to everything else, for example a route that is already in use. */
export function withProblems(
  packages: readonly ContributorPackage[],
  problems: readonly RegistrationProblem[],
): ContributorPackage[] {
  return packages.map((entry) => {
    const problem = entry.state === 'loaded' && problems.find(({ key }) => key === entry.key);

    return problem ? { ...entry, state: 'failed', reason: `it ${problem.message}` } : entry;
  });
}

/** Tells the operator in the log what an administrator sees in the console. */
export function reportPackages(packages: readonly ContributorPackage[], logger: LoggerService): void {
  for (const { name, state, unconfirmed, checksum, reason } of packages) {
    if (state === 'failed') logger.error(`The package "${name}" is not loaded: ${reason}`);
    else if (state === 'waiting') {
      logger.warn(`The package "${name}" waits for a confirmation of its checksum ${checksum}: ${reason}`);
    } else if (unconfirmed) logger.warn(`The package "${name}" runs without a confirmation: ${reason}`);
    else logger.log(`The package "${name}" passed the check`);
  }
}
