import {
  type AppServiceLimits,
  limitOverrides,
  limitsProblem,
  NO_LIMITS,
  type PortMode,
  satisfiesRange,
  suggestedLimits,
} from '@forepath/decabill/shared/util-app-store';

import type { BindingsDraft } from '../types/app-store-planning.types';

/** A swarm publishes a port on every server or not at all; every port can stay private. */
export function swarmPortModes(modes: readonly PortMode[]): PortMode[] {
  return modes.includes('public') ? ['private', 'public'] : ['private'];
}

/** Applications that take the place of a bundled service. */
export function addDependencies({ manifest, request, current, swarm, others, bindings, issues }: BindingsDraft): void {
  for (const dependency of manifest.dependencies) {
    const requested = request.dependencies?.[dependency.name] ?? current?.bindings.dependencies[dependency.name];
    const mode = requested?.mode ?? dependency.default;

    if (mode === 'bundled') {
      if (!dependency.bundled) {
        issues.push({ key: `dependencies.${dependency.name}`, message: 'choose an installed application' });
        continue;
      }

      bindings.dependencies[dependency.name] = { mode: 'bundled' };
      continue;
    }

    const target = others.find((other) => other.id === requested?.installationId);

    if (
      !target ||
      target.app !== dependency.app ||
      (dependency.version && !satisfiesRange(target.version, dependency.version)) ||
      ['failed', 'removing', 'queued', 'installing', 'waiting'].includes(target.status)
    ) {
      issues.push({
        key: `dependencies.${dependency.name}`,
        message: `choose a running ${dependency.app} installation${dependency.version ? ` (${dependency.version})` : ''} of this ${swarm ? 'swarm' : 'service'}`,
      });
      continue;
    }

    bindings.dependencies[dependency.name] = { mode: 'app', installationId: target.id };
  }
}

/** Networks the application joins besides its own. */
export async function addNetworks({
  manifest,
  request,
  current,
  swarm,
  host,
  bindings,
  issues,
}: BindingsDraft): Promise<void> {
  const networks = request.networks ?? current?.bindings.networks ?? [];

  if (networks.length > 0 && !manifest.networks.attachExternal) {
    issues.push({ key: 'networks', message: 'this application cannot join other networks' });
  } else {
    const added = [...new Set(networks)].filter((name) => !(current?.bindings.networks ?? []).includes(name));
    const joinable = added.length === 0 ? [] : swarm ? [{ name: swarm.sharedNetwork }] : (await host()).networks;

    if (!joinable) {
      issues.push({
        key: 'networks',
        message: 'the networks of the server could not be read (Containers add-on); try again later',
      });
    } else {
      const unknown = added.filter((name) => !joinable.some((network) => network.name === name));

      if (unknown.length > 0) {
        issues.push({
          key: 'networks',
          message: `${unknown.join(', ')}: not a network of the ${swarm ? 'swarm' : 'server'} that applications can join`,
        });
      } else {
        bindings.networks = [...new Set(networks)];
      }
    }
  }
}

/** An installation without any limits (older than the feature) keeps running without until it gets some. */
export function addLimits({ request, current, composeYaml, bindings, issues }: BindingsDraft): void {
  if (request.limits) {
    const chosen: Record<string, AppServiceLimits> = {};

    for (const suggestion of suggestedLimits(composeYaml)) {
      const requested = Object.hasOwn(request.limits, suggestion.service)
        ? request.limits[suggestion.service]
        : undefined;

      if (!requested) {
        const kept = current ? current.bindings.limits?.[suggestion.service] : undefined;

        chosen[suggestion.service] = kept ?? (current && !current.bindings.limits ? NO_LIMITS : suggestion);
        continue;
      }

      const limits = {
        cpus: requested.cpus ?? null,
        memoryBytes: requested.memoryBytes ?? null,
        pids: requested.pids ?? null,
      };
      const problem = limitsProblem(limits);

      if (problem) issues.push({ key: `limits.${suggestion.service}`, message: problem });
      else chosen[suggestion.service] = limits;
    }

    bindings.limits = limitOverrides(suggestedLimits(composeYaml), chosen);
  } else if (!current) {
    bindings.limits = {};
  } else if (current.bindings.limits) {
    bindings.limits = current.bindings.limits;
  }
}

/** Add-ons the application cannot do without. */
export function checkModules({ manifest, modules, swarm, issues }: BindingsDraft): void {
  if (manifest.requires.modules.includes('dns-manager') && !modules.dnsManager) {
    issues.push({
      key: 'modules',
      message: `this application needs the DNS add-on on the ${swarm ? 'server with the web addresses' : 'service'}`,
    });
  }

  if (manifest.requires.modules.includes('network-manager') && !modules.networkManager) {
    issues.push({
      key: 'modules',
      message: `this application needs the Network add-on on ${swarm ? 'every server of the swarm' : 'the service'}`,
    });
  }

  if (manifest.requires.modules.includes('interconnect') && !modules.interconnect) {
    issues.push({
      key: 'modules',
      message: `this application needs Interconnect on ${swarm ? 'every server of the swarm' : 'the service'}`,
    });
  }
}
