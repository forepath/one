import { randomUUID } from 'node:crypto';

import { CloudHttp, delay, pollUntil } from './cloud-http';
import { compactUserData, requirePattern, roundPrice, throwawayPublicKey, toResourceName } from './cloud-input.utils';
import { chartsWithSamples } from './cloud-metrics.util';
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

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const REGION_ID = /^[a-z][a-z0-9-]{1,31}$/;
const MODEL_ID = /^[a-z0-9][a-z0-9._-]{0,63}$/i;
const IMAGE_REF = /^images\/[a-z0-9][a-z0-9._-]{0,63}\/versions\/[a-z0-9][a-z0-9._-]{0,63}$/i;
const SSH_PUBLIC_KEY = /^(ssh-ed25519|ssh-rsa|ecdsa-sha2-nistp(?:256|384|521)) [A-Za-z0-9+/]+={0,3}(?: [^\r\n]*)?$/;
const MAX_USER_DATA_BYTES = 32 * 1024;
const MIN_NAME_LENGTH = 3;
const MAX_NAME_LENGTH = 50;
const MAX_PAGES = 20;
const CREATE_ATTEMPTS = 4;
const POWER_BUSY_TIMEOUT_MS = 30_000;
const SHUTDOWN_TIMEOUT_MS = 45_000;
const DELETE_TIMEOUT_MS = 5 * 60_000;
const RESIZE_TIMEOUT_MS = 15 * 60_000;
const CAPACITY_CODES: ReadonlySet<string> = new Set(['ERR_NO_CAPACITY', 'ERR_NO_IPV4_CAPACITY', 'ERR_QUOTA_EXCEEDED']);
/** Windows of the metrics API with their length in seconds, ascending. */
const METRIC_MODES: ReadonlyArray<readonly [string, number]> = [
  ['1h', 3600],
  ['24h', 86_400],
  ['7d', 7 * 86_400],
  ['30d', 30 * 86_400],
  ['3m', 90 * 86_400],
  ['6m', 180 * 86_400],
];
/** Letters of the image slug or name, longest match first. */
const DISTRIBUTIONS: ReadonlyArray<readonly [string, string]> = [
  ['centosstream', 'centos-stream'],
  ['almalinux', 'alma'],
  ['rockylinux', 'rocky'],
  ['ubuntu', 'ubuntu'],
  ['debian', 'debian'],
  ['centos', 'centos-stream'],
  ['alma', 'alma'],
  ['rocky', 'rocky'],
];

interface DataforestCapacity {
  capacity_status?: 'available' | 'insufficient' | 'unavailable';
  capacity_reason?: string;
}

interface DataforestModel {
  slug: string;
  name?: string;
  cpu: number;
  memory: number;
  storage: number;
  gpu?: unknown;
  is_selectable?: boolean;
  max_price_per_month?: string;
  price_per_hour?: string;
  max_ipv4_price_per_month?: string;
  ipv4_price_per_hour?: string;
  capacity?: DataforestCapacity;
}

interface DataforestImageVersion {
  slug: string;
  version?: string;
  display_name?: string;
  is_selectable?: boolean;
  os_family?: string;
  supports_ssh_keys?: boolean;
  supports_user_data?: boolean;
}

interface DataforestImage {
  slug: string;
  name?: string;
  hardware?: string;
  is_selectable?: boolean;
  versions?: DataforestImageVersion[];
}

interface DataforestRegion {
  slug: string;
  name?: string;
  city?: string;
  country_code?: string;
  is_active?: boolean;
  lines?: Array<{ slug: string; class?: string; models?: DataforestModel[] }>;
  images?: DataforestImage[];
  ipv4?: DataforestCapacity;
}

interface DataforestAction {
  id?: string;
  type?: string;
  status?: string;
  resource_type?: string;
  resource_id?: string;
}

interface DataforestSeed {
  id: string;
  name?: string;
  state?: string;
  line?: string;
  plan?: string;
  image_version?: string;
  location?: { slug?: string };
  ipv4?: Array<{ address?: string; primary_ip?: string }>;
  active_action?: DataforestAction | null;
}

interface DataforestError {
  code?: string;
  message?: string;
  details?: Array<{ field?: string; message?: string }>;
}

/** dataforest Cloud: virtual machines ("Seeds") of one project in a team. */
export class DataforestClient implements CloudProviderClient {
  readonly providerId = 'dataforest' as const;
  private readonly http: CloudHttp;
  private readonly headers: Record<string, string>;
  private readonly projectId: string;
  private readonly pollIntervalMs: number;

