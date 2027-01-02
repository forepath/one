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
  compactUserData,
  type CreateCloudServerInput,
  delay,
  requirePattern,
  throwawayPublicKey,
} from '@forepath/shared/backend/util-cloud-providers';

import {
  MAX_USER_DATA_BYTES,
  METRIC_MODES,
  MODEL_ID,
  POWER_BUSY_TIMEOUT_MS,
  RESIZE_TIMEOUT_MS,
  SHUTDOWN_TIMEOUT_MS,
  SSH_PUBLIC_KEY,
  UUID,
} from '../constants/dataforest.constants';
import { imageRefOf, planRefOf } from '../utils/dataforest-catalog.utils';
import { isFailed, mapStatus, toSeedName } from '../utils/dataforest.utils';

import { DataforestApiClient } from './dataforest-api.client';
import { DataforestCatalogClient } from './dataforest-catalog.client';
import { DataforestSeedsClient } from './dataforest-seeds.client';

/** dataforest Cloud: virtual machines ("Seeds") of one project in a team. */
export class DataforestClient implements CloudProviderClient {
  private readonly api: DataforestApiClient;
  private readonly catalog: DataforestCatalogClient;
  private readonly seeds: DataforestSeedsClient;
  private readonly projectId: string;
  private readonly pollIntervalMs: number;

  constructor(credentials: { apiToken: string; projectId: string }, options: CloudClientOptions = {}) {
    this.projectId = requirePattern(credentials.projectId, UUID, 'dataforest project ID').toLowerCase();
    this.pollIntervalMs = options.pollIntervalMs ?? 5000;
    this.api = new DataforestApiClient(credentials.apiToken);
    this.catalog = new DataforestCatalogClient(this.api);
    this.seeds = new DataforestSeedsClient(this.api, this.pollIntervalMs);
  }

  listLocations(): Promise<CloudLocation[]> {
    return this.catalog.listLocations();
  }

  /** Prices are net and contain the public IPv4 address every server gets. */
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

    const region = await this.catalog.fetchRegion(input.region);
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
    const serverId = await this.seeds.createSeed(request);

    await input.onServerId?.(serverId);

    return { serverId };
  }

  async deleteServer(serverId: string): Promise<void> {
    await this.seeds.deleteSeed(serverId);
  }

  async getServer(serverId: string): Promise<CloudServer> {
    const seed = await this.seeds.fetchSeed(serverId);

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
    if ((await this.seeds.fetchSeed(serverId)).state !== 'running') {
      await this.seeds.runAction(serverId, { type: 'seed.start' }, POWER_BUSY_TIMEOUT_MS);
    }
  }

  /** Lets the system shut down and only cuts the power when it does not: that can damage its data. */
  async stopServer(serverId: string): Promise<void> {
    if ((await this.seeds.fetchSeed(serverId)).state === 'stopped') {
      return;
    }

    const actionId = await this.seeds.runAction(serverId, { type: 'seed.shutdown' }, POWER_BUSY_TIMEOUT_MS);
    const deadline = Date.now() + SHUTDOWN_TIMEOUT_MS;

    do {
      if ((await this.seeds.fetchSeed(serverId)).state === 'stopped') {
        return;
      }

      if (isFailed(await this.seeds.fetchAction(serverId, actionId))) {
        break;
      }

      await delay(this.pollIntervalMs);
    } while (Date.now() < deadline);

    await this.seeds.runAction(serverId, { type: 'seed.stop' }, POWER_BUSY_TIMEOUT_MS);
  }

  async restartServer(serverId: string): Promise<void> {
    await this.seeds.runAction(serverId, { type: 'seed.reboot' }, POWER_BUSY_TIMEOUT_MS);
  }

  /** dataforest only upgrades: disks never shrink. The server restarts and keeps its address. */
  async changeServerType(serverId: string, serverType: string): Promise<void> {
    requirePattern(serverType, MODEL_ID, 'server type');

    const before = await this.seeds.fetchSeed(serverId);

    if (before.plan === serverType) {
      return;
    }

    const { data } = await this.api.request<{
      lines?: Array<{ plans?: Array<{ slug: string; is_available?: boolean }> }>;
    }>('GET', `${this.seeds.seedPath(serverId)}/upgrade-plans`);
    const target = (data.lines ?? [])
      .flatMap((line) => line.plans ?? [])
      .find((plan) => plan.is_available === true && plan.slug.split('/').pop() === serverType);

    if (!target) {
      throw new CloudProviderError('invalid_input', `dataforest cannot change this server to ${serverType}`);
    }

    const actionId = await this.seeds.runAction(
      serverId,
      { type: 'seed.resize', plan: target.slug },
      RESIZE_TIMEOUT_MS,
    );

    await this.seeds.waitForResize(serverId, actionId, serverType);

    const after = await this.seeds.fetchSeed(serverId);

    if (before.state === 'running' && after.state === 'stopped') {
      await this.startServer(serverId);
    } else if (before.state === 'stopped' && after.state === 'running') {
      await this.stopServer(serverId);
    }
  }

  async getMetrics(serverId: string, query: CloudMetricQuery): Promise<CloudMetricChart[]> {
    const seconds = (Date.now() - query.from.getTime()) / 1000;
    const [mode] = METRIC_MODES.find(([, length]) => seconds <= length) ?? METRIC_MODES[METRIC_MODES.length - 1];
    const { data } = await this.api.request<{ samples?: Array<Record<string, unknown>> }>(
      'GET',
      `${this.seeds.seedPath(serverId)}/stats`,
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
      const { data } = await this.api.request<{ status?: string; projects?: Array<{ id?: string }> }>('GET', '/team');

      if (!data.projects?.some((project) => project.id?.toLowerCase() === this.projectId)) {
        return 'rejected';
      }

      if (data.status !== 'ready') {
        return 'read_only';
      }

      await this.api.request('POST', '/seeds', { data: {} });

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
}
