import { randomUUID } from 'node:crypto';

import { getTenantIdOrDefault, runWithTenantId } from '@forepath/shared/backend/util-http-context';
import { Injectable } from '@nestjs/common';

import { ContainerSwarmsRepository } from '../../repositories/container-swarms.repository';

const LEASE_MS = 120_000;
const LEASE_RENEW_MS = 40_000;
/** A request waits up to 15 seconds for the pass that runs. */
const EXCLUSIVE_ATTEMPTS = 15;
const EXCLUSIVE_RETRY_MS = 1_000;

/** One process works on a swarm at a time. */
@Injectable()
export class ContainerSwarmLeaseService {
  constructor(private readonly swarms: ContainerSwarmsRepository) {}

  /** Work that must not happen during a pass; null: the current pass takes too long. */
  async exclusively<T>(swarmId: string, work: () => Promise<T>, attempts = EXCLUSIVE_ATTEMPTS): Promise<T | null> {
    for (let left = attempts; left > 0; left--) {
      const result = await this.withLease(swarmId, work);

      if (result !== 'busy') return result;

      await new Promise((resolve) => setTimeout(resolve, EXCLUSIVE_RETRY_MS));
    }

    return null;
  }

  async withLease<T>(swarmId: string, work: () => Promise<T>): Promise<T | 'busy'> {
    const token = randomUUID();

    if (!(await this.swarms.lease(swarmId, token, LEASE_MS))) {
      return (await this.swarms.findById(swarmId)) ? 'busy' : (null as T);
    }

    const tenantId = getTenantIdOrDefault();
    const renew = setInterval(() => {
      void runWithTenantId(tenantId, () => this.swarms.lease(swarmId, token, LEASE_MS)).catch(() => undefined);
    }, LEASE_RENEW_MS);

    renew.unref?.();

    try {
      return await work();
    } finally {
      clearInterval(renew);
      await this.swarms.release(swarmId, token);
    }
  }
}