  constructor(credentials: { apiToken: string; projectId: string }, options: CloudClientOptions = {}) {
    this.projectId = requirePattern(credentials.projectId, UUID, 'dataforest project ID').toLowerCase();
    this.headers = { Authorization: `Bearer ${credentials.apiToken}`, Accept: 'application/json' };
    this.pollIntervalMs = options.pollIntervalMs ?? 5000;
    this.http = new CloudHttp({
      baseUrl: 'https://api.dataforest.net/api/v1/public',
      provider: 'dataforest',
      secrets: [credentials.apiToken],
      readError,
    });
  }

  async listLocations(): Promise<CloudLocation[]> {
    return (await this.listRegions()).map((region) => ({
      id: region.slug,
      name: region.name || region.slug,
      city: region.city,
      country: region.country_code,
    }));
  }

  /** Prices are net and contain the public IPv4 address every server gets. */
  async listServerTypes(query: CloudServerTypeQuery = {}): Promise<CloudServerType[]> {
    const types = new Map<string, CloudServerType>();

    for (const region of await this.fetchRegions(query.region)) {
      for (const { model } of modelsOf(region)) {
        if (!types.has(model.slug)) {
          types.set(model.slug, {
            id: model.slug,
            name: model.name || model.slug,
            cores: model.cpu,
            memory: model.memory,
            disk: model.storage,
            priceMonthly: sumPrices(model.max_price_per_month, model.max_ipv4_price_per_month, 4),
            priceHourly: sumPrices(model.price_per_hour, model.ipv4_price_per_hour, 6),
            currency: 'EUR',
            architecture: 'x86',
            description: model.name || model.slug,
          });
        }
      }
    }

    return [...types.values()];
  }

  async listOsImages(): Promise<CloudOsImage[]> {
    const images = new Map<string, CloudOsImage>();

    for (const region of await this.fetchRegions()) {
      for (const image of imagesOf(region)) {
        if (!images.has(image.ref)) {
          images.set(image.ref, image);
        }
      }
    }

    return [...images.values()];
  }

  async checkAvailability(regionId: string, serverType: string): Promise<CloudAvailability> {
    requirePattern(serverType, MODEL_ID, 'server type');

    const region = await this.fetchRegion(regionId, true);
    const models = modelsOf(region).map(({ model }) => model);
    const availableTypes = models.filter((model) => isAvailable(model.capacity)).map((model) => model.slug);
    const model = models.find(({ slug }) => slug === serverType);

    if (!model) {
      return { isAvailable: false, reason: 'Server type not found', availableTypes };
    }

    if (!isAvailable(region.ipv4)) {
      return { isAvailable: false, reason: 'No public IPv4 address available in region', availableTypes: [] };
    }

    if (isAvailable(model.capacity)) {
      return { isAvailable: true };
    }

    return {
      isAvailable: false,
      reason:
        model.capacity?.capacity_reason === 'ERR_QUOTA_EXCEEDED'
          ? 'The limit of the dataforest team is reached'
          : 'Server type not available in region',
      availableTypes,
    };
  }

  async createServer(input: CreateCloudServerInput): Promise<{ serverId: string }> {
    // Scripts and `#cloud-config` are the only formats: everything else would be executed as a script.
    const userData = compactUserData(input.userData, MAX_USER_DATA_BYTES, ['plain', 'self-extracting']);
    const userDataBytes = Buffer.byteLength(userData, 'utf8');

    if (userDataBytes > MAX_USER_DATA_BYTES) {
      throw new CloudProviderError(
        'invalid_input',
        `User data size (${userDataBytes} bytes) exceeds the dataforest limit of ${MAX_USER_DATA_BYTES} bytes`,
      );
    }

    requirePattern(input.serverType, MODEL_ID, 'server type');

    const region = await this.fetchRegion(input.region);
    const request = {
      name: toSeedName(input.name),
      project_id: this.projectId,
      location: region.slug,
      plan: planRefOf(region, input.serverType),
      source: { type: 'image', ref: imageRefOf(region, input.image) },
      // A server needs some login; without a key of ours nobody gets one.
      ssh_keys: [requirePattern(input.sshPublicKey?.trim() || throwawayPublicKey(), SSH_PUBLIC_KEY, 'SSH public key')],
      enable_ipv4: true,
      backups: false,
      ...(userData.trim() ? { user_data: userData } : {}),
    };
    const serverId = await this.createSeed(request);

    await input.onServerId?.(serverId);

    return { serverId };
  }

