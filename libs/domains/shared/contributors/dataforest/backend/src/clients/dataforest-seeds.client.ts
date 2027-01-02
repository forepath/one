import { randomUUID } from 'node:crypto';

import { CloudProviderError, delay, pollUntil, requirePattern } from '@forepath/shared/backend/util-cloud-providers';

import { CREATE_ATTEMPTS, DELETE_TIMEOUT_MS, RESIZE_TIMEOUT_MS, UUID } from '../constants/dataforest.constants';
import type { DataforestAction, DataforestSeed } from '../types/dataforest.types';
import { isFailed } from '../utils/dataforest.utils';

import { DataforestApiClient } from './dataforest-api.client';

/** Servers ("Seeds") and the actions that run on them in the background. */
export class DataforestSeedsClient {
  constructor(
    private readonly api: DataforestApiClient,
    private readonly pollIntervalMs: number,
  ) {}

  /** Every attempt repeats the same idempotency key: a lost answer never leads to a second server. */
  async createSeed(request: unknown): Promise<string> {
    const headers = { 'Idempotency-Key': randomUUID() };

    for (let attempt = 1; ; attempt++) {
      try {
        const { data } = await this.api.request<DataforestSeed & DataforestAction>('POST', '/seeds', {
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

  /** Waits until the server is gone; a missing one counts as deleted. */
  async deleteSeed(serverId: string): Promise<void> {
    const path = this.seedPath(serverId);
    let actionId: string | undefined;
    let isAccepted = false;

    await pollUntil(
      async () => {
        try {
          if (!isAccepted) {
            const { data } = await this.api.request<DataforestAction>('DELETE', path);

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

  /** Starts an action, waiting while another one still runs on the server. */
  async runAction(serverId: string, action: { type: string; plan?: string }, busyTimeoutMs: number): Promise<string> {
    const path = `${this.seedPath(serverId)}/actions`;

    return await pollUntil(
      async () => {
        try {
          const { data } = await this.api.request<DataforestAction>('POST', path, { data: action });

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

  async waitForResize(serverId: string, actionId: string, serverType: string): Promise<void> {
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
  }

  async fetchSeed(serverId: string): Promise<DataforestSeed> {
    const { data } = await this.api.request<DataforestSeed>('GET', this.seedPath(serverId));

    if (!data?.id) {
      throw new CloudProviderError('failed', 'dataforest returned no server');
    }

    return data;
  }

  async fetchAction(serverId: string, actionId: string): Promise<DataforestAction> {
    return (
      await this.api.request<DataforestAction>(
        'GET',
        `${this.seedPath(serverId)}/actions/${requirePattern(actionId, UUID, 'dataforest action id')}`,
      )
    ).data;
  }

  seedPath(serverId: string): string {
    return `/seeds/${requirePattern(serverId, UUID, 'server id')}`;
  }
}
