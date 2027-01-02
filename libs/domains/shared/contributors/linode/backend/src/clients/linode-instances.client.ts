import {
  CloudProviderError,
  createOrRecover,
  pollUntil,
  requirePattern,
} from '@forepath/shared/backend/util-cloud-providers';

import { LINODE_ID, POWER_TIMEOUT_MS, RESIZE_TIMEOUT_MS } from '../constants/linode.constants';
import type { LinodeDisk, LinodeInstance } from '../types/linode.types';

import { LinodeApiClient } from './linode-api.client';

/** Servers with their disks, and waiting for what runs on them in the background. */
export class LinodeInstancesClient {
  constructor(
    private readonly api: LinodeApiClient,
    private readonly pollIntervalMs: number,
  ) {}

  /** Labels are unique per account: when the answer gets lost, the server is found by its label. */
  async createInstance(request: { label: string }): Promise<string> {
    return await createOrRecover(
      async () => {
        const { data } = await this.api.request<LinodeInstance>('POST', '/linode/instances', {
          data: request,
        });

        if (!data.id) {
          throw new CloudProviderError('failed', 'Akamai (Linode) returned no server id');
        }

        return String(data.id);
      },
      async () => {
        const id = (await this.api.listAll<LinodeInstance>('/linode/instances')).find(
          (instance) => instance.label === request.label,
        )?.id;

        return id === undefined ? undefined : String(id);
      },
      this.pollIntervalMs,
    );
  }

  instancePath(serverId: string): string {
    return `/linode/instances/${requirePattern(serverId, LINODE_ID, 'server id')}`;
  }

  async fetchInstance(serverId: string): Promise<LinodeInstance> {
    return (await this.api.request<LinodeInstance>('GET', this.instancePath(serverId))).data;
  }

  async power(serverId: string, action: 'boot' | 'shutdown' | 'reboot'): Promise<void> {
    await this.api.request('POST', `${this.instancePath(serverId)}/${action}`, { data: {} });
  }

  async waitForStatus(serverId: string, status: string): Promise<void> {
    await pollUntil(async () => ((await this.fetchInstance(serverId)).status === status ? true : undefined), {
      intervalMs: this.pollIntervalMs,
      timeoutMs: POWER_TIMEOUT_MS,
      description: `the Linode to be ${status}`,
    });
  }

  async waitForSettled(serverId: string, timeoutMs: number): Promise<LinodeInstance> {
    return await pollUntil(
      async () => {
        const instance = await this.fetchInstance(serverId);

        return instance.status === 'running' || instance.status === 'offline' ? instance : undefined;
      },
      { intervalMs: this.pollIntervalMs, timeoutMs, description: 'the Linode to be ready' },
    );
  }

  async shrinkDiskTo(path: string, targetMb: number): Promise<void> {
    const disks = await this.api.listAll<LinodeDisk>(`${path}/disks`);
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
    await this.api.request('POST', `${diskPath}/resize`, { data: { size } });
    await pollUntil(
      async () => {
        const { data } = await this.api.request<LinodeDisk>('GET', diskPath);

        return data.status === 'ready' && data.size === size ? true : undefined;
      },
      { intervalMs: this.pollIntervalMs, timeoutMs: RESIZE_TIMEOUT_MS, description: 'the disk to shrink' },
    );
  }

  /** Waits until the server has the type and runs or is off again. */
  async waitForType(serverId: string, serverType: string): Promise<void> {
    await pollUntil(
      async () => {
        const instance = await this.fetchInstance(serverId);

        return instance.type === serverType && ['running', 'offline'].includes(instance.status) ? true : undefined;
      },
      { intervalMs: this.pollIntervalMs, timeoutMs: RESIZE_TIMEOUT_MS, description: 'the Linode type change' },
    );
  }
}
