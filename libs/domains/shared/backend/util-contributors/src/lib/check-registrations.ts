import { describeController, findAccessProblems, type RouteAccess } from '@forepath/shared/backend/util-access';
import {
  isRegistrationKey,
  orderRegistrations,
  readApiToken,
  type RegistrationProblem,
  scopePrefix,
} from '@forepath/shared/shared/util-contributor-contract';
import type { Type } from '@nestjs/common';
import { getMetadataArgsStorage } from 'typeorm';

import { type ContributorApplication, tablePrefixOf } from './contributor-application';
import { RegistrationSet, settingDefinitionsOf } from './registration-set';
import type { Registration } from './registration.types';

export interface ExternalRegistration {
  registration: Registration;
  /** Routes without sign-in that the package names in its description. Others are not opened. */
  publicRoutes: readonly string[];
  /** In use before tables were checked: foreign tables are only reported. */
  mayKeepTables?: boolean;
}

export interface CheckOptions {
  application: ContributorApplication;
  /** Areas and contributors that are part of the application. */
  builtIn: readonly Registration[];
  /** From packages that the operator has installed. */
  external?: readonly ExternalRegistration[];
  /** Permissions that the application itself declares. Contributors may use them. */
  hostScopes?: readonly string[];
  /** Names of the events of the application itself. */
  hostEvents?: readonly string[];
  /** Names of the settings of the application itself. */
  hostSettings?: readonly string[];
  onWarning?: (problem: RegistrationProblem) => void;
}

const tableNameOf = (entity: Type<unknown>): string | undefined => {
  const table = getMetadataArgsStorage().tables.find(({ target }) => target === entity);

  return typeof table?.name === 'string' ? table.name : undefined;
};
const routesOf = ({ controllers = [] }: Registration): RouteAccess[] => controllers.flatMap(describeController);

/** As in `antivirus_threat.detected` or `offer.line.fulfilled`. */
const EVENT_TYPE = /^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*){1,2}$/;

/** Names that only one registration may use, with their owner. */
class Owners {
  private readonly owners = new Map<string, string>();

  /** Returns what is taken by somebody else. */
  claim(key: string, names: readonly string[]): string[] {
    const taken = names.filter((name) => (this.owners.get(name) ?? key) !== key);

    if (taken.length === 0) for (const name of names) this.owners.set(name, key);

    return taken;
  }
}

/** Finds mistakes that only show when all registrations are known: names that two of them use. */
class NameChecks {
  private readonly scopes = new Owners();
  private readonly events = new Owners();
  private readonly settings = new Owners();
  private readonly routes = new Owners();
  private readonly tables = new Owners();
  private readonly queues = new Owners();

  constructor(
    private readonly application: ContributorApplication,
    hostScopes: readonly string[],
    hostSettings: readonly string[],
    hostEvents: readonly string[],
  ) {
    this.scopes.claim('', hostScopes.map(scopePrefix));
    this.settings.claim('', hostSettings);
    this.events.claim('', hostEvents);
  }

  problemOf(registration: Registration): string | null {
    const { key, scopes = [], events = [], entities = [], queues = [] } = registration;
    const checks: [string, Owners, string[]][] = [
      ['permission', this.scopes, scopes.map(scopePrefix)],
      ['event', this.events, events.map(({ type }) => type)],
      ['setting', this.settings, settingDefinitionsOf(registration, this.application).map((setting) => setting.key)],
      ['route', this.routes, routesOf(registration).map(({ route }) => route)],
      ['table', this.tables, entities.flatMap((entity) => tableNameOf(entity) ?? [])],
      ['queue', this.queues, queues.map(({ name }) => name)],
    ];

    for (const [what, owners, names] of checks) {
      const [taken] = owners.claim(key, names);

      if (taken) return `uses the ${what} "${taken}", which belongs to something else`;
    }

    return null;
  }
}

