import type {
  AppBindingsRequest,
  AppEnvField,
  AppInstallation,
  AppStoreHostOptions,
  AppStoreServiceOverview,
  AppTemplate,
} from '../application-store.types';

/** Fields of the store form (`always`) and the folded advanced part (`advanced`), conditional fields resolved. */
export function visibleEnvFields(
  template: AppTemplate,
  values: Record<string, string>,
): {
  store: AppEnvField[];
  advanced: AppEnvField[];
} {
  const active = (field: AppEnvField) => {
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

/** `5060` or `10000-10099`. */
export function portNumbers(port: Pick<AppTemplate['ports'][number], 'target' | 'count'>, first = port.target): string {
  return port.count > 1 ? `${first}-${first + port.count - 1}` : String(first);
}

/** Default bindings of a template (what the server would choose), editable in the form. */
export function defaultBindings(template: AppTemplate, overview: AppStoreServiceOverview | null): AppBindingsRequest {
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