  async deleteServer(serverId: string): Promise<void> {
    const path = this.seedPath(serverId);
    let actionId: string | undefined;
    let isAccepted = false;

    await pollUntil(
      async () => {
        try {
          if (!isAccepted) {
            const { data } = await this.request<DataforestAction>('DELETE', path);

            isAccepted = true;
            actionId = data?.id;
          }

          // The deletion runs in the background: only a server that is gone counts as deleted.
          if ((await this.fetchSeed(serverId)).state === 'deleted') {
            return true;
          }

          // Only a missing server means it is gone, not a missing action.
          const action = actionId ? await this.fetchAction(serverId, actionId).catch(() => undefined) : undefined;

          if (action && isFailed(action)) {
            throw new CloudProviderError('failed', 'dataforest could not delete the server');
          }

          return undefined;
        } catch (error) {
          if (error instanceof CloudProviderError) {
            if (error.code === 'not_found') {
              return true;
            }

            if (error.providerCode === 'ERR_SEED_BUSY') {
              return undefined;
            }
          }

          throw error;
        }
      },
      {
        intervalMs: this.pollIntervalMs,
        timeoutMs: DELETE_TIMEOUT_MS,
        description: 'the dataforest server to be deleted',
      },
    );
  }

  async getServer(serverId: string): Promise<CloudServer> {
    const seed = await this.fetchSeed(serverId);

    if (seed.state === 'deleted') {
      throw new CloudProviderError('not_found', 'The dataforest server was deleted');
    }

    const [address] = seed.ipv4 ?? [];

    return {
      serverId: seed.id,
      name: seed.name || seed.id,
      status: mapStatus(seed),
      providerStatus: [seed.state, seed.active_action?.type].filter(Boolean).join('/'),
      publicIp: address?.primary_ip || address?.address || '',
      region: seed.location?.slug,
      serverType: seed.plan,
      imageRef: seed.image_version || undefined,
    };
  }

  async startServer(serverId: string): Promise<void> {
    if ((await this.fetchSeed(serverId)).state !== 'running') {
      await this.runAction(serverId, { type: 'seed.start' }, POWER_BUSY_TIMEOUT_MS);
    }
  }

  /** Lets the system shut down and only cuts the power when it does not: that can damage its data. */
  async stopServer(serverId: string): Promise<void> {
    if ((await this.fetchSeed(serverId)).state === 'stopped') {
      return;
    }

    const actionId = await this.runAction(serverId, { type: 'seed.shutdown' }, POWER_BUSY_TIMEOUT_MS);
    const deadline = Date.now() + SHUTDOWN_TIMEOUT_MS;

    do {
      if ((await this.fetchSeed(serverId)).state === 'stopped') {
        return;
      }

      if (isFailed(await this.fetchAction(serverId, actionId))) {
        break;
      }

      await delay(this.pollIntervalMs);
    } while (Date.now() < deadline);

    await this.runAction(serverId, { type: 'seed.stop' }, POWER_BUSY_TIMEOUT_MS);
  }

  async restartServer(serverId: string): Promise<void> {
    await this.runAction(serverId, { type: 'seed.reboot' }, POWER_BUSY_TIMEOUT_MS);
  }

  /** dataforest only upgrades: disks never shrink. The server restarts and keeps its address. */
  async changeServerType(serverId: string, serverType: string): Promise<void> {
    requirePattern(serverType, MODEL_ID, 'server type');

    const before = await this.fetchSeed(serverId);

    if (before.plan === serverType) {
      return;
    }

    const { data } = await this.request<{
      lines?: Array<{ plans?: Array<{ slug: string; is_available?: boolean }> }>;
    }>('GET', `${this.seedPath(serverId)}/upgrade-plans`);
    const target = (data.lines ?? [])
      .flatMap((line) => line.plans ?? [])
      .find((plan) => plan.is_available === true && plan.slug.split('/').pop() === serverType);

    if (!target) {
      throw new CloudProviderError('invalid_input', `dataforest cannot change this server to ${serverType}`);
    }

    const actionId = await this.runAction(serverId, { type: 'seed.resize', plan: target.slug }, RESIZE_TIMEOUT_MS);

    await pollUntil(
      async () => {
        const { status } = await this.fetchAction(serverId, actionId);

        if (status === 'canceled') {
          throw new CloudProviderError('capacity', `dataforest has no capacity for ${serverType} at the moment`);
        }

        if (status === 'failed') {
          throw new CloudProviderError('failed', `dataforest could not change the server to ${serverType}`);
        }

        return status === 'completed' ? true : undefined;
      },
      { intervalMs: this.pollIntervalMs, timeoutMs: RESIZE_TIMEOUT_MS, description: 'the dataforest plan change' },
    );

    const after = await this.fetchSeed(serverId);

    if (before.state === 'running' && after.state === 'stopped') {
      await this.startServer(serverId);
    } else if (before.state === 'stopped' && after.state === 'running') {
      await this.stopServer(serverId);
    }
  }

