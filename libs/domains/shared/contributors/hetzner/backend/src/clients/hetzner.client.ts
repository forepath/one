import {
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
  randomSuffix,
  requirePattern,
} from '@forepath/shared/backend/util-cloud-providers';
import { waitForTcpPort } from '@forepath/shared/backend/util-tcp-port';

import {
  HETZNER_MAX_USER_DATA_BYTES,
  HETZNER_METRIC_TYPES,
  HETZNER_SERVER_STATUS,
} from '../constants/hetzner.constants';
import type { HetznerServer, HetznerTimeSeries } from '../types/hetzner.types';
import { toMetricCharts, toServerMetadata } from '../utils/hetzner.utils';

import { HetznerApiClient } from './hetzner-api.client';
import { HetznerCatalogClient } from './hetzner-catalog.client';

const SERVER_ID = /^\d{1,20}$/;
const IMAGE = /^[a-z0-9][a-z0-9._-]{0,127}$/;
const POWER_TIMEOUT_MS = 5 * 60_000;
const RESIZE_TIMEOUT_MS = 10 * 60_000;
/** Add-ons wait for the server themselves, so a slow start is no failure here. */
const SSH_TIMEOUT_MS = 90_000;

function serverPath(serverId: string): string {
  return `/servers/${requirePattern(serverId, SERVER_ID, 'server id')}`;
}

export class HetznerClient implements CloudProviderClient {
  private readonly api: HetznerApiClient;
  private readonly catalog: HetznerCatalogClient;

