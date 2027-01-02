import {
  fromLimitsRow,
  limitsProblems,
  memoryLimitSum,
  NO_RESOURCE_LIMITS,
  sameLimits,
  toLimitsRow,
  type HostResources,
  type ResourceLimits,
  type ResourceLimitsRow,
} from '@forepath/decabill/frontend/ui-server-resources';

import type {
  AppBindingsRequest,
  AppEnvField,
  AppInstallation,
  AppStoreHostOptions,
  AppStoreAccessOverview,
  AppTemplate,
} from '../types/application-store.types';

/** Fields of the store form (`always`) and the folded advanced part (`advanced`), conditional fields resolved. */
export function visibleEnvFields(
  template: AppTemplate,
  values: Record<string, string>,
): {
  store: AppEnvField[];
  advanced: AppEnvField[];
} {
  const active = (field: AppEnvField): boolean => {
    const when = field.when;

    if (!when) return true;

    const source = template.env.find((candidate) => candidate.key === when.key);
    const value = values[when.key] ?? source?.defaultValue ?? '';

    return value === when.equals;
  };
  const fields = template.env.filter((field) => field.editable !== 'never' && active(field));

  return {
    store: fields.filter((field) => field.editable === 'always'),
    advanced: fields.filter((field) => field.editable === 'advanced'),
  };
}

/** Required store fields without a value (generated and defaulted fields are filled by the server). */
export function missingRequiredFields(template: AppTemplate, values: Record<string, string>): string[] {
  const { store, advanced } = visibleEnvFields(template, values);

  return [...store, ...advanced]
    .filter((field) => field.required && !field.generated && !field.defaultValue && !(values[field.key] ?? '').trim())
    .map((field) => field.key);
}

/** Passwords the customer could enter but left empty: new ones are generated. */
export function emptyGeneratedSecrets(template: AppTemplate, values: Record<string, string>): AppEnvField[] {
  const { store, advanced } = visibleEnvFields(template, values);

  return [...store, ...advanced].filter(
    (field) => field.generated && field.secret && !(values[field.key] ?? '').trim(),
  );
}

/** `5060` or `10000-10099`. */
export function portNumbers(port: Pick<AppTemplate['ports'][number], 'target' | 'count'>, first = port.target): string {
  return port.count > 1 ? `${first}-${first + port.count - 1}` : String(first);
}

/** Default bindings of a template (what the server would choose), editable in the form. */
export function defaultBindings(template: AppTemplate, overview: AppStoreAccessOverview | null): AppBindingsRequest {
  const serviceFree = !!overview?.serviceFqdn && !overview.serviceHostnameUsedBy;

  return {
    ports: Object.fromEntries(
      template.ports.map((port) => [
        port.name,
        { mode: port.default, hostPort: port.hostPort ?? port.target, address: '' },
      ]),
    ),
    http: Object.fromEntries(
      template.http.map((endpoint, index) => [
        endpoint.name,
        {
          enabled: true,
          kind:
            serviceFree && index === 0
              ? 'service'
              : overview?.randomHostnames
                ? 'random'
                : overview?.dnsGrants.length
                  ? 'dns'
                  : 'custom',
          grantId: overview?.dnsGrants[0]?.id,
          recordName: '',
          fqdn: '',
        },
      ]),
    ),
    dependencies: Object.fromEntries(
      template.dependencies.map((dependency) => [dependency.name, { mode: dependency.bundled ? 'bundled' : 'app' }]),
    ),
    networks: [],
  };
}

/**
 * Better choices after the entry server of a swarm was chosen (its hostname, domains, random addresses). Web addresses
 * the customer entered stay as they are.
 */
export function refreshWebDefaults(
  template: AppTemplate,
  bindings: AppBindingsRequest,
  overview: AppStoreAccessOverview,
): void {
  const defaults = defaultBindings(template, overview).http ?? {};
  const http = (bindings.http ??= {});

  for (const [name, fallback] of Object.entries(defaults)) {
    const binding = http[name];
    const entered =
      binding?.kind === 'custom'
        ? !!binding.fqdn?.trim()
        : binding?.kind === 'dns'
          ? overview.dnsGrants.some(({ id }) => id === binding.grantId)
          : !!binding?.kind;

    if (!entered) http[name] = { ...fallback, enabled: binding?.enabled ?? true };
  }
}

/** A web address is wanted. */
export function usesWebAddress(template: AppTemplate, bindings: AppBindingsRequest): boolean {
  return template.http.some(({ name }) => bindings.http?.[name]?.enabled !== false);
}

/** Bindings of an installation in request shape (settings change). */
export function bindingsOf(installation: AppInstallation): AppBindingsRequest {
  return {
    ports: Object.fromEntries(
      Object.entries(installation.bindings.ports).map(([name, binding]) => [name, { ...binding }]),
    ),
    http: Object.fromEntries(
      Object.entries(installation.bindings.http).map(([name, binding]) => [name, { ...binding }]),
    ),
    dependencies: Object.fromEntries(
      Object.entries(installation.bindings.dependencies).map(([name, binding]) => [name, { ...binding }]),
    ),
    networks: [...installation.bindings.networks],
  };
}

/**
 * Addresses a port can be published on: the server's addresses, public ones only when the template also offers the
 * port publicly (the server refuses the others).
 */
export function addressOptionsFor(
  port: Pick<AppTemplate['ports'][number], 'modes'>,
  addresses: AppStoreHostOptions['addresses'],
): NonNullable<AppStoreHostOptions['addresses']> {
  return (addresses ?? []).filter((entry) => entry.kind !== 'public' || port.modes.includes('public'));
}

