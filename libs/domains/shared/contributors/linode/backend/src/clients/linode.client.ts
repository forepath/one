import {
  chartsWithSamples,
  type CloudAvailability,
  type CloudClientOptions,
  type CloudCredentialCheck,
  type CloudLocation,
  type CloudMetricChart,
  type CloudMetricQuery,
  type CloudOsImage,
  type CloudProviderClient,
  CloudProviderError,
  type CloudServer,
  type CloudServerType,
  type CloudServerTypeQuery,
  type CreateCloudServerInput,
  encodeUserData,
  randomSuffix,
  requirePattern,
  throwawayPublicKey,
  toResourceName,
} from '@forepath/shared/backend/util-cloud-providers';

import {
  MAX_ENCODED_USER_DATA_BYTES,
  POWER_TIMEOUT_MS,
  REGION_ID,
  RESIZE_TIMEOUT_MS,
  STATUSES,
  TYPE_ID,
} from '../constants/linode.constants';
import { resolveImage } from '../utils/linode.utils';

import { LinodeApiClient } from './linode-api.client';
import { LinodeCatalogClient } from './linode-catalog.client';
import { LinodeInstancesClient } from './linode-instances.client';

/** Akamai (Linode): virtual machines of one account. */
export class LinodeClient implements CloudProviderClient {
  private readonly api: LinodeApiClient;
  private readonly catalog: LinodeCatalogClient;
  private readonly instances: LinodeInstancesClient;

  constructor(credentials: { apiToken: string }, options: CloudClientOptions = {}) {
    this.api = new LinodeApiClient(credentials.apiToken);
    this.catalog = new LinodeCatalogClient(this.api);
    this.instances = new LinodeInstancesClient(this.api, options.pollIntervalMs ?? 5000);
  }

  listLocations(): Promise<CloudLocation[]> {
    return this.catalog.listLocations();
  }

  listServerTypes(query?: CloudServerTypeQuery): Promise<CloudServerType[]> {
    return this.catalog.listServerTypes(query);
  }

  listOsImages(): Promise<CloudOsImage[]> {
    return this.catalog.listOsImages();
  }

  checkAvailability(region: string, serverType: string): Promise<CloudAvailability> {
    return this.catalog.checkAvailability(region, serverType);
  }

  async createServer(input: CreateCloudServerInput): Promise<{ serverId: string }> {
    // Linode requires a key or a root password: without a key, nobody gets SSH access.
    const publicKey = input.sshPublicKey?.trim() || throwawayPublicKey();
    const userData = encodeUserData(input.userData, undefined, 'Akamai (Linode)', {
      encoded: MAX_ENCODED_USER_DATA_BYTES,
      binary: true,
    });
    // Labels are unique per account.
    const label = `${toResourceName(input.name, 50)}-${randomSuffix()}`;
    const request = {
      region: requirePattern(input.region, REGION_ID, 'region'),
      type: requirePattern(input.serverType, TYPE_ID, 'server type'),
      image: resolveImage(input.image),
      label,
      authorized_keys: [publicKey],
      metadata: { user_data: userData },
      booted: true,
      interface_generation: 'legacy_config',
      // No provider firewall, as for the other providers; the host manages its own.
      firewall_id: -1,
    };
    const serverId = await this.instances.createInstance(request);

    await input.onServerId?.(serverId);

    return { serverId };
  }

  async deleteServer(serverId: string): Promise<void> {
    try {
      await this.api.request('DELETE', this.instances.instancePath(serverId));
    } catch (error) {
      if (!(error instanceof CloudProviderError) || error.code !== 'not_found') {
        throw error;
      }
    }
  }

  async getServer(serverId: string): Promise<CloudServer> {
    const instance = await this.instances.fetchInstance(serverId);
    const addresses = instance.ipv4 ?? [];

    return {
      serverId: String(instance.id),
      name: instance.label,
      status: STATUSES[instance.status] ?? 'unknown',
      providerStatus: instance.status,
      publicIp: addresses.find((address) => !address.startsWith('192.168.')) ?? '',
      privateIp: addresses.find((address) => address.startsWith('192.168.')),
      region: instance.region,
      serverType: instance.type,
      imageRef: instance.image ?? undefined,
    };
  }

  async startServer(serverId: string): Promise<void> {
    await this.instances.power(serverId, 'boot');
  }

  async stopServer(serverId: string): Promise<void> {
    await this.instances.power(serverId, 'shutdown');
  }

