import { CloudHttp, createOrRecover, pollUntil } from './cloud-http';
import { encodeUserData, randomSuffix, requirePattern, toResourceName } from './cloud-input.utils';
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

const INSTANCE_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const REGION_ID = /^[a-z]{2,8}$/;
const PLAN_ID = /^[a-z0-9][a-z0-9.-]{1,63}$/;
/** The API documents no limit; larger scripts use remote delivery. */
const MAX_USER_DATA_BYTES = 64 * 1024;
const MAX_PAGES = 20;
const DELETE_RETRY_MS = 5 * 60_000;
const RESIZE_TIMEOUT_MS = 15 * 60_000;
const DISTRIBUTIONS: Readonly<Record<string, string>> = {
  ubuntu: 'ubuntu',
  debian: 'debian',
  almalinux: 'alma',
  rockylinux: 'rocky',
  centos: 'centos-stream',
};

interface VultrPlan {
  id: string;
  vcpu_count: number;
  ram: number;
  disk: number;
  monthly_cost: number;
  hourly_cost?: number;
  type: string;
  locations: string[];
  location_cost?: Record<string, { monthly_cost?: number; hourly_cost?: number }> | null;
  deploy_ondemand?: boolean;
}

interface VultrInstance {
  id: string;
  label?: string;
  hostname?: string;
  main_ip?: string;
  internal_ip?: string;
  region?: string;
  plan?: string;
  os_id?: number;
  status?: string;
  power_status?: string;
  server_status?: string;
}

interface VultrOs {
  id: number;
  name: string;
  arch: string;
  family: string;
}

export class VultrClient implements CloudProviderClient {
  readonly providerId = 'vultr' as const;
  private readonly http: CloudHttp;
  private readonly headers: Record<string, string>;
  private readonly pollIntervalMs: number;

  constructor(credentials: { apiKey: string }, options: CloudClientOptions = {}) {
    this.headers = { Authorization: `Bearer ${credentials.apiKey}` };
    this.pollIntervalMs = options.pollIntervalMs ?? 5000;
    this.http = new CloudHttp({
      baseUrl: 'https://api.vultr.com/v2',
      provider: 'Vultr',
      secrets: [credentials.apiKey],
      readError: (body) => ({ message: (body as { error?: string } | undefined)?.error }),
    });
  }

  async listLocations(): Promise<CloudLocation[]> {
    const regions = await this.listAll<{ id: string; city: string; country: string }>('/regions', 'regions');

    return regions.map((region) => ({ id: region.id, name: region.city, city: region.city, country: region.country }));
  }

  async listServerTypes(query: CloudServerTypeQuery = {}): Promise<CloudServerType[]> {
    const { region } = query;

    return (await this.listPlans())
      .filter((plan) => !region || plan.locations.includes(region))
      .map((plan) => {
        const regional = region ? plan.location_cost?.[region] : undefined;

        return {
          id: plan.id,
          name: plan.id,
          cores: plan.vcpu_count,
          memory: plan.ram / 1024,
          disk: plan.disk,
          priceMonthly: regional?.monthly_cost ?? plan.monthly_cost,
          priceHourly: regional?.hourly_cost ?? plan.hourly_cost,
          currency: 'USD',
          architecture: 'x86' as const,
          description: plan.id,
        };
      });
  }

  async listOsImages(): Promise<CloudOsImage[]> {
    const images: CloudOsImage[] = [];

    for (const os of await this.listAll<VultrOs>('/os', 'os')) {
      const distribution = DISTRIBUTIONS[os.family];
      const version = /\b(\d+(?:\.\d+)?)\b/.exec(os.name)?.[1];

      if (os.arch === 'x64' && distribution && version) {
        images.push({
          distribution,
          version,
          ref: String(os.id),
          label: os.name.replace(/ x64/, ''),
          architectures: ['x86'],
        });
      }
    }

    return images;
  }

  async checkAvailability(region: string, serverType: string): Promise<CloudAvailability> {
    requirePattern(region, REGION_ID, 'region');
    requirePattern(serverType, PLAN_ID, 'server type');

    const plans = await this.listPlans();
    const { data } = await this.http.request<{ available_plans?: string[] }>('GET', `/regions/${region}/availability`, {
      headers: this.headers,
    });
    const inStock = new Set(data.available_plans ?? []);
    const availableTypes = plans.filter((plan) => inStock.has(plan.id)).map((plan) => plan.id);

    if (!plans.some((plan) => plan.id === serverType)) {
      return { isAvailable: false, reason: 'Server type not found', availableTypes };
    }

    return inStock.has(serverType)
      ? { isAvailable: true }
      : { isAvailable: false, reason: 'Server type not available in region', availableTypes };
  }

