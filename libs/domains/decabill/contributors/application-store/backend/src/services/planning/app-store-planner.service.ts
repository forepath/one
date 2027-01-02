import {
  COMPOSE_PROJECT_PREFIX,
  renderInstallation,
  renderSwarmInstallation,
  resolveOutputs,
  resolveValues,
  type TemplateManifest,
  type ValueContext,
  type WebRoute,
} from '@forepath/decabill/shared/util-app-store';
import { ConflictException, Injectable, Optional } from '@nestjs/common';

import { APP_STORE_ERROR_CODES, APP_STORE_MODULE_KEY } from '../../constants/application-store.constants';
import { APP_STORE_SETTINGS } from '../../constants/application-store.settings';
import type { AppInstallationBindingsDto } from '../../dto/app-installation-requests.dto';
import type { AppStoreInstallationEntity } from '../../entities/app-store-installation.entity';
import { AppStoreInstallationsRepository } from '../../repositories/app-store-installations.repository';
import { AppStoreWebEntriesRepository } from '../../repositories/app-store-web-entries.repository';
import type { AppStoreActor, AppStoreServiceContext } from '../../types/app-store-access.types';
import type { AppStoreHostOptions } from '../../types/app-store-host-options.types';
import type { AppInstallationBindings } from '../../types/app-store-installation.types';
import type {
  BindingsDraft,
  SwarmScope,
  PlanInstallationInput,
  PlannedInstallation,
} from '../../types/app-store-planning.types';
import { addDependencies, addLimits, addNetworks, checkModules } from '../../utils/app-store-bindings.utils';
import { matchPatternWithTimeout } from '../../utils/app-store-pattern.utils';
import { secureRandomString } from '../../utils/app-store-random.utils';
import { invalidValues, assertReadable } from '../../utils/app-store-values.utils';
import { AppStoreAccessService } from '../app-store-access.service';

import { AppStoreHostOptionsService } from './app-store-host-options.service';
import { AppStoreHttpBindingsService } from './app-store-http-bindings.service';
import { AppStoreLeasesService } from './app-store-leases.service';
import { AppStorePortBindingsService } from './app-store-port-bindings.service';

/**
 * Turns an install or change request into an installation plan: validates the port, HTTP, dependency and network
 * choices against the template and the other installations of the service, builds the value context (service,
 * hostnames, dependency outputs), resolves every value and renders the compose file and `.env`.
 */
@Injectable()
export class AppStorePlannerService {
  constructor(
    private readonly installations: AppStoreInstallationsRepository,
    private readonly access: AppStoreAccessService,
    private readonly hostOptions: AppStoreHostOptionsService,
    private readonly ports: AppStorePortBindingsService,
    private readonly endpoints: AppStoreHttpBindingsService,
    private readonly leases: AppStoreLeasesService,
    @Optional() private readonly webEntries?: AppStoreWebEntriesRepository,
  ) {}

  projectName(name: string): string {
    return `${COMPOSE_PROJECT_PREFIX}${name}`;
  }

  /** Validated bindings from a request (`current` keeps choices the request leaves out). */
  async buildBindings(
    manifest: TemplateManifest,
    request: AppInstallationBindingsDto,
    service: AppStoreServiceContext | null,
    actor: AppStoreActor,
    current?: { installationId: string; bindings: AppInstallationBindings },
    role: 'app' | 'ingress' = 'app',
    /** Installation that random web addresses are leased for (left out: preview, nothing is leased). */
    options: { leaseFor?: string; composeYaml?: string; swarm?: SwarmScope } = {},
  ): Promise<AppInstallationBindings> {
    const { swarm } = options;
    const notItself = ({ id }: { id: string }): boolean => id !== current?.installationId;
    const others = (
      swarm ? swarm.installations : service ? await this.installations.listByItem(service.item.id) : []
    ).filter(notItself);
    const webOthers = [...others, ...(service ? await this.webNeighbours(service.item.id, swarm?.swarmId) : [])].filter(
      notItself,
    );
    const modules = swarm?.modules ??
      service?.modules ?? { dnsManager: false, networkManager: false, interconnect: false };
    const bindings: AppInstallationBindings = { ports: {}, http: {}, dependencies: {}, networks: [] };
    const issues: Array<{ key: string; message: string }> = [];
    // Read from the server once, only when a request brings an address or network the installation does not use yet.
    let hostOptions: Promise<AppStoreHostOptions> | null = null;
    const draft: BindingsDraft = {
      manifest,
      request,
      service,
      actor,
      current,
      role,
      leaseFor: options.leaseFor,
      composeYaml: options.composeYaml ?? '',
      swarm,
      others,
      webOthers,
      modules,
      host: () => (hostOptions ??= this.hostOptions.load(service!)),
      bindings,
      issues,
    };

    await this.ports.addPorts(draft);

    const toLease = await this.endpoints.addEndpoints(draft);

    addDependencies(draft);
    await addNetworks(draft);
    addLimits(draft);
    checkModules(draft);

    if (issues.length > 0)
      throw invalidValues(issues.map((issue) => `${issue.key}: ${issue.message}`).join('; '), issues);

    for (const name of toLease) {
      bindings.http[name] = {
        enabled: true,
        kind: 'random',
        fqdn: await this.leases.lease(service!.item.id, options.leaseFor!),
      };
    }

    return bindings;
  }