  async restartServer(serverId: string): Promise<void> {
    await this.instances.power(serverId, 'reboot');
  }

  /** Upgrades keep the disk size so a later downgrade stays possible; downgrades shrink the disk first when needed. */
  async changeServerType(serverId: string, serverType: string): Promise<void> {
    const path = this.instances.instancePath(serverId);
    const target = (await this.catalog.listTypes()).find((type) => type.id === serverType);

    if (!target) {
      throw new CloudProviderError('invalid_input', `Unknown server type ${serverType}`);
    }

    const wasRunning = (await this.instances.waitForSettled(serverId, POWER_TIMEOUT_MS)).status === 'running';

    if (wasRunning) {
      await this.stopServer(serverId);
      await this.instances.waitForStatus(serverId, 'offline');
    }

    try {
      await this.instances.shrinkDiskTo(path, target.disk);
      await this.api.request('POST', `${path}/resize`, {
        data: { type: serverType, allow_auto_disk_resize: false, migration_type: 'cold' },
      });
      await this.instances.waitForType(serverId, serverType);
    } finally {
      await this.restorePower(serverId, wasRunning);
    }
  }

  async getMetrics(serverId: string, query: CloudMetricQuery): Promise<CloudMetricChart[]> {
    type Points = Array<[number, number]>;

    let stats: {
      cpu?: Points;
      io?: { io?: Points };
      netv4?: { in?: Points; out?: Points };
    };

    try {
      const { data } = await this.api.request<{ data?: typeof stats }>(
        'GET',
        `${this.instances.instancePath(serverId)}/stats`,
      );

      stats = data.data ?? {};
    } catch (error) {
      // New servers have no statistics yet.
      if (!(error instanceof CloudProviderError && error.code === 'invalid_input')) {
        throw error;
      }

      stats = {};
    }

    const inWindow = (points: Points | undefined, scale = 1): Points =>
      (points ?? [])
        .filter(([time, value]) => time >= query.from.getTime() && time <= query.to.getTime() && Number.isFinite(value))
        .map(([time, value]) => [time, value * scale]);
    const charts: CloudMetricChart[] = [
      {
        key: 'cpu',
        title: 'CPU',
        unit: 'percent',
        series: [{ key: 'cpu', label: 'CPU', points: inWindow(stats.cpu) }],
      },
      {
        key: 'network-bandwidth',
        title: 'Network traffic (public)',
        unit: 'bytes_per_second',
        // Reported in bits per second.
        series: [
          { key: 'in', label: 'Inbound', points: inWindow(stats.netv4?.in, 1 / 8) },
          { key: 'out', label: 'Outbound', points: inWindow(stats.netv4?.out, 1 / 8) },
        ],
      },
      {
        key: 'disk-iops',
        title: 'Disk operations',
        unit: 'ops_per_second',
        series: [{ key: 'io', label: 'Blocks', points: inWindow(stats.io?.io) }],
      },
    ];

    return chartsWithSamples(charts);
  }

  async verifyCredentials(): Promise<CloudCredentialCheck> {
    try {
      // 204: unrestricted user. Otherwise the global grant decides who may create servers.
      const response = await this.api.request<{ global?: { add_linodes?: boolean } } | ''>('GET', '/profile/grants');

      if (response.status !== 204 && !(response.data && response.data.global?.add_linodes)) {
        return 'read_only';
      }

      const scopes = String(response.headers?.['x-oauth-scopes'] ?? '');

      if (scopes) {
        return /(^|[\s,])(\*|linodes:(read_write|\*))($|[\s,])/.test(scopes) ? 'valid' : 'read_only';
      }

      await this.api.request('GET', '/linode/instances', { params: { page_size: 25 } });

      return 'valid';
    } catch (error) {
      const code = (error as CloudProviderError).code;

      if (code === 'forbidden') {
        return 'read_only';
      }

      return code === 'credentials' ? 'rejected' : 'unreachable';
    }
  }

  private async restorePower(serverId: string, wasRunning: boolean): Promise<void> {
    const { status } = await this.instances.waitForSettled(serverId, RESIZE_TIMEOUT_MS);

    if (wasRunning && status === 'offline') {
      await this.startServer(serverId);
      await this.instances.waitForStatus(serverId, 'running');
    } else if (!wasRunning && status === 'running') {
      await this.stopServer(serverId);
    }
  }
}
