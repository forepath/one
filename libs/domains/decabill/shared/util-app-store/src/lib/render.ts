import { scryptSync } from 'node:crypto';

import { stringify } from 'yaml';

import {
  APP_STORE_LIMITS,
  CONFIGS_LABEL,
  DOCKER_NETWORK_NAME_PATTERN,
  INGRESS_NETWORK_NAME,
  OWNER_LABEL,
  OWNER_REF_LABEL,
} from './constants';
import { formatEnvFile } from './env-file';
import { parseYamlDocument, type TemplateManifest } from './manifest';
import type { ValueContext } from './values';

/**
 * Renders the compose file of an installation from the template's compose file: the template's services stay as
 * they are; Decabill only edits the YAML tree (never text), so values can never inject structure:
 *
 * - bundled dependencies satisfied by another installation are removed (services, volumes, `depends_on`)
 * - every service joins the project network with the stable alias `<project>-<service>` (`${host.<service>}`)
 * - ports are published as chosen (`private`: not at all, `localhost`, one `address`, `public`)
 * - HTTP endpoints get Traefik labels and join the shared ingress network
 * - dependency installations and customer-chosen networks are joined as external networks
 * - owner labels mark services, volumes and networks (managed projects; detached renders have none)
 * - services that mount config files carry a fingerprint of them (managed projects): Docker Compose does not notice
 *   changed inline configs, the label makes it recreate exactly these containers
 *
 * Values stay in the `.env` file; the compose file references them through Docker's own `${KEY}` interpolation.
 */

export interface RenderInput {
  manifest: TemplateManifest;
  composeYaml: string;
  values: ReadonlyArray<readonly [string, string]>;
  context: ValueContext;
  /** Owner of a managed installation; null renders a detached project (no owner labels). */
  owner: { module: string; ref: string } | null;
  /** Role of the app: the ingress gets the fixed shared network name. */
  role: 'app' | 'ingress';
  /** Existing Docker networks the customer attaches the services to. */
  attachNetworks: readonly string[];
  /** Network of the installation that satisfies each dependency in `app` mode (`<project>_default`). */
  dependencyNetworks: Readonly<Record<string, string>>;
}

export interface RenderResult {
  composeYaml: string;
  env: string;
}

type Mapping = Record<string, unknown>;