  async createServer(input: CreateCloudServerInput): Promise<{ serverId: string }> {
    const name = toResourceName(input.name, 63);
    const userData = encodeUserData(input.userData, input.sshPublicKey, 'Vultr', {
      raw: MAX_USER_DATA_BYTES,
    });
    const tag = `server-${randomSuffix()}`;
    const request = {
      region: requirePattern(input.region, REGION_ID, 'region'),
      plan: requirePattern(input.serverType, PLAN_ID, 'server type'),
      os_id: await this.resolveOsId(input.image),
      label: name,
      hostname: name,
      tags: [tag],
      user_data: userData,
      user_scheme: 'root',
      backups: 'disabled',
      activation_email: false,
    };
    const serverId = await createOrRecover(
      async () => {
        const { data } = await this.http.request<{ instance?: { id?: string } }>('POST', '/instances', {
          headers: this.headers,
          data: request,
        });

        if (!data.instance?.id) {
          throw new CloudProviderError('failed', 'Vultr returned no instance id');
        }

        return data.instance.id;
      },
      async () =>
        (await this.listAll<{ id: string; tags?: string[] }>('/instances', 'instances')).find((instance) =>
          instance.tags?.includes(tag),
        )?.id,
      this.pollIntervalMs,
    );

    await input.onServerId?.(serverId);

    return { serverId };
  }

  async deleteServer(serverId: string): Promise<void> {
    const path = this.instancePath(serverId);

    // Instances that are still being installed refuse the deletion for a while.
    await pollUntil(
      async () => {
        try {
          await this.http.request('DELETE', path, { headers: this.headers });

          return true;
        } catch (error) {
          if (!(error instanceof CloudProviderError)) {
            throw error;
          }

          if (error.code === 'not_found') {
            return true;
          }

          if ((error.code === 'invalid_input' || error.code === 'conflict') && (await this.isBusy(serverId))) {
            return undefined;
          }

          throw error;
        }
      },
      {
        intervalMs: this.pollIntervalMs,
        timeoutMs: DELETE_RETRY_MS,
        description: 'the Vultr instance to be deletable',
      },
    );
  }

  async getServer(serverId: string): Promise<CloudServer> {
    const instance = await this.fetchInstance(serverId);

    return {
      serverId: instance.id,
      name: instance.label || instance.hostname || instance.id,
      status: mapStatus(instance),
      providerStatus: [instance.status, instance.power_status, instance.server_status].filter(Boolean).join('/'),
      publicIp: instance.main_ip && instance.main_ip !== '0.0.0.0' ? instance.main_ip : '',
      privateIp: instance.internal_ip || undefined,
      region: instance.region,
      serverType: instance.plan,
      imageRef: instance.os_id ? String(instance.os_id) : undefined,
    };
  }

  async startServer(serverId: string): Promise<void> {
    await this.power(serverId, 'start');
  }

  async stopServer(serverId: string): Promise<void> {
    await this.power(serverId, 'halt');
  }

  async restartServer(serverId: string): Promise<void> {
    await this.power(serverId, 'reboot');
  }

  /** Vultr only upgrades: the disk grows with the plan and can never shrink. */
  async changeServerType(serverId: string, serverType: string): Promise<void> {
    const path = this.instancePath(serverId);

    requirePattern(serverType, PLAN_ID, 'server type');

    const before = await this.fetchInstance(serverId);
    const { data } = await this.http.request<{ upgrades?: { plans?: string[] } }>('GET', `${path}/upgrades`, {
      headers: this.headers,
      params: { type: 'plans' },
    });

    if (!data.upgrades?.plans?.includes(serverType)) {
      throw new CloudProviderError('invalid_input', `Vultr cannot change this server to ${serverType}`);
    }

    await this.http.request('PATCH', path, { headers: this.headers, data: { plan: serverType } });
    await pollUntil(
      async () => {
        const instance = await this.fetchInstance(serverId);

        return instance.plan === serverType && instance.server_status !== 'locked' && instance.status === 'active'
          ? true
          : undefined;
      },
      { intervalMs: this.pollIntervalMs, timeoutMs: RESIZE_TIMEOUT_MS, description: 'the Vultr plan change' },
    );

    const after = await this.fetchInstance(serverId);

    if (before.power_status === 'running' && after.power_status === 'stopped') {
      await this.startServer(serverId);
    } else if (before.power_status === 'stopped' && after.power_status === 'running') {
      await this.stopServer(serverId);
    }
  }

