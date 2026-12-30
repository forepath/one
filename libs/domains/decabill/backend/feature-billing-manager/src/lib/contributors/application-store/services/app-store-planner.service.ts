import { randomInt } from 'node:crypto';
import { isIP } from 'node:net';

import {
  COMPOSE_PROJECT_PREFIX,
  portRange,
  portsOverlap,
  type RandomStringSource,
  renderInstallation,
  resolveOutputs,
  resolveValues,
  satisfiesRange,
  type TemplateManifest,
  type ValueContext,
} from '@forepath/decabill/shared/util-app-store';
import { BadRequestException, ConflictException, Injectable, Optional } from '@nestjs/common';

import { LeasedHostnameDnsService } from '../../../dns/services/leased-hostname-dns.service';
import { HostnameReservationService } from '../../../services/hostname-reservation.service';
import { DnsManagerModuleApi } from '../../dns-manager/services/dns-manager-module-api.service';
import {
  findHostPortClaim,
  hostPortClaimsOfOthers,
} from '../../network-manager/utils/network-manager-port-claims.utils';
import { APP_STORE_ERROR_CODES, APP_STORE_MODULE_KEY } from '../constants/application-store.constants';
import { appStoreAcmeEmail } from '../constants/application-store.settings';
import type { AppInstallationBindingsDto } from '../dto/application-store.dto';
import type { AppInstallationBindings, AppStoreInstallationEntity } from '../entities/app-store-installation.entity';
import { AppStoreInstallationsRepository } from '../repositories/app-store-installations.repository';
import { addressKindAllowed } from '../utils/app-store-host-options.utils';
import { matchPatternWithTimeout } from '../utils/app-store-pattern.utils';

import { AppStoreAccessService, type AppStoreActor, type AppStoreServiceContext } from './app-store-access.service';
import { type AppStoreHostOptions, AppStoreHostOptionsService } from './app-store-host-options.service';

const CHARSETS: Record<Parameters<RandomStringSource>[1], string> = {
  alnum: 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789',
  hex: '0123456789abcdef',
  base64url: 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_',
  safe: 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_.~+=@%',
};

/** Cryptographically random strings (uniform: `randomInt`, no modulo bias). */
export const secureRandomString: RandomStringSource = (length, charset) => {
  const alphabet = CHARSETS[charset];
  let value = '';

  for (let index = 0; index < length; index += 1) value += alphabet[randomInt(alphabet.length)];

  return value;
};

/** Record names inside a DNS grant: `@` (the grant root) or one or more labels. */
const RECORD_NAME_PATTERN =
  /^(@|(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?){0,3})$/;