  async getMetrics(serverId: string, query: CloudMetricQuery): Promise<CloudMetricChart[]> {
    const seconds = (Date.now() - query.from.getTime()) / 1000;
    const [mode] = METRIC_MODES.find(([, length]) => seconds <= length) ?? METRIC_MODES[METRIC_MODES.length - 1];
    const { data } = await this.request<{ samples?: Array<Record<string, unknown>> }>(
      'GET',
      `${this.seedPath(serverId)}/stats`,
      { params: { mode, sample_step_seconds: Math.max(1, Math.round(query.stepSeconds)) } },
    );
    const samples = (data.samples ?? [])
      .map((sample) => ({
        sample,
        time: Number(sample['eventtime_unix_ms']) || Date.parse(String(sample['eventtime'])),
      }))
      .filter(({ time }) => time >= query.from.getTime() && time <= query.to.getTime())
      .sort((a, b) => a.time - b.time);
    const points = (name: string, factor = 1): Array<[number, number]> =>
      samples
        .filter(({ sample }) => typeof sample[name] === 'number' && Number.isFinite(sample[name]))
        .map(({ sample, time }) => [time, (sample[name] as number) * factor]);

    return chartsWithSamples<CloudMetricChart>([
      {
        key: 'cpu',
        title: 'CPU',
        unit: 'percent',
        series: [{ key: 'cpu', label: 'CPU', points: points('cpu_pct') }],
      },
      {
        key: 'memory',
        title: 'Memory',
        unit: 'percent',
        series: [{ key: 'memory', label: 'Memory', points: points('mem_pct') }],
      },
      {
        key: 'network-bandwidth',
        title: 'Network traffic (public)',
        unit: 'bytes_per_second',
        series: [
          // The API names the fields "mbps" and documents them as MB/s.
          { key: 'in', label: 'Inbound', points: points('net_in_mbps', 1_000_000) },
          { key: 'out', label: 'Outbound', points: points('net_out_mbps', 1_000_000) },
        ],
      },
      {
        key: 'disk-bandwidth',
        title: 'Disk throughput',
        unit: 'bytes_per_second',
        series: [
          { key: 'read', label: 'Read', points: points('disk_read_mibps', 1_048_576) },
          { key: 'write', label: 'Write', points: points('disk_write_mibps', 1_048_576) },
        ],
      },
    ]);
  }

  /**
   * The token must be accepted, its team ready and the project part of it. The API does not name the permissions of a
   * token, so an empty order shows whether it may create servers: allowed tokens get a validation error, nothing is
   * created.
   */
  async verifyCredentials(): Promise<CloudCredentialCheck> {
    try {
      const { data } = await this.request<{ status?: string; projects?: Array<{ id?: string }> }>('GET', '/team');

      if (!data.projects?.some((project) => project.id?.toLowerCase() === this.projectId)) {
        return 'rejected';
      }

      if (data.status !== 'ready') {
        return 'read_only';
      }

      await this.request('POST', '/seeds', { data: {} });

      return 'valid';
    } catch (error) {
      const code = error instanceof CloudProviderError ? error.code : 'unavailable';

      switch (code) {
        case 'invalid_input':
          return 'valid';
        case 'forbidden':
          return 'read_only';
        case 'credentials':
          return 'rejected';
        default:
          return 'unreachable';
      }
    }
  }

  /** Every attempt repeats the same idempotency key: a lost answer never leads to a second server. */
  private async createSeed(request: unknown): Promise<string> {
    const headers = { 'Idempotency-Key': randomUUID() };

    for (let attempt = 1; ; attempt++) {
      try {
        const { data } = await this.request<DataforestSeed & DataforestAction>('POST', '/seeds', {
          data: request,
          headers,
        });

        // The API describes the answer as the server in one place and as its creation action in another.
        return requirePattern(data.resource_id || data.id, UUID, 'dataforest server id');
      } catch (error) {
        const isRepeatable =
          error instanceof CloudProviderError &&
          (error.code === 'unavailable' || error.providerCode === 'ERR_IDEMPOTENCY_IN_PROGRESS');

        if (!isRepeatable || attempt >= CREATE_ATTEMPTS) {
          throw error;
        }

        await delay(this.pollIntervalMs * attempt);
      }
    }
  }

