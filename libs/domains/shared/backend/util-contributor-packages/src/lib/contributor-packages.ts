import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { join } from 'node:path';

import {
  type ExternalRegistration,
  isRegistration,
  type Registration,
} from '@forepath/shared/backend/util-contributors';
import {
  parseProviderPackageSpec,
  type ProviderPackageEntry,
  resolveProviderLoadTarget,
} from '@forepath/shared/backend/util-dynamic-provider-registry';
import {
  checkContributorPackage,
  CONSOLE_PART_FOLDER,
  type ConsolePart,
  type ContributorManifest,
  type ContributorPackageCheck,
  type ContributorPackageStatus,
  releaseKeyId,
} from '@forepath/shared/shared/util-release-signing';
import { parse } from 'yaml';

import { API_DESCRIPTION_FILE } from './constants/package-files.constants';

/**
 * `loaded`: runs. `waiting`: an administrator has to confirm it first. `failed`: it could not be loaded, see `reason`.
 */
export type ContributorPackageState = 'loaded' | 'waiting' | 'failed';

export interface InstalledConsolePart extends ConsolePart {
  /** Folder of the whole package. */
  folder: string;
  /** Files that the server of the console may fetch, with `/` between folders. */
  files: readonly string[];
}

export interface ContributorPackage {
  /** As the operator has written it in the configuration. */
  entry: string;
  /** Key of its contributor, as soon as it is known. */
  key?: string;
  state: ContributorPackageState;
  /** npm name. */
  name: string;
  displayName: string;
  version?: string;
  publisher?: string;
  /** Result of the signature check. */
  signature?: ContributorPackageStatus;
  /** Signed by us. Comes only from the checked signature, never from what the package says. */
  official: boolean;
  /** Runs although nobody has confirmed it, because it was in use before packages were checked. */
  unconfirmed: boolean;
  /** Checksum of exactly these files. A confirmation is only valid for it. */
  checksum?: string;
  /** Addresses that everybody can call without signing in. */
  publicRoutes: readonly string[];
  /** What it adds to the console, as files for the browser. */
  console?: InstalledConsolePart;
  reason?: string;
}

export interface ContributorPackagesOptions {
  /** List of the operator, for example `@decabill/acme-cloud,file:acme-backup`. */
  list: string | undefined;
  /** Name of the variable with the list, for messages. */
  listName: string;
  pluginPath?: string;
  appRoot?: string;
  allowedPrefixes?: readonly string[];
  /** Our public keys. */
  officialKeys: readonly string[];
  /** Public keys that the operator has added. */
  operatorKeys?: readonly string[];
  /** Checksums that an administrator or the configuration has confirmed. */
  confirmed?: ReadonlySet<string>;
  /** Packages from before the check keep running and only show a warning. */
  keepRunning?: boolean;
  /** Only checks the packages in {@link list}, because somebody else loads them. Those of the application are skipped. */
  checkOnly?: boolean;
  /** Turns the exports of older packages into a registration. */
  adapt?: (exports: Record<string, unknown>, entry: ProviderPackageEntry) => Registration | null;
  /** Loads the code of a package. Only tests replace it. */
  load?: (mainPath: string, packageJsonPath: string) => Record<string, unknown>;
}

export interface ContributorPackages {
  packages: ContributorPackage[];
  /** For `checkRegistrations`. */
  external: ExternalRegistration[];
}

const loadWithNode: NonNullable<ContributorPackagesOptions['load']> = (mainPath, packageJsonPath) =>
  createRequire(packageJsonPath)(mainPath) as Record<string, unknown>;

/** The application describes what is built in itself. A package brings its own file. */
async function withApiDescription(registration: Registration, folder: string): Promise<Registration> {
  const path = join(folder, API_DESCRIPTION_FILE);

  if (registration.openapi || !existsSync(path)) return registration;

  return { ...registration, openapi: parse(await readFile(path, 'utf8')) as Record<string, unknown> };
}

const consolePartOf = (folder: string, manifest: ContributorManifest | null): InstalledConsolePart | undefined =>
  manifest?.console && {
    ...manifest.console,
    folder,
    files: manifest.files.map(({ path }) => path).filter((path) => path.startsWith(`${CONSOLE_PART_FOLDER}/`)),
  };