const HOSTNAME_PATTERN = /^(?=.{1,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z][a-z0-9-]{0,62}$/;

export interface PlanInstallationInput {
  installation: Pick<AppStoreInstallationEntity, 'id' | 'name' | 'project' | 'role'>;
  manifest: TemplateManifest;
  composeYaml: string;
  bindings: AppInstallationBindings;
  userValues: Record<string, string>;
  previous?: Record<string, string> | null;
  regenerate?: string[];
  service: AppStoreServiceContext;
  /** Null renders a detached project (advanced mode: no owner labels). */
  owner: { module: string; ref: string } | null;
}

export interface PlannedInstallation {
  values: Record<string, string>;
  outputs: Array<{ key: string; value: string; secret: boolean }>;
  composeYaml: string;
  env: string;
  context: ValueContext;
}

function invalid(message: string, issues: Array<{ key: string; message: string }> = []): BadRequestException {
  return new BadRequestException({
    statusCode: 400,
    error: 'Bad Request',
    code: APP_STORE_ERROR_CODES.invalidValues,
    message,
    issues,
  });
}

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
    @Optional() private readonly dnsApi?: DnsManagerModuleApi,
    @Optional() private readonly hostnames?: HostnameReservationService,
    @Optional() private readonly leasedDns?: LeasedHostnameDnsService,
  ) {}

  projectName(name: string): string {
    return `${COMPOSE_PROJECT_PREFIX}${name}`;
  }

  /** Validated bindings from a request (`current` keeps choices the request leaves out). */
  async buildBindings(
    manifest: TemplateManifest,
    request: AppInstallationBindingsDto,
    service: AppStoreServiceContext,
    actor: AppStoreActor,
    current?: { installationId: string; bindings: AppInstallationBindings },
    role: 'app' | 'ingress' = 'app',
    /** Installation that random web addresses are leased for (left out: preview, nothing is leased). */
    options: { leaseFor?: string } = {},
  ): Promise<AppInstallationBindings> {
    const others = (await this.installations.findByItem(service.item.id)).filter(
      (installation) => installation.id !== current?.installationId,
    );
    const bindings: AppInstallationBindings = { ports: {}, http: {}, dependencies: {}, networks: [] };
    const issues: Array<{ key: string; message: string }> = [];
    // Read from the server once, only when a request brings an address or network the installation does not use yet.
    let hostOptions: Promise<AppStoreHostOptions> | null = null;
    const host = () => (hostOptions ??= this.hostOptions.load(service));
    // Ports
    const claims = manifest.ports.length > 0 ? await hostPortClaimsOfOthers(APP_STORE_MODULE_KEY, service.item.id) : [];

    for (const port of manifest.ports) {
      const count = port.count ?? 1;
      const requested = request.ports?.[port.name] ?? current?.bindings.ports[port.name];
      const mode = requested?.mode ?? port.default;

      if (!port.modes.includes(mode)) {
        issues.push({ key: `ports.${port.name}`, message: `mode ${mode} is not offered for this port` });
        continue;
      }

      if (mode === 'private') {
        bindings.ports[port.name] = { mode, hostPort: null, address: '', protocol: port.protocol, count };
        continue;
      }

      // A range keeps its numbers: the application announces them to the other side.
      const hostPort = count > 1 ? port.target : Number(requested?.hostPort ?? port.hostPort ?? port.target);

      if (!Number.isInteger(hostPort) || hostPort < 1 || hostPort > 65535) {
        issues.push({ key: `ports.${port.name}`, message: 'the host port must be between 1 and 65535' });
        continue;
      }

      const reserved = [22, 80, 443].find((entry) => entry >= hostPort && entry < hostPort + count);

      if (reserved !== undefined && role !== 'ingress') {
        issues.push({
          key: `ports.${port.name}`,
          message: `port ${reserved} is reserved (SSH and the shared ingress)`,
        });
        continue;
      }

      let address = '';

      if (mode === 'address') {
        address = String(requested?.address ?? '').trim();

        if (!isIP(address)) {
          issues.push({ key: `ports.${port.name}`, message: 'choose the address to publish on' });
          continue;
        }

        const unchanged =
          current?.bindings.ports[port.name]?.mode === 'address' &&
          current.bindings.ports[port.name]?.address === address;

        if (!unchanged) {
          const addresses = (await host()).addresses;
          const option = addresses?.find((entry) => entry.address === address);

          if (!addresses) {
            issues.push({
              key: `ports.${port.name}`,
              message: 'the addresses of the server could not be read (Network add-on); try again later',
            });
            continue;
          }

          if (!option) {
            issues.push({ key: `ports.${port.name}`, message: `${address} is not an address of the server` });
            continue;
          }

          if (!addressKindAllowed(option.kind, port.modes)) {
            issues.push({
              key: `ports.${port.name}`,
              message: `${address} is a public address; this port is not offered publicly`,
            });
            continue;
          }
        }
      }

      const binding = { mode, hostPort, address, protocol: port.protocol, count };
      const taken = others.find((other) =>
        Object.values(other.bindings.ports ?? {}).some((used) => portsOverlap(used, binding)),
      );

      if (taken) {
        issues.push({
          key: `ports.${port.name}`,
          message: `host port ${portRange(hostPort, count)} is used by ${taken.name}`,
        });
        continue;
      }

      const claim = findHostPortClaim(claims, {
        protocol: port.protocol,
        from: hostPort,
        to: hostPort + count - 1,
      });

      if (claim) {
        issues.push({
          key: `ports.${port.name}`,
          message: `host port ${portRange(hostPort, count)} is used by ${claim.label}`,
        });
        continue;
      }

      if (Object.values(bindings.ports).some((used) => portsOverlap(used, binding))) {
        issues.push({
          key: `ports.${port.name}`,
          message: `host port ${portRange(hostPort, count)} is chosen twice`,
        });
        continue;
      }

      bindings.ports[port.name] = binding;
    }

    // HTTP endpoints
    const serviceFqdn = await this.access.serviceFqdn(service.item);
    const usedFqdns = new Set(
      others.flatMap((other) =>
        Object.values(other.bindings.http ?? {}).flatMap((entry) => (entry.enabled ? [entry.fqdn] : [])),
      ),
    );
    const serviceHostnameTaken = others.some((other) =>
      Object.values(other.bindings.http ?? {}).some((entry) => entry.enabled && entry.kind === 'service'),
    );
    let grants: Array<{ id: string; root: string; writable: boolean }> | null = null;
    // Random web addresses are leased once the whole request is valid (an invalid one leases nothing).
    const toLease: string[] = [];
    const randomAvailable = !!options.leaseFor && (await this.randomHostnamesAvailable(service));

    for (const endpoint of manifest.http) {
      const requested = request.http?.[endpoint.name] ?? current?.bindings.http[endpoint.name];
      const enabled = requested?.enabled ?? true;

      if (!enabled) {
        if (endpoint.hostname === 'required') {
          issues.push({ key: `http.${endpoint.name}`, message: 'this application needs a hostname' });
        } else {
          bindings.http[endpoint.name] = { enabled: false, kind: 'custom', fqdn: '' };
        }

        continue;
      }

      const kind =
        requested?.kind ??
        (serviceHostnameTaken || !serviceFqdn
          ? randomAvailable
            ? 'random'
            : service.modules.dnsManager
              ? 'dns'
              : 'custom'
          : 'service');
      const currentEntry = current?.bindings.http[endpoint.name];
      let fqdn = '';
      let grantId: string | undefined;
      let recordName: string | undefined;

      if (kind === 'service') {
        if (!serviceFqdn) {
          issues.push({ key: `http.${endpoint.name}`, message: 'the service has no hostname' });
          continue;
        }

        if (
          serviceHostnameTaken ||
          Object.values(bindings.http).some((entry) => entry.kind === 'service' && entry.enabled)
        ) {
          issues.push({
            key: `http.${endpoint.name}`,
            message: 'the service hostname is already used by another application: choose a DNS name',
          });
          continue;
        }

        fqdn = serviceFqdn;
      } else if (kind === 'random') {
        if (currentEntry?.enabled && currentEntry.kind === 'random' && currentEntry.fqdn) {
          // Keeps its leased address.
          fqdn = currentEntry.fqdn;
        } else if (!options.leaseFor) {
          issues.push({
            key: `http.${endpoint.name}`,
            message: 'random addresses are assigned when the application is installed by the store',
          });
          continue;
        } else if (!randomAvailable) {
          issues.push({
            key: `http.${endpoint.name}`,
            message: 'random addresses need a hostname zone and a public IPv4 address of the server',
          });
          continue;
        } else {
          toLease.push(endpoint.name);
          bindings.http[endpoint.name] = { enabled: true, kind, fqdn: '' };
          continue;
        }
      } else if (kind === 'dns') {
        if (!service.modules.dnsManager || !this.dnsApi) {
          issues.push({ key: `http.${endpoint.name}`, message: 'DNS names need the DNS add-on on this service' });
          continue;
        }

        grants ??= (await this.dnsApi.overview(service.subscription.id, service.item.id, actor)).grants.map(
          (grant) => ({
            id: grant.id,
            root: grant.root,
            writable: grant.writable,
          }),
        );

        const grant = grants.find((candidate) => candidate.id === requested?.grantId);

        recordName =
          String(requested?.recordName ?? '')
            .trim()
            .toLowerCase() || '@';

        if (!grant || !grant.writable) {
          issues.push({ key: `http.${endpoint.name}`, message: 'choose a writable domain of the DNS add-on' });
          continue;
        }

        if (!RECORD_NAME_PATTERN.test(recordName)) {
          issues.push({ key: `http.${endpoint.name}`, message: 'the record name is not valid' });
          continue;
        }

        grantId = grant.id;
        fqdn = recordName === '@' ? grant.root : `${recordName}.${grant.root}`;
      } else if (kind === 'custom') {
        fqdn = String(requested?.fqdn ?? '')
          .trim()
          .toLowerCase()
          .replace(/\.$/, '');

        if (!HOSTNAME_PATTERN.test(fqdn)) {
          issues.push({ key: `http.${endpoint.name}`, message: 'enter a hostname (e.g. app.example.com)' });
          continue;
        }
      } else {
        issues.push({ key: `http.${endpoint.name}`, message: 'unknown hostname kind' });
        continue;
      }

      if (!HOSTNAME_PATTERN.test(fqdn)) {
        issues.push({ key: `http.${endpoint.name}`, message: `${fqdn} is not a valid hostname` });
        continue;
      }

      if (usedFqdns.has(fqdn) || Object.values(bindings.http).some((entry) => entry.enabled && entry.fqdn === fqdn)) {
        issues.push({ key: `http.${endpoint.name}`, message: `${fqdn} is already used on this service` });
        continue;
      }

      bindings.http[endpoint.name] = {
        enabled: true,
        kind,
        fqdn,
        ...(grantId ? { grantId } : {}),
        ...(recordName ? { recordName } : {}),
      };
    }

    // Dependencies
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
        ['failed', 'removing', 'queued', 'installing'].includes(target.status)
      ) {
        issues.push({
          key: `dependencies.${dependency.name}`,
          message: `choose a running ${dependency.app} installation${dependency.version ? ` (${dependency.version})` : ''} of this service`,
        });
        continue;
      }

      bindings.dependencies[dependency.name] = { mode: 'app', installationId: target.id };
    }

    // Networks
    const networks = request.networks ?? current?.bindings.networks ?? [];

    if (networks.length > 0 && !manifest.networks.attachExternal) {
      issues.push({ key: 'networks', message: 'this application cannot join other networks' });
    } else {
      const added = [...new Set(networks)].filter((name) => !(current?.bindings.networks ?? []).includes(name));
      const joinable = added.length > 0 ? (await host()).networks : [];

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
            message: `${unknown.join(', ')}: not a network of the server that applications can join`,
          });
        } else {
          bindings.networks = [...new Set(networks)];
        }
      }
    }

    if (manifest.requires.modules.includes('dns-manager') && !service.modules.dnsManager) {
      issues.push({ key: 'modules', message: 'this application needs the DNS add-on on the service' });
    }

    if (manifest.requires.modules.includes('network-manager') && !service.modules.networkManager) {
      issues.push({ key: 'modules', message: 'this application needs the Network add-on on the service' });
    }

    if (manifest.requires.modules.includes('interconnect') && !service.modules.interconnect) {
      issues.push({ key: 'modules', message: 'this application needs Interconnect on the service' });
    }

    if (issues.length > 0) throw invalid(issues.map((issue) => `${issue.key}: ${issue.message}`).join('; '), issues);

    for (const name of toLease) {
      const label = await this.hostnames!.leaseLabel(service.item.id, {
        module: APP_STORE_MODULE_KEY,
        ref: options.leaseFor!,
      });
      const fqdn = await this.leasedDns!.fqdnOf(label);

      bindings.http[name] = { enabled: true, kind: 'random', fqdn: fqdn ?? label };
    }

    return bindings;
  }

  /** Random web addresses can be leased: a usable hostname zone and a public IPv4 address of the server. */
  async randomHostnamesAvailable(service: AppStoreServiceContext): Promise<boolean> {
    return (
      !!this.hostnames && !!this.access.publicIpv4(service.item) && (await this.leasedDns?.fqdnOf('probe')) != null
    );
  }

  /**
   * Releases random addresses an installation leased but no longer uses (its record removed first). `keep` are the
   * FQDNs still in use (empty: release all, e.g. after a refused request or on removal).
   */
  async releaseLeases(itemId: string, installationId: string, keep: readonly string[] = []): Promise<string[]> {
    if (!this.hostnames) return [];

    const released: string[] = [];

    for (const lease of await this.hostnames.listLeases(itemId, {
      module: APP_STORE_MODULE_KEY,
      ref: installationId,
    })) {
      const fqdn = (await this.leasedDns?.fqdnOf(lease.hostname)) ?? lease.hostname;

      if (keep.some((entry) => entry === fqdn || entry.startsWith(`${lease.hostname}.`))) continue;

      if (lease.dnsRecordRef || lease.dnsZoneId) await this.leasedDns?.unpublish(lease);

      await this.hostnames.releaseLease(lease.id);
      released.push(fqdn);
    }

    return released;
  }

  /** Publishes the records of an installation's random addresses (`<label>.<zone>` A `ip`; idempotent). */
  async publishLeases(itemId: string, installationId: string, fqdns: readonly string[], ip: string): Promise<void> {
    if (!this.hostnames || !this.leasedDns || fqdns.length === 0) return;

    for (const lease of await this.hostnames.listLeases(itemId, {
      module: APP_STORE_MODULE_KEY,
      ref: installationId,
    })) {
      if (!fqdns.some((fqdn) => fqdn.startsWith(`${lease.hostname}.`))) continue;

      const published = await this.leasedDns.publish(lease.hostname, ip);

      if (published.dnsRecordRef !== lease.dnsRecordRef || published.dnsZoneId !== lease.dnsZoneId) {
        await this.hostnames.recordLeaseDns(lease.id, published.dnsZoneId, published.dnsRecordRef);
      }
    }
  }

  /** Value context of an installation (dependency outputs read from their installations). */
  async buildContext(
    input: Pick<PlanInstallationInput, 'installation' | 'manifest' | 'bindings' | 'service'>,
  ): Promise<ValueContext> {
    const { installation, bindings, service } = input;
    const dependencies: ValueContext['dependencies'] = {};

    for (const [name, binding] of Object.entries(bindings.dependencies)) {
      if (binding.mode !== 'app' || !binding.installationId) {
        dependencies[name] = { mode: 'bundled' };
        continue;
      }

      const target = await this.installations.findByItemAndId(service.item.id, binding.installationId);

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
        fqdn: (await this.access.serviceFqdn(service.item)) ?? '',
        hostname: service.item.hostname ?? '',
        ipv4: this.access.publicIpv4(service.item),
        ipv6: '',
      },
      http: Object.fromEntries(
        Object.entries(bindings.http).flatMap(([name, entry]) => (entry.enabled ? [[name, { fqdn: entry.fqdn }]] : [])),
      ),
      ports: bindings.ports,
      dependencies,
      platform: { acmeEmail: appStoreAcmeEmail() },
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
      throw invalid(resolved.issues.map((issue) => `${issue.key} ${issue.message}`).join('; '), resolved.issues);
    }

    const dependencyNetworks: Record<string, string> = {};

    for (const [name, binding] of Object.entries(input.bindings.dependencies)) {
      if (binding.mode === 'app' && binding.installationId) {
        const target = await this.installations.findByItemAndId(input.service.item.id, binding.installationId);

        if (target) dependencyNetworks[name] = `${target.project}_default`;
      }
    }

    let rendered: { composeYaml: string; env: string };

    try {
      rendered = renderInstallation({
        manifest: input.manifest,
        composeYaml: input.composeYaml,
        values: resolved.values,
        context,
        owner: input.owner,
        role: input.installation.role,
        attachNetworks: input.bindings.networks,
        dependencyNetworks,
      });
    } catch (error) {
      throw invalid((error as Error).message);
    }

    return {
      values: Object.fromEntries(resolved.values),
      outputs: resolveOutputs(input.manifest, context, resolved.values),
      composeYaml: rendered.composeYaml,
      env: rendered.env,
      context,
    };
  }

  /** Owner of the store's compose projects, DNS records and firewall rules. */
  owner(installationId: string): { module: string; ref: string } {
    return { module: APP_STORE_MODULE_KEY, ref: installationId };
  }
}
