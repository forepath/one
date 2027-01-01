import { stringify } from 'yaml';

import { APP_STORE_LIMITS, DOCKER_NETWORK_NAME_PATTERN, OWNER_LABEL, OWNER_REF_LABEL } from './constants';
import { formatEnvFile } from './env-file';
import { parseYamlDocument } from './manifest';
import {
  assertHostNames,
  dropProvidedDependencies,
  dropReservedNetworks,
  joinNetwork,
  labelsOf,
  type Mapping,
  mapping,
  networksOf,
  type RenderInput,
  type RenderResult,
} from './render';
import { applyLimits, effectiveLimits, parseComposeSize, suggestedLimits } from './resources';
import { oneTimeServices, parseTmpfs } from './swarm';
import { swarmWebNetworkName, type WebRoute, webRouteHost } from './web-gateway';

/**
 * Renders the stack of an installation in a swarm. Translated, because `docker stack deploy` refuses it or loses it:
 *
 * - `restart` becomes `deploy.restart_policy`, one-time services (`restart: "no"`) become jobs
 * - `depends_on` goes: a swarm has no start order
 * - short `tmpfs` and `shm_size` become tmpfs mounts
 * - HTTP services join a network the installation shares with its web gateway and nobody else; the routes are returned,
 *   not written as labels. Not in a detached stack: its web addresses are the customer's own business
 * - ports are published on every server of the swarm (routing mesh)
 *
 * `security_opt: no-new-privileges` and inline `configs` stay in the file: Docker has a place for both, but not in a
 * stack file. The part that deploys the stack has to carry them over.
 */

/** Pause between two starts of a service (a database it needs may take a while). */
const RESTART_DELAY = '5s';
/** Key of the network to the web gateway. */
const WEB_NETWORK = 'decabill-web';

export type SwarmRenderInput = Omit<RenderInput, 'role'>;

export interface SwarmRenderResult extends RenderResult {
  /** Web addresses of the installation, for its gateway on the entry server. */
  routes: WebRoute[];
}

function restartPolicy(restart: unknown): Mapping {
  const match = /^on-failure(?::(\d+))?$/.exec(String(restart));

  if (!match) return { condition: 'any', delay: RESTART_DELAY };

  return {
    condition: 'on-failure',
    delay: RESTART_DELAY,
    ...(match[1] ? { max_attempts: Number(match[1]) } : {}),
  };
}

function translateService(service: Mapping, once: boolean): void {
  const deploy = { ...mapping(service['deploy']) };

  if (once) {
    deploy['mode'] ??= 'replicated-job';
    deploy['restart_policy'] ??= { condition: 'on-failure', delay: RESTART_DELAY };
  } else {
    deploy['restart_policy'] ??= restartPolicy(service['restart']);
  }

  service['deploy'] = deploy;
  delete service['restart'];
  delete service['depends_on'];

  const mounts: Mapping[] = [];
  const tmpfs = service['tmpfs'];

  for (const entry of Array.isArray(tmpfs) ? tmpfs : tmpfs === undefined ? [] : [tmpfs]) {
    const parsed = parseTmpfs(entry);

    if (!parsed) throw new Error(`tmpfs ${String(entry)} cannot be used in a swarm`);

    mounts.push({ type: 'tmpfs', target: parsed.target, ...(parsed.size ? { tmpfs: { size: parsed.size } } : {}) });
  }

  if (service['shm_size'] !== undefined) {
    const size = parseComposeSize(service['shm_size']);

    if (size === null) throw new Error('shm_size cannot be read');

    mounts.push({ type: 'tmpfs', target: '/dev/shm', tmpfs: { size } });
  }

  delete service['tmpfs'];
  delete service['shm_size'];

  if (mounts.length > 0) {
    service['volumes'] = [...(Array.isArray(service['volumes']) ? service['volumes'] : []), ...mounts];
  }

  for (const key of Object.keys(service)) if (key.startsWith('x-')) delete service[key];
}