  /** Starts an action, waiting while another one still runs on the server. */
  private async runAction(
    serverId: string,
    action: { type: string; plan?: string },
    busyTimeoutMs: number,
  ): Promise<string> {
    const path = `${this.seedPath(serverId)}/actions`;

    return await pollUntil(
      async () => {
        try {
          const { data } = await this.request<DataforestAction>('POST', path, { data: action });

          return requirePattern(data.id, UUID, 'dataforest action id');
        } catch (error) {
          if (error instanceof CloudProviderError && error.providerCode === 'ERR_SEED_BUSY') {
            return undefined;
          }

          throw error;
        }
      },
      {
        intervalMs: this.pollIntervalMs,
        timeoutMs: busyTimeoutMs,
        description: 'the previous action of the dataforest server',
      },
    );
  }

  private seedPath(serverId: string): string {
    return `/seeds/${requirePattern(serverId, UUID, 'server id')}`;
  }

  private async fetchSeed(serverId: string): Promise<DataforestSeed> {
    const { data } = await this.request<DataforestSeed>('GET', this.seedPath(serverId));

    if (!data?.id) {
      throw new CloudProviderError('failed', 'dataforest returned no server');
    }

    return data;
  }

  private async fetchAction(serverId: string, actionId: string): Promise<DataforestAction> {
    return (
      await this.request<DataforestAction>(
        'GET',
        `${this.seedPath(serverId)}/actions/${requirePattern(actionId, UUID, 'dataforest action id')}`,
      )
    ).data;
  }

  private async listRegions(): Promise<DataforestRegion[]> {
    const regions: DataforestRegion[] = [];

    for (let page = 1; page <= MAX_PAGES; page++) {
      const { data } = await this.request<{ data?: DataforestRegion[]; meta?: { total_pages?: number } }>(
        'GET',
        '/regions',
        { params: { page, limit: 50 } },
      );

      regions.push(...(data.data ?? []));

      if (page >= (data.meta?.total_pages ?? 1)) {
        break;
      }
    }

    return regions.filter((region) => region.is_active !== false);
  }

  /** Catalog of one region, or of every region. */
  private async fetchRegions(regionId?: string): Promise<DataforestRegion[]> {
    if (regionId) {
      return [await this.fetchRegion(regionId)];
    }

    const regions: DataforestRegion[] = [];

    for (const { slug } of await this.listRegions()) {
      regions.push(await this.fetchRegion(slug));
    }

    return regions;
  }

  private async fetchRegion(regionId: string, checkAvailability = false): Promise<DataforestRegion> {
    const { data } = await this.request<{ data?: DataforestRegion }>(
      'GET',
      `/regions/${requirePattern(regionId, REGION_ID, 'region')}`,
      { params: { locale: 'en', ...(checkAvailability ? { check_availability: 'true' } : {}) } },
    );

    if (!data.data) {
      throw new CloudProviderError('failed', 'dataforest returned no region');
    }

    return { ...data.data, slug: regionId };
  }

  private async request<T>(
    method: 'GET' | 'POST' | 'DELETE',
    path: string,
    options: { data?: unknown; params?: Record<string, string | number>; headers?: Record<string, string> } = {},
  ): Promise<{ data: T }> {
    try {
      return await this.http.request<T>(method, path, {
        ...options,
        headers: { ...this.headers, ...options.headers },
      });
    } catch (error) {
      // These come as 403 and 503, but neither another token nor a repeated request helps.
      if (error instanceof CloudProviderError && CAPACITY_CODES.has(error.providerCode ?? '')) {
        throw new CloudProviderError('capacity', error.message, error.providerCode);
      }

      throw error;
    }
  }
}

function readError(body: unknown): { message?: string; code?: string } {
  const { code, message, details } = (body ?? {}) as DataforestError;
  const fields = Array.isArray(details)
    ? details
        .map((detail) => detail?.message)
        .filter(Boolean)
        .join('; ')
    : '';

  return { code, message: fields ? `${message}: ${fields}` : message };
}

