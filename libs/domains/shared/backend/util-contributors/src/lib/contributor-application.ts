import type { RouteAccess } from '@forepath/shared/backend/util-access';
import { assertRegistrationKey, type RegistrationKind } from '@forepath/shared/shared/util-contributor-contract';
import type { AnyContributionHandler } from './contribution-type';
import type { AreaOptions, ContributorOptions, Registration } from './registration.types';

export interface ContributorApplicationOptions<Family extends string> {
  /** Name of the application, for example `decabill`. */
  readonly id: string;
  /** Versions of the host API that this application still offers, the newest first. */
  readonly apiVersions: readonly number[];
  readonly families: readonly Family[];
  /** Everything it takes, with {@link accept}. Contributions of other types are ignored. */
  readonly accepts: readonly AnyContributionHandler[];
  /** Start of the table names that a package from outside may use. */
  readonly tablePrefix?: (registration: Pick<Registration, 'key'>) => string;
  /** Returns what is wrong with a route of a contributor, or nothing. */
  readonly checkRoute?: (route: RouteAccess, registration: Registration) => string | null | undefined;
}

export interface ContributorApplication<Family extends string = string> extends ContributorApplicationOptions<Family> {
  /** Root file of an area. */
  defineArea(options: AreaOptions): Registration;
  /** Root file of a contributor. */
  defineContributor(options: ContributorOptions<Family>): Registration;
}

function register(
  kind: RegistrationKind,
  options: AreaOptions & Partial<Pick<Registration, 'displayName' | 'family' | 'apiVersion'>>,
): Registration {
  assertRegistrationKey(options.key);

  return Object.freeze({
    ...options,
    registration: 1,
    kind,
    displayName: options.displayName ?? options.key,
    family: options.family ?? null,
    apiVersion: options.apiVersion ?? null,
  });
}

export const defineArea = (options: AreaOptions): Registration => register('area', options);

/** For contributors that several applications use. Each application offers its own function for the others. */
export const defineContributor = (options: ContributorOptions): Registration => register('contributor', options);

/** Names what an application accepts: kinds of contributors and what they can add. */
export function defineContributorApplication<const Family extends string>(
  options: ContributorApplicationOptions<Family>,
): ContributorApplication<Family> {
  const ids = new Set<string>();

  for (const { type } of options.accepts) {
    if (ids.has(type.id)) throw new Error(`The contribution type "${type.id}" is accepted twice`);

    ids.add(type.id);
  }

  return { ...options, defineArea, defineContributor };
}

/** How the table names of a contributor start. */
export function tablePrefixOf(
  { id, tablePrefix }: Pick<ContributorApplication, 'id' | 'tablePrefix'>,
  contributor: Pick<Registration, 'key'>,
): string {
  return tablePrefix?.(contributor) ?? `${id}_${contributor.key.replaceAll('-', '_')}_`;
}
