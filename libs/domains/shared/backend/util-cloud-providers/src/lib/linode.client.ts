import { CloudHttp, createOrRecover, pollUntil } from './cloud-http';
import { encodeUserData, randomSuffix, requirePattern, throwawayPublicKey, toResourceName } from './cloud-input.utils';
import { CloudProviderError } from './cloud-provider.error';
import type {
  CloudAvailability,
  CloudClientOptions,
  CloudCredentialCheck,
  CloudLocation,
  CloudMetricChart,
  CloudMetricQuery,
  CloudOsImage,
  CloudProviderClient,
  CloudServer,
  CloudServerStatus,
  CloudServerType,
  CloudServerTypeQuery,
  CreateCloudServerInput,
} from './cloud-provider.types';

const LINODE_ID = /^\d{1,20}$/;
const REGION_ID = /^[a-z]{2}(?:-[a-z0-9]+){1,3}$/;
const TYPE_ID = /^g\d[a-z0-9-]{1,60}$/;
const IMAGE_SLUG = /^(?:ubuntu|debian|almalinux|rocky|centos-stream)\d{1,2}(?:\.\d{2})?$/;
const MAX_ENCODED_USER_DATA_BYTES = 65_535;
const MAX_PAGES = 20;
const POWER_TIMEOUT_MS = 5 * 60_000;
const RESIZE_TIMEOUT_MS = 60 * 60_000;
const EXCLUDED_CLASSES = new Set(['gpu', 'accelerated']);
const DISTRIBUTIONS: ReadonlyArray<[prefix: string, distribution: string]> = [
  ['ubuntu', 'ubuntu'],
  ['debian', 'debian'],
  ['almalinux', 'alma'],
  ['rocky', 'rocky'],
  ['centos-stream', 'centos-stream'],
];
const STATUSES: Readonly<Record<string, CloudServerStatus>> = {
  running: 'running',
  offline: 'off',
  booting: 'starting',
  busy: 'migrating',
  rebooting: 'starting',
  shutting_down: 'stopping',
  provisioning: 'initializing',
  deleting: 'deleting',
  migrating: 'migrating',
  rebuilding: 'initializing',
  cloning: 'migrating',
  restoring: 'migrating',
  stopped: 'off',
  resizing: 'migrating',
};

interface LinodeType {
  id: string;
  label: string;
  class: string;
  disk: number;
  memory: number;
  vcpus: number;
  price: { hourly?: number; monthly?: number };
  region_prices?: Array<{ id: string; hourly?: number; monthly?: number }>;
}

interface LinodeInstance {
  id: number;
  label: string;
  status: string;
  ipv4?: string[];
  region?: string;
  type?: string;
  image?: string | null;
}

interface LinodeDisk {
  id: number;
  size: number;
  status: string;
  filesystem: string;
}

export class LinodeClient implements CloudProviderClient {
  readonly providerId = 'linode' as const;
  private readonly http: CloudHttp;
  private readonly headers: Record<string, string>;
  private readonly pollIntervalMs: number;

  constructor(credentials: { apiToken: string }, options: CloudClientOptions = {}) {
    this.headers = { Authorization: `Bearer ${credentials.apiToken}` };
    this.pollIntervalMs = options.pollIntervalMs ?? 5000;
    this.http = new CloudHttp({
      baseUrl: 'https://api.linode.com/v4',
      provider: 'Akamai (Linode)',
      secrets: [credentials.apiToken],
      readError: (body) => {
        const errors = (body as { errors?: Array<{ reason?: string; field?: string }> } | undefined)?.errors ?? [];

        return {
          message: errors.map((error) => [error.field, error.reason].filter(Boolean).join(': ')).join('; '),
        };
      },
    });
  }