function isAvailable(capacity: DataforestCapacity | undefined): boolean {
  return capacity?.capacity_status === 'available';
}

function isFailed({ status }: DataforestAction): boolean {
  return status === 'failed' || status === 'canceled';
}

/** Virtual machines without dedicated graphics cards. */
function modelsOf(region: DataforestRegion): Array<{ line: string; model: DataforestModel }> {
  return (region.lines ?? [])
    .filter((line) => line.class !== 'gpu')
    .flatMap((line) => (line.models ?? []).map((model) => ({ line: line.slug, model })))
    .filter(({ model }) => !model.gpu && model.is_selectable !== false && MODEL_ID.test(model.slug));
}

function planRefOf(region: DataforestRegion, serverType: string): string {
  const match = modelsOf(region).find(({ model }) => model.slug === serverType);

  if (!match) {
    throw new CloudProviderError('invalid_input', `dataforest does not offer ${serverType} in ${region.slug}`);
  }

  return `lines/${match.line}/models/${match.model.slug}`;
}

function imageRefOf(region: DataforestRegion, image: string): string {
  if (IMAGE_REF.test(image)) {
    return image;
  }

  const match = imagesOf(region).find((entry) => `${entry.distribution}-${entry.version}` === image);

  if (!match) {
    throw new CloudProviderError('invalid_input', `dataforest offers no image ${image}`);
  }

  return match.ref;
}

/** Linux images that take our key and user data and run on every plan. */
function imagesOf(region: DataforestRegion): CloudOsImage[] {
  const images: CloudOsImage[] = [];

  for (const image of region.images ?? []) {
    const letters = [image.slug, image.name].map((value) => (value ?? '').toLowerCase().replace(/[^a-z]/g, ''));
    const distribution = DISTRIBUTIONS.find(([prefix]) => letters.some((value) => value.startsWith(prefix)))?.[1];

    if (!distribution || image.hardware === 'gpu' || image.is_selectable === false) {
      continue;
    }

    for (const entry of image.versions ?? []) {
      const version = versionOf(distribution, entry);
      const isUsable =
        entry.is_selectable !== false &&
        (entry.os_family ?? 'linux') === 'linux' &&
        entry.supports_ssh_keys !== false &&
        entry.supports_user_data !== false;

      if (isUsable && version && IMAGE_REF.test(entry.slug)) {
        images.push({
          distribution,
          version,
          ref: entry.slug,
          label: [image.name || image.slug, entry.display_name || version].join(' '),
          architectures: ['x86'],
        });
      }
    }
  }

  return images;
}

/** Ubuntu releases are named by year and month, the other distributions by their major version. */
function versionOf(distribution: string, entry: DataforestImageVersion): string | undefined {
  const sources = [entry.version, entry.display_name, entry.slug.split('/').pop()];

  for (const source of sources) {
    const match =
      distribution === 'ubuntu'
        ? /(?<!\d)(\d{2})[._-]?(04|10)(?!\d)/.exec(source ?? '')
        : /(?<!\d)(\d{1,2})(?!\d)/.exec(source ?? '');

    if (match) {
      return match[2] ? `${match[1]}.${match[2]}` : match[1];
    }
  }

  return undefined;
}

function sumPrices(server: string | undefined, address: string | undefined, decimals: number): number | undefined {
  // Both parts are billed: a price without one of them would be too low.
  if (!server?.trim() || !address?.trim()) {
    return undefined;
  }

  const sum = Number(server) + Number(address);

  return Number.isFinite(sum) && sum > 0 ? roundPrice(sum, decimals) : undefined;
}

function toSeedName(name: string): string {
  const seedName = toResourceName(name, MAX_NAME_LENGTH);

  return seedName.length < MIN_NAME_LENGTH ? `server-${seedName}` : seedName;
}

function mapStatus({ state, active_action: action }: DataforestSeed): CloudServerStatus {
  switch (action?.type) {
    case 'seed.create':
    case 'seed.rebuild':
      return 'initializing';
    case 'seed.destroy':
      return 'deleting';
    case 'seed.resize':
    case 'seed.restore':
      return 'migrating';
    case 'seed.start':
    case 'seed.reboot':
    case 'seed.reset':
      return 'starting';
    case 'seed.stop':
    case 'seed.shutdown':
      return 'stopping';
  }

  switch (state) {
    case 'running':
      return 'running';
    case 'stopped':
      return 'off';
    case 'processing':
      return 'initializing';
    default:
      return 'unknown';
  }
}