  constructor(
    credentials: { apiToken: string },
    private readonly options: CloudClientOptions = {},
  ) {
    this.api = new HetznerApiClient(credentials.apiToken, options.pollIntervalMs ?? 3000);
    this.catalog = new HetznerCatalogClient(this.api);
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
    const userData = compactUserData(input.userData, HETZNER_MAX_USER_DATA_BYTES);
    const size = Buffer.byteLength(userData, 'utf8');

    if (size > HETZNER_MAX_USER_DATA_BYTES) {
      throw new CloudProviderError(
        'invalid_input',
        `User data size (${size} bytes) exceeds Hetzner Cloud limit of ${HETZNER_MAX_USER_DATA_BYTES} bytes`,
      );
    }

    const key = input.sshPublicKey?.trim();
    const isPublicKey = isSshPublicKey(key);
    const temporaryKey = key && isPublicKey ? await this.addTemporaryKey(input.name, key) : undefined;
    const sshKey = temporaryKey ?? (isPublicKey ? undefined : key);
    const request = randomSuffix();

    try {
      const serverId = await createOrRecover(
        async () => {
          const { server } = await this.api.request<{ server?: { id?: number } }>('POST', '/servers', {
            data: {
              name: input.name,
              server_type: input.serverType,
              image: requirePattern(input.image.trim().toLowerCase(), IMAGE, 'image'),
              location: input.region,
              user_data: userData,
              labels: { ...input.labels, request },
              ...(sshKey ? { ssh_keys: [sshKey] } : {}),
              ...(input.securityGroupId ? { firewalls: [{ firewall: Number(input.securityGroupId) }] } : {}),
            },
          });

          if (!server?.id) throw new CloudProviderError('failed', 'Hetzner returned no server id');

          return String(server.id);
        },
        async () => {
          const [server] = await this.api.listAll<HetznerServer>('/servers', 'servers', {
            label_selector: `request=${request}`,
          });

          return server ? String(server.id) : undefined;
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
      await this.api.request('DELETE', serverPath(serverId));
    } catch (error) {
      if (!(error instanceof CloudProviderError) || error.code !== 'not_found') throw error;
    }
  }

  async getServer(serverId: string): Promise<CloudServer> {
    const server = await this.fetchServer(serverId);

    return {
      serverId: String(server.id),
      name: server.name,
      status: HETZNER_SERVER_STATUS[server.status] ?? 'unknown',
      providerStatus: server.status,
      publicIp: server.public_net?.ipv4?.ip ?? '',
      privateIp: server.private_net?.[0]?.ip,
      region: (server.location ?? server.datacenter?.location)?.name,
      serverType: server.server_type?.name,
      imageRef: server.image?.name ?? undefined,
      metadata: toServerMetadata(server),
    };
  }

  async startServer(serverId: string): Promise<void> {
    await this.power(serverId, 'poweron');
  }

  async stopServer(serverId: string): Promise<void> {
    await this.power(serverId, 'poweroff');
  }

  async restartServer(serverId: string): Promise<void> {
    await this.power(serverId, 'reboot');
  }

  /** The disk keeps its size. Once it has grown, the server could never become smaller again. */
  async changeServerType(serverId: string, serverType: string): Promise<void> {
    const wasOff = (await this.fetchServer(serverId)).status === 'off';

    if (!wasOff) {
      await this.stopServer(serverId);
      await this.waitForStatus(serverId, 'off');
    }

    await this.api.runAction(
      `${serverPath(serverId)}/actions/change_type`,
      { server_type: serverType, upgrade_disk: false },
      RESIZE_TIMEOUT_MS,
    );

    if (wasOff) return;

    if ((await this.fetchServer(serverId)).status === 'off') await this.startServer(serverId);

    await this.waitForStatus(serverId, 'running');
    await this.waitForSsh(serverId);
  }

  async getMetrics(serverId: string, { from, to, stepSeconds }: CloudMetricQuery): Promise<CloudMetricChart[]> {
    const { metrics } = await this.api.request<{ metrics?: { time_series?: HetznerTimeSeries } }>(
      'GET',
      `${serverPath(serverId)}/metrics`,
      {
        params: {
          type: HETZNER_METRIC_TYPES,
          start: from.toISOString(),
          end: to.toISOString(),
          step: stepSeconds,
        },
      },
    );

    return toMetricCharts(metrics?.time_series);
  }

  /** An empty key creates nothing: tokens that may write get "invalid input", others "forbidden". */
  async verifyCredentials(): Promise<CloudCredentialCheck> {
    const codeOf = async (call: Promise<unknown>): Promise<string | undefined> =>
      await call.then(
        () => undefined,
        (error: CloudProviderError) => error.code,
      );
    const readError = await codeOf(this.api.request('GET', '/servers', { params: { per_page: 1 } }));

    if (readError) return readError === 'credentials' || readError === 'forbidden' ? 'rejected' : 'unreachable';

    switch (await codeOf(this.api.request('POST', '/ssh_keys', { data: {} }))) {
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

  private async fetchServer(serverId: string): Promise<HetznerServer> {
    const { server } = await this.api.request<{ server?: HetznerServer }>('GET', serverPath(serverId));

    if (!server) throw new CloudProviderError('failed', 'Hetzner returned no server');

    return server;
  }

  private async power(serverId: string, action: 'poweron' | 'poweroff' | 'reboot'): Promise<void> {
    await this.api.request('POST', `${serverPath(serverId)}/actions/${action}`, { data: {} });
  }

  private async waitForStatus(serverId: string, status: string): Promise<void> {
    await pollUntil(async () => ((await this.fetchServer(serverId)).status === status ? true : undefined), {
      intervalMs: this.api.pollIntervalMs,
      timeoutMs: POWER_TIMEOUT_MS,
      description: `the Hetzner server to be ${status}`,
    });
  }

  private async waitForSsh(serverId: string): Promise<void> {
    const { publicIp } = await this.getServer(serverId);

    if (!publicIp) return;

    await waitForTcpPort(publicIp, 22, { timeoutMs: SSH_TIMEOUT_MS }).catch((error: Error) =>
      this.options.warn?.(`SSH is not reachable yet after the change of the server type: ${error.message}`),
    );
  }

  /** With a key at creation Hetzner sends no root password. Without it the key in the user data still works. */
  private async addTemporaryKey(serverName: string, publicKey: string): Promise<number | undefined> {
    try {
      const { ssh_key } = await this.api.request<{ ssh_key?: { id?: number } }>('POST', '/ssh_keys', {
        data: { name: `${serverName}-${Date.now().toString(36)}`, public_key: publicKey },
      });

      return ssh_key?.id;
    } catch (error) {
      this.options.warn?.(`The SSH key was not registered, only the user data has it: ${(error as Error).message}`);

      return undefined;
    }
  }

  /** The server has its own copy. */
  private async removeTemporaryKey(id: number): Promise<void> {
    await this.api
      .request('DELETE', `/ssh_keys/${id}`)
      .catch((error: Error) => this.options.warn?.(`The temporary SSH key ${id} was not removed: ${error.message}`));
  }
}