  async listLocations(): Promise<CloudLocation[]> {
    const regions = await this.listAll<{
      id: string;
      label: string;
      country: string;
      status?: string;
      site_type?: string;
      capabilities?: string[];
    }>('/regions');

    // User data needs the metadata service; distributed sites offer other types and images.
    return regions
      .filter((region) => region.status !== 'outage' && region.site_type !== 'distributed')
      .filter((region) => region.capabilities?.includes('Linodes') && region.capabilities.includes('Metadata'))
      .map((region) => ({
        id: region.id,
        name: region.label,
        city: region.label.split(',')[0]?.trim(),
        country: region.country?.toUpperCase(),
      }));
  }

  async listServerTypes(query: CloudServerTypeQuery = {}): Promise<CloudServerType[]> {
    const { region } = query;
    const types = await this.listTypes();
    const unavailable = region ? await this.unavailableTypes(region) : new Set<string>();

    return types
      .filter((type) => !unavailable.has(type.id))
      .map((type) => {
        const price = type.region_prices?.find((entry) => entry.id === region) ?? type.price;

        return {
          id: type.id,
          name: type.label,
          cores: type.vcpus,
          memory: type.memory / 1024,
          disk: Math.round(type.disk / 1024),
          priceMonthly: price.monthly ?? undefined,
          priceHourly: price.hourly ?? undefined,
          currency: 'USD',
          architecture: 'x86' as const,
          description: type.label,
        };
      });
  }

  async listOsImages(): Promise<CloudOsImage[]> {
    const images = await this.listAll<{ id: string; label: string; deprecated: boolean; capabilities?: string[] }>(
      '/images',
    );
    const result: CloudOsImage[] = [];

    for (const image of images) {
      const slug = image.id.startsWith('linode/') ? image.id.slice('linode/'.length) : '';
      const entry = DISTRIBUTIONS.find(([prefix]) => slug.startsWith(prefix));
      const version = entry ? slug.slice(entry[0].length) : '';

      // Kubernetes images carry a suffix after the version and never match.
      if (entry && /^\d+(\.\d+)?$/.test(version) && !image.deprecated && image.capabilities?.includes('cloud-init')) {
        result.push({
          distribution: entry[1],
          version,
          ref: slug,
          label: image.label,
          architectures: ['x86'],
        });
      }
    }

    return result;
  }

  async checkAvailability(region: string, serverType: string): Promise<CloudAvailability> {
    requirePattern(serverType, TYPE_ID, 'server type');

    const types = await this.listTypes();
    const unavailable = await this.unavailableTypes(region);
    const availableTypes = types.filter((type) => !unavailable.has(type.id)).map((type) => type.id);

    if (!types.some((type) => type.id === serverType)) {
      return { isAvailable: false, reason: 'Server type not found', availableTypes };
    }

    return unavailable.has(serverType)
      ? { isAvailable: false, reason: 'Server type not available in region', availableTypes }
      : { isAvailable: true };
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
      image: this.resolveImage(input.image),
      label,
      authorized_keys: [publicKey],
      metadata: { user_data: userData },
      booted: true,
      interface_generation: 'legacy_config',
      // No provider firewall, as for the other providers; the host manages its own.
      firewall_id: -1,
    };
    const serverId = await createOrRecover(
      async () => {
        const { data } = await this.http.request<LinodeInstance>('POST', '/linode/instances', {
          headers: this.headers,
          data: request,
        });

        if (!data.id) {
          throw new CloudProviderError('failed', 'Akamai (Linode) returned no server id');
        }

        return String(data.id);
      },
      async () => {
        const id = (await this.listAll<LinodeInstance>('/linode/instances')).find(
          (instance) => instance.label === label,
        )?.id;

        return id === undefined ? undefined : String(id);
      },
      this.pollIntervalMs,
    );

    await input.onServerId?.(serverId);