  /** Vultr only reports daily transfer volumes. */
  async getMetrics(serverId: string, query: CloudMetricQuery): Promise<CloudMetricChart[]> {
    const { data } = await this.http.request<{
      bandwidth?: Record<string, { incoming_bytes?: number; outgoing_bytes?: number }>;
    }>('GET', `${this.instancePath(serverId)}/bandwidth`, { headers: this.headers });
    const firstDay = Date.UTC(query.from.getUTCFullYear(), query.from.getUTCMonth(), query.from.getUTCDate());
    const days = Object.entries(data.bandwidth ?? {})
      .map(([day, traffic]) => ({ time: Date.parse(`${day.slice(0, 10)}T00:00:00Z`), traffic }))
      .filter(({ time }) => time >= firstDay && time <= query.to.getTime())
      .sort((a, b) => a.time - b.time);

    if (days.length === 0) {
      return [];
    }

    return [
      {
        key: 'network-volume',
        title: 'Network traffic per day (public)',
        unit: 'bytes',
        series: [
          { key: 'in', label: 'Inbound', points: days.map((day) => [day.time, day.traffic.incoming_bytes ?? 0]) },
          { key: 'out', label: 'Outbound', points: days.map((day) => [day.time, day.traffic.outgoing_bytes ?? 0]) },
        ],
      },
    ];
  }

  async verifyCredentials(): Promise<CloudCredentialCheck> {
    try {
      const { data } = await this.http.request<{ account?: { acls?: string[] } }>('GET', '/account', {
        headers: this.headers,
      });
      const acls = data.account?.acls ?? [];

      return acls.includes('provisioning') && acls.includes('subscriptions') ? 'valid' : 'read_only';
    } catch (error) {
      const code = (error as CloudProviderError).code;

      return code === 'credentials' || code === 'forbidden' ? 'rejected' : 'unreachable';
    }
  }

  private instancePath(serverId: string): string {
    return `/instances/${requirePattern(serverId, INSTANCE_ID, 'server id')}`;
  }

  private async fetchInstance(serverId: string): Promise<VultrInstance> {
    const { data } = await this.http.request<{ instance?: VultrInstance }>('GET', this.instancePath(serverId), {
      headers: this.headers,
    });

    if (!data.instance) {
      throw new CloudProviderError('failed', 'Vultr returned no instance');
    }

    return data.instance;
  }

  private async isBusy(serverId: string): Promise<boolean> {
    const instance = await this.fetchInstance(serverId);

    return instance.status === 'pending' || instance.server_status === 'locked';
  }

  private async power(serverId: string, action: 'start' | 'halt' | 'reboot'): Promise<void> {
    await this.http.request('POST', `${this.instancePath(serverId)}/${action}`, { headers: this.headers, data: {} });
  }

  /** Virtual machines that can be ordered on demand; bare metal, GPU and the free plan are left out. */
  private async listPlans(): Promise<VultrPlan[]> {
    return (await this.listAll<VultrPlan>('/plans', 'plans')).filter(
      (plan) => plan.deploy_ondemand !== false && plan.monthly_cost > 0 && plan.type !== 'vbm' && plan.type !== 'vcg',
    );
  }

  private async resolveOsId(image: string): Promise<number> {
    if (/^\d{1,8}$/.test(image)) {
      return Number(image);
    }

    const match = (await this.listOsImages()).find((os) => `${os.distribution}-${os.version}` === image);

    if (!match) {
      throw new CloudProviderError('invalid_input', `Vultr offers no image ${image}`);
    }

    return Number(match.ref);
  }

  private async listAll<T>(path: string, key: string): Promise<T[]> {
    const items: T[] = [];
    let cursor = '';

    for (let page = 0; page < MAX_PAGES; page++) {
      const { data } = await this.http.request<Record<string, unknown>>('GET', path, {
        headers: this.headers,
        params: { per_page: 500, ...(cursor ? { cursor } : {}) },
      });

      items.push(...((data[key] as T[] | undefined) ?? []));
      cursor = (data['meta'] as { links?: { next?: string } } | undefined)?.links?.next ?? '';

      if (!cursor) {
        break;
      }
    }

    return items;
  }
}

function mapStatus(instance: VultrInstance): CloudServerStatus {
  if (instance.status === 'pending' || instance.server_status === 'installingbooting') {
    return 'initializing';
  }

  if (instance.server_status === 'locked') {
    return 'migrating';
  }

  if (instance.power_status === 'running') {
    return 'running';
  }

  return instance.power_status === 'stopped' ? 'off' : 'unknown';
}
