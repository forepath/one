import {
  type ChangeCloudServerTypeOptions,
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
  createOrRecover,
  isSshPublicKey,
  pollUntil,
  requirePattern,
} from '@forepath/shared/backend/util-cloud-providers';
import { waitForTcpPort } from '@forepath/shared/backend/util-tcp-port';

import {
  DIGITAL_OCEAN_MAX_USER_DATA_BYTES,
  DIGITAL_OCEAN_METRIC_REQUESTS,
  DIGITAL_OCEAN_SERVER_STATUS,
} from '../constants/digital-ocean.constants';
import type {
  DigitalOceanDroplet,
  DigitalOceanMetricResult,
  DigitalOceanMetrics,
  DigitalOceanSshKey,
} from '../types/digital-ocean.types';
import { toImageSlug, toRelease } from '../utils/digital-ocean-images.utils';
import { toMetricCharts } from '../utils/digital-ocean-metrics.utils';

import { DigitalOceanApiClient } from './digital-ocean-api.client';
import { DigitalOceanCatalogClient } from './digital-ocean-catalog.client';

const DROPLET_ID = /^\d{1,20}$/;
const IMAGE = /^[a-z0-9][a-z0-9._-]{0,127}$/i;
const POWER_TIMEOUT_MS = 5 * 60_000;
const RESIZE_TIMEOUT_MS = 10 * 60_000;
/** A soft shutdown hangs while cloud-init still runs, so it gets little time before the power is cut. */
const SHUTDOWN_TIMEOUT_MS = 90_000;
/** Add-ons wait for the server themselves, so a slow start is no failure here. */
const SSH_TIMEOUT_MS = 90_000;
/** Clocks may differ a little when a lost answer is looked up. */
const CLOCK_TOLERANCE_MS = 60_000;

function dropletPath(serverId: string): string {
  return `/droplets/${requirePattern(serverId, DROPLET_ID, 'droplet id')}`;
}

export class DigitalOceanClient implements CloudProviderClient {
  private readonly api: DigitalOceanApiClient;
  private readonly catalog: DigitalOceanCatalogClient;

  constructor(
    credentials: { apiToken: string },
    private readonly options: CloudClientOptions = {},
  ) {
    this.api = new DigitalOceanApiClient(credentials.apiToken, options.pollIntervalMs ?? 3000);
    this.catalog = new DigitalOceanCatalogClient(this.api);
  }

  async listLocations(): Promise<CloudLocation[]> {
    return await this.catalog.listLocations();
  }

  async listServerTypes(query?: CloudServerTypeQuery): Promise<CloudServerType[]> {
    return await this.catalog.listServerTypes(query);
  }

  async listOsImages(): Promise<CloudOsImage[]> {
    return await this.catalog.listOsImages();
  }

  async checkAvailability(region: string, serverType: string): Promise<CloudAvailability> {
    return await this.catalog.checkAvailability(region, serverType);
  }

  async createServer(input: CreateCloudServerInput): Promise<{ serverId: string }> {
    const userData = compactUserData(input.userData, DIGITAL_OCEAN_MAX_USER_DATA_BYTES);
    const size = Buffer.byteLength(userData, 'utf8');

    if (size > DIGITAL_OCEAN_MAX_USER_DATA_BYTES) {
      throw new CloudProviderError(
        'invalid_input',
        `User data size (${size} bytes) exceeds DigitalOcean limit of ${DIGITAL_OCEAN_MAX_USER_DATA_BYTES} bytes`,
      );
    }

    const key = input.sshPublicKey?.trim();
    const isPublicKey = isSshPublicKey(key);
    const temporaryKey = key && isPublicKey ? await this.addTemporaryKey(input.name, key) : undefined;
    const sshKey = temporaryKey ?? (key ? await this.findKey(key) : undefined);
    const tags = Object.entries(input.labels ?? {}).map(([name, value]) => `${name}-${value}`);
    const startedAt = Date.now() - CLOCK_TOLERANCE_MS;

    try {
      const serverId = await createOrRecover(
        async () => {
          const { droplet } = await this.api.request<{ droplet?: { id?: number } }>('POST', '/droplets', {
            data: {
              name: input.name,
              region: input.region,
              size: input.serverType,
              image: requirePattern(toImageSlug(input.image), IMAGE, 'image'),
              user_data: userData,
              ...(tags.length ? { tags } : {}),
              ...(sshKey ? { ssh_keys: [sshKey] } : {}),
            },
          });

          if (!droplet?.id) throw new CloudProviderError('failed', 'DigitalOcean returned no droplet id');

          return String(droplet.id);
        },
        async () => {
          const droplets = await this.api.listAll<DigitalOceanDroplet>('/droplets', 'droplets', { name: input.name });
          const droplet = droplets.find(({ created_at }) => Date.parse(created_at ?? '') >= startedAt);

          return droplet ? String(droplet.id) : undefined;
        },
        this.api.pollIntervalMs,
      );

      await input.onServerId?.(serverId);

      return { serverId };
    } finally {
      if (temporaryKey) await this.removeTemporaryKey(temporaryKey);
    }
  }