export function renderSwarmInstallation(input: SwarmRenderInput): SwarmRenderResult {
  const { manifest, context } = input;
  const compose = mapping(
    structuredClone(parseYamlDocument(input.composeYaml, 'compose.yaml', APP_STORE_LIMITS.composeBytes)),
  );
  const services = mapping(compose['services']);
  const volumes = mapping(compose['volumes']);
  const networks = mapping(compose['networks']);
  const project = context.install.project;
  const once = oneTimeServices(services);
  const ownerLabels: Mapping = input.owner
    ? { [OWNER_LABEL]: input.owner.module, [OWNER_REF_LABEL]: input.owner.ref }
    : {};

  dropProvidedDependencies(manifest, context, services, volumes);
  dropReservedNetworks(services, networks);
  assertHostNames(services);

  for (const [name, raw] of Object.entries(services)) {
    const service = mapping(raw);

    services[name] = service;
    translateService(service, once.has(name));

    const current = mapping(networksOf(service)['default'])['aliases'];
    const aliases = new Set([...(Array.isArray(current) ? current : []), `${project}-${name}`]);

    joinNetwork(service, 'default', { aliases: [...aliases] });

    if (input.owner) {
      const deploy = mapping(service['deploy']);

      service['labels'] = { ...labelsOf(service), ...ownerLabels };
      service['deploy'] = { ...deploy, labels: { ...labelsOf(deploy), ...ownerLabels } };
    }
  }

  for (const { service, ...limits } of effectiveLimits(suggestedLimits(input.composeYaml), input.limits)) {
    if (services[service]) applyLimits(mapping(services[service]), limits);
  }

  for (const port of manifest.ports) {
    const service = services[port.service] ? mapping(services[port.service]) : null;
    const state = context.ports[port.name];

    if (!service || !state || state.mode === 'private' || state.hostPort === null) continue;

    if (state.mode !== 'public') throw new Error(`Port ${port.name}: ${state.mode} does not exist in a swarm`);

    const first = state.hostPort;

    service['ports'] = [
      ...(Array.isArray(service['ports']) ? service['ports'] : []),
      ...Array.from({ length: port.count ?? 1 }, (_, index) => ({
        target: port.target + index,
        published: first + index,
        protocol: port.protocol,
        mode: 'ingress',
      })),
    ];
  }

  const routes: WebRoute[] = [];

  for (const endpoint of manifest.http) {
    const service = services[endpoint.service] ? mapping(services[endpoint.service]) : null;
    const state = context.http[endpoint.name];

    if (!service || !state || !input.owner) continue;

    const host = webRouteHost(context.install.id, endpoint.name);
    const { aliases } = mapping(networksOf(service)[WEB_NETWORK]);

    routes.push({
      name: endpoint.name,
      fqdn: state.fqdn,
      ...(endpoint.pathPrefix ? { pathPrefix: endpoint.pathPrefix } : {}),
      host,
      port: endpoint.port,
    });
    joinNetwork(service, WEB_NETWORK, { aliases: [...(Array.isArray(aliases) ? aliases : []), host] });
    networks[WEB_NETWORK] = { external: true, name: swarmWebNetworkName(context.install.id) };
  }

  const join = (key: string, network: string, names: string[]) => {
    if (!DOCKER_NETWORK_NAME_PATTERN.test(network)) throw new Error(`Invalid network ${network}`);

    networks[key] = { external: true, name: network };

    for (const name of names) joinNetwork(mapping(services[name]), key);
  };

  for (const [dependency, network] of Object.entries(input.dependencyNetworks)) {
    join(`dep-${dependency}`, network, Object.keys(services));
  }

  if (input.attachNetworks.length > 0 && !manifest.networks.attachExternal) {
    throw new Error('This application cannot join other networks');
  }

  const attachTo = (manifest.networks.services ?? Object.keys(services)).filter((name) => services[name]);

  input.attachNetworks.forEach((network, index) => join(`ext-${index + 1}`, network, attachTo));

  if (input.owner) {
    networks['default'] = mapping(networks['default']);

    for (const [section, entries] of [
      ['volumes', volumes],
      ['networks', networks],
    ] as const) {
      for (const [name, raw] of Object.entries(entries)) {
        const entry = mapping(raw);

        if (section === 'networks' && entry['external'] === true) continue;

        entries[name] = { ...entry, labels: { ...labelsOf(entry), ...ownerLabels } };
      }
    }
  }

  for (const key of Object.keys(compose)) if (key.startsWith('x-')) delete compose[key];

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
    routes,
  };
}