const messageOf = (error: unknown): string => (error instanceof Error ? error.message : String(error));

function findRegistration(exports: Record<string, unknown>): Registration | null {
  const nested = exports['default'] as Record<string, unknown> | undefined;

  return [nested, nested?.['default'], exports].find(isRegistration) ?? null;
}

/** What the console shows. For a package without a signature, these are only its own words. */
function describePackage(
  entry: string,
  folder: string,
  { name, version }: { name: string; version?: string },
  { manifest, status, checksum, reason, keyId }: ContributorPackageCheck,
  officialKeyIds: ReadonlySet<string>,
): Omit<ContributorPackage, 'state' | 'unconfirmed'> {
  return {
    entry,
    key: manifest?.key,
    name,
    version,
    displayName: manifest?.displayName ?? name,
    publisher: manifest?.publisher,
    signature: status,
    official: status === 'signed' && keyId !== undefined && officialKeyIds.has(keyId),
    checksum,
    publicRoutes: manifest?.publicRoutes ?? [],
    console: consolePartOf(folder, manifest),
    reason,
  };
}

/**
 * Finds the packages of the operator, checks their signature, and loads the code of those that may run. A package with a
 * problem never stops the application.
 */
export async function loadContributorPackages(options: ContributorPackagesOptions): Promise<ContributorPackages> {
  const { listName, pluginPath, appRoot, officialKeys, operatorKeys = [], confirmed } = options;
  const {
    keepRunning = false,
    checkOnly = false,
    adapt,
    load = loadWithNode,
    allowedPrefixes: allowlistPrefixes,
  } = options;
  const officialKeyIds = new Set(officialKeys.map(releaseKeyId));
  const result: ContributorPackages = { packages: [], external: [] };

  const loadEntry = async (entry: ProviderPackageEntry): Promise<void> => {
    const target = resolveProviderLoadTarget(entry, { appRoot, pluginPath, envKey: listName, allowlistPrefixes });

    if (checkOnly && target.source === 'baked-in') return;

    const info = JSON.parse(await readFile(target.packageJsonPath, 'utf8')) as { name: string; version?: string };
    const check = await checkContributorPackage(target.entryPath, [...officialKeys, ...operatorKeys]);
    const described = describePackage(entry.specifier, target.entryPath, info, check, officialKeyIds);
    const allowed = check.status === 'signed' || (confirmed?.has(check.checksum) ?? false);

    if (!allowed && !keepRunning) {
      result.packages.push({ ...described, state: 'waiting', unconfirmed: true });

      return;
    }

    if (checkOnly) {
      result.packages.push({ ...described, state: 'loaded', unconfirmed: !allowed });

      return;
    }

    try {
      const exports = load(target.mainPath, target.packageJsonPath);
      const registration = findRegistration(exports) ?? adapt?.(exports, entry);

      if (!registration) throw new Error('the package does not export a contributor');

      if (check.manifest && check.manifest.key !== registration.key) {
        throw new Error(`the package describes "${check.manifest.key}", but contains "${registration.key}"`);
      }

      // Older packages have no description, so their open routes were never listed.
      const publicRoutes = described.publicRoutes;

      result.external.push({
        registration: await withApiDescription(registration, target.entryPath),
        publicRoutes,
        mayKeepTables: keepRunning,
      });
      result.packages.push({ ...described, key: registration.key, state: 'loaded', unconfirmed: !allowed });
    } catch (error) {
      result.packages.push({ ...described, state: 'failed', unconfirmed: !allowed, reason: messageOf(error) });
    }
  };

  for (const entry of parseProviderPackageSpec(options.list)) {
    try {
      await loadEntry(entry);
    } catch (error) {
      result.packages.push({
        entry: entry.specifier,
        state: 'failed',
        name: entry.specifier,
        displayName: entry.specifier,
        official: false,
        unconfirmed: false,
        publicRoutes: [],
        reason: messageOf(error),
      });
    }
  }

  return result;
}