  async deleteServer(serverId: string): Promise<void> {
    try {
      await this.api.request('DELETE', dropletPath(serverId));
    } catch (error) {
      if (!(error instanceof CloudProviderError) || error.code !== 'not_found') throw error;
    }
  }

  async getServer(serverId: string): Promise<CloudServer> {
    const { id, name, status, networks, region, size_slug, image } = await this.fetchDroplet(serverId);
    const addressOf = (type: string): string | undefined =>
      networks?.v4?.find((network) => network.type === type)?.ip_address;
    const release = image ? toRelease(image) : undefined;
    const metadata = {
      region: region?.slug,
      regionName: region?.name,
      osImage: release ? `${release.distribution}-${release.version}` : undefined,
      osImageName: [image?.distribution?.trim(), image?.name?.trim()].filter(Boolean).join(' '),
    };

    return {
      serverId: String(id),
      name,
      status: DIGITAL_OCEAN_SERVER_STATUS[status] ?? 'unknown',
      providerStatus: status,
      publicIp: addressOf('public') ?? '',
      privateIp: addressOf('private'),
      region: region?.slug,
      serverType: size_slug,
      imageRef: image?.slug ?? undefined,
      metadata: Object.fromEntries(
        Object.entries(metadata).filter((entry): entry is [string, string] => Boolean(entry[1])),
      ),
    };
  }

  async startServer(serverId: string): Promise<void> {
    await this.api.startAction(dropletPath(serverId), { type: 'power_on' });
  }

  async stopServer(serverId: string): Promise<void> {
    await this.api.startAction(dropletPath(serverId), { type: 'power_off' });
  }

  async restartServer(serverId: string): Promise<void> {
    await this.api.startAction(dropletPath(serverId), { type: 'reboot' });
  }

  /** The disk keeps its size. Once it has grown, the server could never become smaller again. */
  async changeServerType(
    serverId: string,
    serverType: string,
    options: ChangeCloudServerTypeOptions = {},
  ): Promise<void> {
    const path = dropletPath(serverId);
    const { status } = await this.fetchDroplet(serverId);
    const wasOff = status === 'off';

    if (!wasOff) {
      // A change can be ordered while the server is still being created.
      if (status !== 'active') await this.waitForStatus(serverId, 'active', POWER_TIMEOUT_MS);

      await this.powerOff(serverId, options);
    }

    const resize = await this.api.startAction(path, { type: 'resize', size: serverType, disk: false });

    if (resize === undefined) throw new CloudProviderError('failed', 'DigitalOcean returned no action for the resize');

    // The status stays "off" during the resize, so only its action tells when it is done.
    await this.api.waitForAction(resize, RESIZE_TIMEOUT_MS);

    if (wasOff) return;

    if ((await this.fetchDroplet(serverId)).status !== 'active') {
      const start = await this.api.startAction(path, { type: 'power_on' });

      if (start !== undefined) await this.api.waitForAction(start, POWER_TIMEOUT_MS);

      await this.waitForStatus(serverId, 'active', POWER_TIMEOUT_MS);
    }

    await this.waitForSsh(serverId);
  }

  async getMetrics(serverId: string, { from, to }: CloudMetricQuery): Promise<CloudMetricChart[]> {
    const window = {
      host_id: requirePattern(serverId, DROPLET_ID, 'droplet id'),
      start: Math.floor(from.getTime() / 1000),
      end: Math.floor(to.getTime() / 1000),
    };
    const metrics: DigitalOceanMetrics = {};
    const results = await Promise.allSettled(
      DIGITAL_OCEAN_METRIC_REQUESTS.map(async ({ key, path, params }) => {
        const { data } = await this.api.request<{ data?: { result?: DigitalOceanMetricResult[] } }>(
          'GET',
          `/monitoring/metrics/droplet/${path}`,
          { params: { ...window, ...params } },
        );

        metrics[key] = data?.result ?? [];
      }),
    );
    const failures = results.filter((result) => result.status === 'rejected');

    // Without the agent some of them fail.
    if (failures.length === results.length) throw failures[0].reason;

    return toMetricCharts(metrics);
  }