    return { serverId };
  }

  async deleteServer(serverId: string): Promise<void> {
    try {
      await this.http.request('DELETE', this.instancePath(serverId), { headers: this.headers });
    } catch (error) {
      if (!(error instanceof CloudProviderError) || error.code !== 'not_found') {
        throw error;
      }
    }
  }

  async getServer(serverId: string): Promise<CloudServer> {
    const instance = await this.fetchInstance(serverId);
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
    await this.power(serverId, 'boot');
  }

  async stopServer(serverId: string): Promise<void> {
    await this.power(serverId, 'shutdown');
  }

  async restartServer(serverId: string): Promise<void> {
    await this.power(serverId, 'reboot');
  }

  /** Upgrades keep the disk size so a later downgrade stays possible; downgrades shrink the disk first when needed. */
  async changeServerType(serverId: string, serverType: string): Promise<void> {
    const path = this.instancePath(serverId);
    const target = (await this.listTypes()).find((type) => type.id === serverType);

    if (!target) {
      throw new CloudProviderError('invalid_input', `Unknown server type ${serverType}`);
    }

    const wasRunning = (await this.waitForSettled(serverId, POWER_TIMEOUT_MS)).status === 'running';

    if (wasRunning) {
      await this.stopServer(serverId);
      await this.waitForStatus(serverId, 'offline');
    }

    try {
      await this.shrinkDiskTo(path, target.disk);
      await this.http.request('POST', `${path}/resize`, {
        headers: this.headers,
        data: { type: serverType, allow_auto_disk_resize: false, migration_type: 'cold' },
      });
      await pollUntil(
        async () => {
          const instance = await this.fetchInstance(serverId);

          return instance.type === serverType && ['running', 'offline'].includes(instance.status) ? true : undefined;
        },
        { intervalMs: this.pollIntervalMs, timeoutMs: RESIZE_TIMEOUT_MS, description: 'the Linode type change' },
      );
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
      const { data } = await this.http.request<{ data?: typeof stats }>('GET', `${this.instancePath(serverId)}/stats`, {
        headers: this.headers,
      });

      stats = data.data ?? {};
    } catch (error) {
      // New servers have no statistics yet.
      if (error instanceof CloudProviderError && error.code === 'invalid_input') {
        return [];
      }

      throw error;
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

    return charts
      .map((chart) => ({ ...chart, series: chart.series.filter((series) => series.points.length > 0) }))
      .filter((chart) => chart.series.length > 0);
  }

  async verifyCredentials(): Promise<CloudCredentialCheck> {
    try {
      // 204: unrestricted user. Otherwise the global grant decides who may create servers.
      const response = await this.http.request<{ global?: { add_linodes?: boolean } } | ''>('GET', '/profile/grants', {
        headers: this.headers,
      });

      if (response.status !== 204 && !(response.data && response.data.global?.add_linodes)) {
        return 'read_only';
      }

      const scopes = String(response.headers?.['x-oauth-scopes'] ?? '');

      if (scopes) {
        return /(^|[\s,])(\*|linodes:(read_write|\*))($|[\s,])/.test(scopes) ? 'valid' : 'read_only';
      }

      await this.http.request('GET', '/linode/instances', { headers: this.headers, params: { page_size: 25 } });

      return 'valid';
    } catch (error) {
      const code = (error as CloudProviderError).code;

      if (code === 'forbidden') {
        return 'read_only';
      }

      return code === 'credentials' ? 'rejected' : 'unreachable';
    }
  }

  private instancePath(serverId: string): string {
    return `/linode/instances/${requirePattern(serverId, LINODE_ID, 'server id')}`;
  }

  private resolveImage(image: string): string {
    if (IMAGE_SLUG.test(image)) {
      return `linode/${image}`;
    }

    const entry = DISTRIBUTIONS.find(([, distribution]) => image.startsWith(`${distribution}-`));
    const version = entry ? image.slice(entry[1].length + 1) : '';

    if (!entry || !/^\d+(\.\d+)?$/.test(version)) {
      throw new CloudProviderError('invalid_input', 'Invalid image');
    }

    return `linode/${entry[0]}${version}`;
  }

  private async fetchInstance(serverId: string): Promise<LinodeInstance> {
    return (await this.http.request<LinodeInstance>('GET', this.instancePath(serverId), { headers: this.headers }))
      .data;
  }

  private async power(serverId: string, action: 'boot' | 'shutdown' | 'reboot'): Promise<void> {
    await this.http.request('POST', `${this.instancePath(serverId)}/${action}`, { headers: this.headers, data: {} });
  }

  private async waitForStatus(serverId: string, status: string): Promise<void> {
    await pollUntil(async () => ((await this.fetchInstance(serverId)).status === status ? true : undefined), {
      intervalMs: this.pollIntervalMs,
      timeoutMs: POWER_TIMEOUT_MS,
      description: `the Linode to be ${status}`,
    });
  }

  private async waitForSettled(serverId: string, timeoutMs: number): Promise<LinodeInstance> {
    return await pollUntil(
      async () => {
        const instance = await this.fetchInstance(serverId);

        return instance.status === 'running' || instance.status === 'offline' ? instance : undefined;
      },
      { intervalMs: this.pollIntervalMs, timeoutMs, description: 'the Linode to be ready' },
    );
  }

  private async restorePower(serverId: string, wasRunning: boolean): Promise<void> {
    const { status } = await this.waitForSettled(serverId, RESIZE_TIMEOUT_MS);

    if (wasRunning && status === 'offline') {
      await this.startServer(serverId);
      await this.waitForStatus(serverId, 'running');
    } else if (!wasRunning && status === 'running') {
      await this.stopServer(serverId);
    }
  }

  private async shrinkDiskTo(path: string, targetMb: number): Promise<void> {
    const disks = await this.listAll<LinodeDisk>(`${path}/disks`);
    const used = disks.reduce((sum, disk) => sum + disk.size, 0);

    if (used <= targetMb) {
      return;
    }

    const system = disks.filter((disk) => disk.filesystem !== 'swap').sort((a, b) => b.size - a.size)[0];
    const size = system ? system.size - (used - targetMb) : 0;

    if (!system || size <= 0) {
      throw new CloudProviderError('invalid_input', 'The disks of this server do not fit into the smaller server type');
    }

    const diskPath = `${path}/disks/${system.id}`;

    // The API refuses this when the data does not fit; nothing has changed then.
    await this.http.request('POST', `${diskPath}/resize`, { headers: this.headers, data: { size } });
    await pollUntil(
      async () => {
        const { data } = await this.http.request<LinodeDisk>('GET', diskPath, { headers: this.headers });

        return data.status === 'ready' && data.size === size ? true : undefined;
      },
      { intervalMs: this.pollIntervalMs, timeoutMs: RESIZE_TIMEOUT_MS, description: 'the disk to shrink' },
    );
  }

  private async listTypes(): Promise<LinodeType[]> {
    return (await this.listAll<LinodeType>('/linode/types')).filter((type) => !EXCLUDED_CLASSES.has(type.class));
  }

  private async unavailableTypes(region: string): Promise<Set<string>> {
    requirePattern(region, REGION_ID, 'region');

    // The regional endpoint lists the types with limited availability; types it does not name are offered.
    const { data } = await this.http.request<Array<{ plan: string; available: boolean }>>(
      'GET',
      `/regions/${region}/availability`,
      { headers: this.headers },
    );

    return new Set((Array.isArray(data) ? data : []).filter((entry) => !entry.available).map((entry) => entry.plan));
  }

  private async listAll<T>(path: string): Promise<T[]> {
    const items: T[] = [];

    for (let page = 1; page <= MAX_PAGES; page++) {
      const { data } = await this.http.request<{ data?: T[]; pages?: number }>('GET', path, {
        headers: this.headers,
        params: { page, page_size: 500 },
      });

      items.push(...(data.data ?? []));

      if (page >= (data.pages ?? 1)) {
        break;
      }
    }

    return items;
  }
}