/** Hostnames of HTTP endpoints (they end up in Traefik rules: nothing but labels and dots). */
const HOSTNAME_PATTERN = /^(?=.{1,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z][a-z0-9-]{0,62}$/;

function mapping(value: unknown): Mapping {
  return value && typeof value === 'object' && !Array.isArray(value) ? (value as Mapping) : {};
}

/** Labels as a mapping (compose allows a list of `key=value`). */
function labelsOf(service: Mapping): Mapping {
  const labels = service['labels'];

  if (Array.isArray(labels)) {
    const result: Mapping = {};

    for (const entry of labels) {
      if (typeof entry !== 'string') continue;

      const [key = '', ...rest] = entry.split('=');

      result[key] = rest.join('=');
    }

    return result;
  }

  return { ...mapping(labels) };
}

/** Service networks as a mapping (compose allows a list of names). */
function networksOf(service: Mapping): Mapping {
  const networks = service['networks'];

  if (Array.isArray(networks)) {
    return Object.fromEntries(networks.filter((name) => typeof name === 'string').map((name) => [name, null]));
  }

  return { ...mapping(networks) };
}

function joinNetwork(service: Mapping, network: string, extra: Mapping = {}): void {
  const networks = networksOf(service);
  const current = mapping(networks[network]);

  networks[network] = { ...current, ...extra };
  service['networks'] = networks;
}

function hostIp(mode: string, address: string): string | undefined {
  if (mode === 'localhost') return '127.0.0.1';

  if (mode === 'address') return address;

  return undefined;
}

/**
 * Fingerprint of the config files a service mounts, with the values they reference. The values may be passwords and
 * labels are readable to everyone who sees the container: a slow, salted hash keeps them from being guessed.
 */
function configsFingerprint(
  service: Mapping,
  configs: Mapping,
  values: ReadonlyMap<string, string>,
  salt: string,
): string | null {
  const mounted = (Array.isArray(service['configs']) ? service['configs'] : [])
    .map((entry) => (typeof entry === 'string' ? entry : String(mapping(entry)['source'] ?? '')))
    .filter((name) => configs[name] !== undefined)
    .sort();

  if (mounted.length === 0) return null;

  const definitions = JSON.stringify(mounted.map((name) => [name, configs[name]]));
  const keys = [...new Set([...definitions.matchAll(/\$\{([A-Z][A-Z0-9_]*)/g)].map((match) => match[1]))].sort();
  const input = JSON.stringify([definitions, keys.map((key) => [key, values.get(key) ?? null])]);

  return scryptSync(input, salt, 16).toString('hex');
}

export function renderInstallation(input: RenderInput): RenderResult {
  const { manifest, context } = input;
  const compose = mapping(
    structuredClone(parseYamlDocument(input.composeYaml, 'compose.yaml', APP_STORE_LIMITS.composeBytes)),
  );
  const services = mapping(compose['services']);
  const volumes = mapping(compose['volumes']);
  const networks = mapping(compose['networks']);
  const configs = mapping(compose['configs']);
  const values = new Map(input.values);
  const project = context.install.project;
  // Dependencies satisfied by another installation: drop the bundled services and volumes.
  const removed = new Set<string>();

  for (const dependency of manifest.dependencies) {
    if (context.dependencies[dependency.name]?.mode !== 'app' || !dependency.bundled) continue;

    for (const service of dependency.bundled.services) {
      delete services[service];
      removed.add(service);
    }

    for (const volume of dependency.bundled.volumes) delete volumes[volume];
  }

  for (const raw of Object.values(services)) {
    const service = mapping(raw);
    const dependsOn = service['depends_on'];

    if (Array.isArray(dependsOn)) {
      service['depends_on'] = dependsOn.filter((name) => !removed.has(String(name)));
    } else if (dependsOn && typeof dependsOn === 'object') {
      service['depends_on'] = Object.fromEntries(
        Object.entries(dependsOn as Mapping).filter(([name]) => !removed.has(name)),
      );
    }

    if (Array.isArray(service['depends_on']) && service['depends_on'].length === 0) delete service['depends_on'];

    if (
      service['depends_on'] &&
      !Array.isArray(service['depends_on']) &&
      Object.keys(mapping(service['depends_on'])).length === 0
    ) {
      delete service['depends_on'];
    }
  }

  const ownerLabels: Mapping = input.owner
    ? { [OWNER_LABEL]: input.owner.module, [OWNER_REF_LABEL]: input.owner.ref }
    : {};
  const sharesNetwork = (service: Mapping) => !String(service['network_mode'] ?? '').startsWith('service:');

  // Project network with stable aliases, owner labels.
  for (const [name, raw] of Object.entries(services)) {
    const service = mapping(raw);

    services[name] = service;

    if (sharesNetwork(service)) {
      const defaultNetwork = mapping(networksOf(service)['default']);
      const aliases = Array.isArray(defaultNetwork['aliases']) ? [...defaultNetwork['aliases']] : [];

      if (!aliases.includes(`${project}-${name}`)) aliases.push(`${project}-${name}`);

      joinNetwork(service, 'default', { aliases });
    }

    if (input.owner) {
      const fingerprint = configsFingerprint(service, configs, values, input.owner.ref);

      service['labels'] = {
        ...labelsOf(service),
        ...ownerLabels,
        ...(fingerprint ? { [CONFIGS_LABEL]: fingerprint } : {}),
      };
    }
  }

  // Ports.
  for (const port of manifest.ports) {
    const service = services[port.service] ? mapping(services[port.service]) : null;
    const state = context.ports[port.name];

    if (!service || !state || state.mode === 'private' || state.hostPort === null) continue;

    const ip = hostIp(state.mode, state.address);
    // Compose's long form has no container port ranges: one entry per port.
    const entries: Mapping[] = Array.from({ length: port.count ?? 1 }, (_, index) => ({
      target: port.target + index,
      published: String((state.hostPort ?? 0) + index),
      protocol: port.protocol,
      ...(ip ? { host_ip: ip } : {}),
    }));

    service['ports'] = [...(Array.isArray(service['ports']) ? service['ports'] : []), ...entries];
  }

  // HTTP endpoints through the shared ingress.
  let usesIngress = false;

  for (const endpoint of manifest.http) {
    const service = services[endpoint.service] ? mapping(services[endpoint.service]) : null;
    const state = context.http[endpoint.name];

    if (!service || !state) continue;

    if (!HOSTNAME_PATTERN.test(state.fqdn)) throw new Error(`Invalid hostname ${state.fqdn}`);

    const router = `${project}-${endpoint.name}`;
    const rule = endpoint.pathPrefix
      ? `Host(\`${state.fqdn}\`) && PathPrefix(\`${endpoint.pathPrefix}\`)`
      : `Host(\`${state.fqdn}\`)`;

    service['labels'] = {
      ...labelsOf(service),
      'traefik.enable': 'true',
      'traefik.docker.network': INGRESS_NETWORK_NAME,
      [`traefik.http.routers.${router}.rule`]: rule,
      [`traefik.http.routers.${router}.entrypoints`]: 'websecure',
      [`traefik.http.routers.${router}.tls`]: 'true',
      [`traefik.http.routers.${router}.tls.certresolver`]: 'letsencrypt',
      [`traefik.http.routers.${router}.service`]: router,
      [`traefik.http.services.${router}.loadbalancer.server.port`]: String(endpoint.port),
    };
    joinNetwork(service, 'decabill-ingress');
    usesIngress = true;
  }

  if (usesIngress && input.role !== 'ingress') {
    networks['decabill-ingress'] = { external: true, name: INGRESS_NETWORK_NAME };
  }

  if (input.role === 'ingress') {
    // The ingress template declares an `ingress` network; it becomes the shared one HTTP apps join.
    networks['ingress'] = { ...mapping(networks['ingress']), name: INGRESS_NETWORK_NAME };
  }

  // Dependency installations and customer-chosen networks.
  const attachTo = (manifest.networks.services ?? Object.keys(services)).filter((name) => services[name]);

  Object.entries(input.dependencyNetworks).forEach(([dependency, network]) => {
    if (!DOCKER_NETWORK_NAME_PATTERN.test(network)) throw new Error(`Invalid dependency network ${network}`);

    const key = `dep-${dependency}`;

    networks[key] = { external: true, name: network };

    for (const name of Object.keys(services)) {
      const service = mapping(services[name]);

      if (sharesNetwork(service)) joinNetwork(service, key);
    }
  });

  if (input.attachNetworks.length > 0 && !manifest.networks.attachExternal) {
    throw new Error('This application cannot join other networks');
  }

  input.attachNetworks.forEach((network, index) => {
    if (!DOCKER_NETWORK_NAME_PATTERN.test(network)) throw new Error(`Invalid network ${network}`);

    const key = `ext-${index + 1}`;

    networks[key] = { external: true, name: network };

    for (const name of attachTo) {
      const service = mapping(services[name]);

      if (sharesNetwork(service)) joinNetwork(service, key);
    }
  });

  // Owner labels on the project's own volumes and networks (external ones belong to others).
  if (input.owner) {
    for (const [name, raw] of Object.entries(volumes)) {
      const volume = mapping(raw);

      volumes[name] = { ...volume, labels: { ...mapping(volume['labels']), ...ownerLabels } };
    }

    networks['default'] = {
      ...mapping(networks['default']),
      labels: { ...mapping(mapping(networks['default'])['labels']), ...ownerLabels },
    };

    for (const [name, raw] of Object.entries(networks)) {
      const network = mapping(raw);

      if (network['external'] === true || name === 'default') continue;

      networks[name] = { ...network, labels: { ...mapping(network['labels']), ...ownerLabels } };
    }
  }

  compose['services'] = services;

  if (Object.keys(volumes).length > 0) compose['volumes'] = volumes;
  else delete compose['volumes'];

  if (Object.keys(networks).length > 0) compose['networks'] = networks;

  const header = input.owner
    ? `# Managed by the Decabill Application Store (${manifest.name} ${manifest.version}).\n# Change it in the store: edits here are replaced on the next deployment.\n`
    : `# Created from the Decabill Application Store template ${manifest.name} ${manifest.version}.\n`;

  return {
    composeYaml: header + stringify(compose, { aliasDuplicateObjects: false, lineWidth: 0 }),
    env: formatEnvFile(input.values),
  };
}