  /** An empty key creates nothing: tokens that may write get "invalid input", others "forbidden". */
  async verifyCredentials(): Promise<CloudCredentialCheck> {
    const codeOf = async (call: Promise<unknown>): Promise<string | undefined> =>
      await call.then(
        () => undefined,
        (error: CloudProviderError) => error.code,
      );
    const readError = await codeOf(this.api.request('GET', '/account'));

    if (readError) return readError === 'credentials' || readError === 'forbidden' ? 'rejected' : 'unreachable';

    switch (await codeOf(this.api.request('POST', '/account/keys', { data: {} }))) {
      case undefined:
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

  private async fetchDroplet(serverId: string): Promise<DigitalOceanDroplet> {
    const { droplet } = await this.api.request<{ droplet?: DigitalOceanDroplet }>('GET', dropletPath(serverId));

    if (!droplet) throw new CloudProviderError('failed', 'DigitalOcean returned no droplet');

    return droplet;
  }

  /** From inside if possible, then softly, then hard. What counts is the status, as actions can hang. */
  private async powerOff(serverId: string, { haltGuest }: ChangeCloudServerTypeOptions): Promise<void> {
    const path = dropletPath(serverId);
    const { publicIp } = await this.getServer(serverId);

    if (haltGuest && publicIp) {
      try {
        await haltGuest(publicIp);
        await this.waitForStatus(serverId, 'off', SHUTDOWN_TIMEOUT_MS);

        return;
      } catch (error) {
        this.options.warn?.(`The server was not switched off from inside: ${(error as Error).message}`);
      }
    }

    try {
      await this.api.startAction(path, { type: 'shutdown' });
      await this.waitForStatus(serverId, 'off', SHUTDOWN_TIMEOUT_MS);

      return;
    } catch (error) {
      this.options.warn?.(`The server did not shut down in time: ${(error as Error).message}`);
    }

    await this.stopServer(serverId);
    await this.waitForStatus(serverId, 'off', POWER_TIMEOUT_MS);
  }

  private async waitForStatus(serverId: string, status: string, timeoutMs: number): Promise<void> {
    await pollUntil(async () => ((await this.fetchDroplet(serverId)).status === status ? true : undefined), {
      intervalMs: this.api.pollIntervalMs,
      timeoutMs,
      description: `the DigitalOcean droplet to be ${status}`,
    });
  }

  private async waitForSsh(serverId: string): Promise<void> {
    const { publicIp } = await this.getServer(serverId);

    if (!publicIp) return;

    await waitForTcpPort(publicIp, 22, { timeoutMs: SSH_TIMEOUT_MS }).catch((error: Error) =>
      this.options.warn?.(`SSH is not reachable yet after the change of the server type: ${error.message}`),
    );
  }

  /** With a key at creation DigitalOcean sends no root password. Without it the key in the user data still works. */
  private async addTemporaryKey(serverName: string, publicKey: string): Promise<number | undefined> {
    try {
      const { ssh_key } = await this.api.request<{ ssh_key?: { id?: number } }>('POST', '/account/keys', {
        data: { name: `${serverName}-${Date.now().toString(36)}`, public_key: publicKey },
      });

      return ssh_key?.id;
    } catch (error) {
      this.options.warn?.(`The SSH key was not registered: ${(error as Error).message}`);

      return undefined;
    }
  }

  /** The droplet has its own copy. */
  private async removeTemporaryKey(id: number): Promise<void> {
    await this.api
      .request('DELETE', `/account/keys/${id}`)
      .catch((error: Error) => this.options.warn?.(`The temporary SSH key ${id} was not removed: ${error.message}`));
  }

  /** A key that is already in the account, by id, fingerprint or the key itself. */
  private async findKey(value: string): Promise<number | undefined> {
    try {
      const keys = await this.api.listAll<DigitalOceanSshKey>('/account/keys', 'ssh_keys');
      const key = keys.find(
        ({ id, fingerprint, public_key }) => String(id) === value || fingerprint === value || public_key === value,
      );

      if (!key) this.options.warn?.('The SSH key was not found in the DigitalOcean account');

      return key?.id;
    } catch (error) {
      this.options.warn?.(`The SSH keys of the account could not be read: ${(error as Error).message}`);

      return undefined;
    }
  }
}