/** Problems of the access choices the form can see before the server checks them. */
export function bindingProblems(template: AppTemplate, bindings: AppBindingsRequest): string[] {
  const problems: string[] = [];

  for (const endpoint of template.http) {
    const binding = bindings.http?.[endpoint.name];

    if (!binding?.enabled) continue;

    if (binding.kind === 'dns' && !binding.grantId) problems.push(endpoint.name);

    if (binding.kind === 'custom' && !(binding.fqdn ?? '').trim()) problems.push(endpoint.name);
  }

  for (const dependency of template.dependencies) {
    const binding = bindings.dependencies?.[dependency.name];

    if (binding?.mode === 'app' && !binding.installationId) problems.push(dependency.name);
  }

  for (const port of template.ports) {
    const binding = bindings.ports?.[port.name];

    if (binding?.mode === 'address' && !(binding.address ?? '').trim()) problems.push(port.name);
  }

  return problems;
}

/** Only the values the customer changed or entered (empty fields leave defaults and generated values alone). */
export function enteredValues(
  values: Record<string, string>,
  initial: Record<string, string> = {},
): Record<string, string> {
  return Object.fromEntries(
    Object.entries(values).filter(([key, value]) => value !== '' && value !== '••••••••' && value !== initial[key]),
  );
}

type LimitsTemplate = Pick<AppTemplate, 'limits'>;
type LimitsInstallation = Pick<AppInstallation, 'bindings'> | null;

/**
 * Limits in effect: the suggestions for a new installation, with its own changes for an existing one. Applications
 * installed before limits existed have none.
 */
function currentLimits(template: LimitsTemplate, installation: LimitsInstallation): Map<string, ResourceLimits> {
  return new Map(
    (template.limits ?? []).map(({ service, cpus, memoryBytes, pids }) => {
      const suggestion = { cpus, memoryBytes, pids };

      if (!installation) return [service, suggestion];

      const own = installation.bindings.limits;

      return [service, own ? (own[service] ?? suggestion) : NO_RESOURCE_LIMITS];
    }),
  );
}

export function limitRowsOf(template: LimitsTemplate, installation: LimitsInstallation = null): ResourceLimitsRow[] {
  return [...currentLimits(template, installation)].map(([service, limits]) => toLimitsRow(service, limits));
}

/** Limits to send; undefined: nothing to change (an existing application without limits stays without). */
export function limitsRequest(
  template: LimitsTemplate,
  rows: readonly ResourceLimitsRow[],
  installation: LimitsInstallation = null,
): Record<string, ResourceLimits> | undefined {
  const current = currentLimits(template, installation);
  const entries = rows.map((row): [string, ResourceLimits] => [row.name, fromLimitsRow(row, current.get(row.name))]);

  if (entries.length === 0) return undefined;

  return installation && entries.every(([name, limits]) => sameLimits(limits, current.get(name) ?? NO_RESOURCE_LIMITS))
    ? undefined
    : Object.fromEntries(entries);
}

export function limitRowsValid(rows: readonly ResourceLimitsRow[]): boolean {
  return rows.every((row) => limitsProblems(row).length === 0);
}

/** Services that run: those of a bundled dependency do not when an installed application is used. */
export function activeLimitRows(
  template: Pick<AppTemplate, 'dependencies'>,
  bindings: AppBindingsRequest,
  rows: readonly ResourceLimitsRow[],
): ResourceLimitsRow[] {
  const left = new Set(
    template.dependencies.flatMap(({ name, bundledServices }) =>
      bindings.dependencies?.[name]?.mode === 'app' ? (bundledServices ?? []) : [],
    ),
  );

  return rows.filter(({ name }) => !left.has(name));
}

/** The server without the installation that is being changed. */
export function hostWithout(
  options: AppStoreHostOptions | null,
  template: LimitsTemplate,
  installation: LimitsInstallation,
): HostResources | null {
  const host = options?.resources;

  if (!host) return null;

  const own = installation ? memoryLimitSum([...currentLimits(template, installation).values()]) : 0;

  return { memoryBytes: host.memoryBytes, limitedMemoryBytes: Math.max(0, host.limitedMemoryBytes - own) };
}

/** Bindings without fields that do not apply to the chosen kinds (the server validates the rest). */
export function cleanBindings(
  template: AppTemplate,
  bindings: AppBindingsRequest,
  rows: readonly ResourceLimitsRow[],
): AppBindingsRequest {
  const http = Object.fromEntries(
    Object.entries(bindings.http ?? {}).map(([name, binding]) => [
      name,
      binding.enabled === false
        ? { enabled: false }
        : binding.kind === 'dns'
          ? { enabled: true, kind: 'dns' as const, grantId: binding.grantId, recordName: binding.recordName ?? '' }
          : binding.kind === 'custom'
            ? { enabled: true, kind: 'custom' as const, fqdn: binding.fqdn ?? '' }
            : binding.kind === 'random'
              ? { enabled: true, kind: 'random' as const }
              : { enabled: true, kind: 'service' as const },
    ]),
  );
  const ports = Object.fromEntries(
    Object.entries(bindings.ports ?? {}).map(([name, binding]) => [
      name,
      {
        mode: binding.mode,
        ...(binding.mode !== 'private' ? { hostPort: Number(binding.hostPort) || null } : {}),
        ...(binding.mode === 'address' ? { address: binding.address ?? '' } : {}),
      },
    ]),
  );
  const limits = limitsRequest(template, rows);

  return {
    ports,
    http,
    dependencies: bindings.dependencies ?? {},
    networks: bindings.networks ?? [],
    ...(limits ? { limits } : {}),
  };
}