  /** Value context of an installation (dependency outputs read from their installations). */
  async buildContext(
    input: Pick<PlanInstallationInput, 'installation' | 'manifest' | 'bindings' | 'service' | 'swarm'>,
  ): Promise<ValueContext> {
    const { installation, bindings, service } = input;
    const dependencies: ValueContext['dependencies'] = {};

    for (const [name, binding] of Object.entries(bindings.dependencies)) {
      if (binding.mode !== 'app' || !binding.installationId) {
        dependencies[name] = { mode: 'bundled' };
        continue;
      }

      const target = await this.sibling(input, binding.installationId);

      if (!target) {
        throw new ConflictException({
          statusCode: 409,
          error: 'Conflict',
          code: APP_STORE_ERROR_CODES.dependencyInUse,
          message: `The installation for ${name} no longer exists`,
        });
      }

      dependencies[name] = {
        mode: 'app',
        outputs: Object.fromEntries(
          (Array.isArray(target.outputs) ? target.outputs : []).map((output) => [output.key, output.value]),
        ),
      };
    }

    return {
      install: { id: installation.id, name: installation.name, project: installation.project },
      service: {
        fqdn: (service && (await this.access.serviceFqdn(service.item))) ?? '',
        hostname: service?.item.hostname ?? '',
        ipv4: service ? this.access.publicIpv4(service.item) : '',
        ipv6: '',
      },
      http: Object.fromEntries(
        Object.entries(bindings.http).flatMap(([name, entry]) => (entry.enabled ? [[name, { fqdn: entry.fqdn }]] : [])),
      ),
      ports: bindings.ports,
      dependencies,
      platform: { acmeEmail: APP_STORE_SETTINGS.values.acmeEmail },
    };
  }

  /** Resolves the values and renders the files (throws 400 with the value problems). */
  async plan(input: PlanInstallationInput): Promise<PlannedInstallation> {
    const context = await this.buildContext(input);
    const resolved = resolveValues({
      manifest: input.manifest,
      context,
      userValues: input.userValues,
      previous: input.previous ?? undefined,
      regenerate: new Set(input.regenerate ?? []),
      random: secureRandomString,
      matchPattern: matchPatternWithTimeout,
    });

    if (resolved.issues.length > 0) {
      throw invalidValues(resolved.issues.map((issue) => `${issue.key} ${issue.message}`).join('; '), resolved.issues);
    }

    const dependencyNetworks: Record<string, string> = {};

    for (const [name, binding] of Object.entries(input.bindings.dependencies)) {
      if (binding.mode === 'app' && binding.installationId) {
        const target = await this.sibling(input, binding.installationId);

        if (target) dependencyNetworks[name] = `${target.project}_default`;
      }
    }

    let rendered: { composeYaml: string; env: string; routes?: WebRoute[] };

    try {
      const common = {
        manifest: input.manifest,
        composeYaml: input.composeYaml,
        values: resolved.values,
        context,
        owner: input.owner,
        attachNetworks: input.bindings.networks,
        dependencyNetworks,
        limits: input.bindings.limits,
      };

      rendered = input.swarm
        ? renderSwarmInstallation(common)
        : renderInstallation({ ...common, role: input.installation.role });
    } catch (error) {
      throw invalidValues((error as Error).message);
    }

    if (input.swarm) assertReadable(rendered.env, resolved.values);

    return {
      values: Object.fromEntries(resolved.values),
      outputs: resolveOutputs(input.manifest, context, resolved.values),
      composeYaml: rendered.composeYaml,
      env: rendered.env,
      context,
      routes: rendered.routes ?? [],
    };
  }

  /** Owner of the store's compose projects, DNS records and firewall rules. */
  owner(installationId: string): { module: string; ref: string } {
    return { module: APP_STORE_MODULE_KEY, ref: installationId };
  }

  /**
   * Installations whose web addresses lead to the same server as those of its own: of the swarm it is the entry of, or
   * (for a swarm) of the server itself.
   */
  private async webNeighbours(itemId: string, ownSwarmId?: string): Promise<AppStoreInstallationEntity[]> {
    const swarmIds = ((await this.webEntries?.listByServer(itemId)) ?? [])
      .map(({ swarmId }) => swarmId)
      .filter((swarmId) => swarmId !== ownSwarmId);

    return [
      ...(ownSwarmId ? await this.installations.listByItem(itemId) : []),
      ...(swarmIds.length > 0 ? await this.installations.listBySwarms(swarmIds) : []),
    ];
  }

  /** Installation beside the given one: on the same server or in the same swarm. */
  private async sibling(
    { service, swarm }: Pick<PlanInstallationInput, 'service' | 'swarm'>,
    installationId: string,
  ): Promise<AppStoreInstallationEntity | null> {
    if (swarm) return swarm.installations.find(({ id }) => id === installationId) ?? null;

    return service ? await this.installations.findByItemAndId(service.item.id, installationId) : null;
  }
}