function problemOf(registration: Registration, application: ContributorApplication): string | null {
  const { key, kind, family, apiVersion, provides = [], contributes = [], jobs = [], events = [] } = registration;

  if (!isRegistrationKey(key)) return 'has no valid key';

  for (const { token } of provides) {
    const api = readApiToken(token);

    if (api?.key !== key || api.kind !== kind) return `offers the interface "${token}" of something else`;
  }

  const jobKeys = jobs.map((entry) => entry.key);
  const doubleJob = jobKeys.find((name, index) => jobKeys.indexOf(name) !== index);

  if (doubleJob) return `declares the job "${doubleJob}" twice`;

  const wrongEvent = events.find(({ type }) => !EVENT_TYPE.test(type));

  if (wrongEvent) return `declares the event "${wrongEvent.type}", which is no valid name`;

  for (const contribution of contributes) {
    const type = application.accepts.find((handler) => handler.type.id === contribution.type)?.type;

    // Something for another product is no mistake: one contributor can serve several.
    if (!type) continue;

    // A class can only be checked once it has been created.
    const problem = typeof contribution.value === 'function' ? null : type.validate?.(contribution.value, registration);

    if (problem) return `has a wrong ${contribution.type}: ${problem}`;
  }

  if (kind === 'area') return null;

  if (!application.apiVersions.includes(apiVersion ?? 0)) {
    return `needs version ${apiVersion} of the host API, this application offers ${application.apiVersions.join(', ')}`;
  }

  if (family && !application.families.includes(family)) return `has the unknown family "${family}"`;

  for (const route of routesOf(registration)) {
    const problem = application.checkRoute?.(route, registration);

    if (problem) return problem;
  }

  return null;
}

function accessProblemOf({ registration, publicRoutes }: ExternalRegistration): string | null {
  const routes = routesOf(registration);
  const [problem] = findAccessProblems(routes);

  if (problem) return `has a route without a valid access rule: ${problem}`;

  // `service` routes let the request pass too and check the sender themselves.
  const open = routes.find(({ open: isOpen, route }) => isOpen && !publicRoutes.includes(route));

  return open ? `opens ${open.route} to everybody, but does not name it in its description` : null;
}

/**
 * Checks everything before the application starts and puts it in order. A mistake in the application itself stops the
 * start. A package from outside with a mistake is left out, together with everything from outside that needs it.
 */
export function checkRegistrations(options: CheckOptions): RegistrationSet {
  const {
    application,
    builtIn,
    external = [],
    hostScopes = [],
    hostSettings = [],
    hostEvents = [],
    onWarning,
  } = options;
  const names = new NameChecks(application, hostScopes, hostSettings, hostEvents);
  const leftOut: RegistrationProblem[] = [];
  const isBuiltIn = new Set(builtIn.map(({ key }) => key));
  const knownScopes = new Set([
    ...hostScopes,
    ...[...builtIn, ...external.map(({ registration }) => registration)].flatMap(({ scopes = [] }) => scopes),
  ]);

  const check = (registration: Registration): string | null => {
    const unknownScope = [
      ...routesOf(registration).flatMap(({ scopes }) => scopes),
      ...(registration.events ?? []).map(({ scope }) => scope),
    ].find((scope) => !knownScopes.has(scope));

    return (
      problemOf(registration, application) ??
      names.problemOf(registration) ??
      (unknownScope ? `asks for the permission "${unknownScope}", which nobody declares` : null)
    );
  };

  const tableProblemOf = (registration: Registration): string | null => {
    const prefix = tablePrefixOf(application, registration);
    const foreign = (registration.entities ?? [])
      .map((entity) => tableNameOf(entity) ?? entity.name)
      .find((table) => !table.startsWith(prefix));

    return foreign ? `has the table "${foreign}", its tables have to start with "${prefix}"` : null;
  };

  const checkExternal = (entry: ExternalRegistration): string | null => {
    const { registration, mayKeepTables } = entry;
    const { key, kind } = registration;

    if (isBuiltIn.has(key)) return 'has the key of something that is built in';

    if (kind === 'area') return 'is an area, but packages can only bring contributors';

    const tableProblem = tableProblemOf(registration);

    if (tableProblem && mayKeepTables) onWarning?.({ key, message: tableProblem });

    return (mayKeepTables ? null : tableProblem) ?? accessProblemOf(entry) ?? check(registration);
  };

  const stop = ({ key, message }: RegistrationProblem): never => {
    throw new Error(`The registration "${key}" ${message}`);
  };

  for (const registration of builtIn) {
    const message = check(registration);

    if (message) stop({ key: registration.key, message });
  }

  orderRegistrations(builtIn).problems.forEach(stop);

  const usable = external.filter((entry) => {
    const message = checkExternal(entry);

    if (message) leftOut.push({ key: entry.registration.key, message });

    return !message;
  });
  const listed = [...builtIn, ...usable.map(({ registration }) => registration)];
  const all = orderRegistrations(listed);
  const starting = new Set(all.ordered);

  return new RegistrationSet(
    listed.filter((registration) => starting.has(registration)),
    application,
    [...leftOut, ...all.problems],
    all.ordered,
  );
}
