import { getTenantIdOrDefault, runWithTenantId } from '@forepath/shared/backend/util-http-context';
import { Injectable, Logger } from '@nestjs/common';

import { DEBOUNCE_MS } from '../../constants/interconnect-queue.constants';
import { BUSY_RETRY_MS } from '../../constants/interconnect-queue.constants';
import { INTERCONNECT_SETTINGS } from '../../constants/interconnect.settings';
import { InterconnectMembersRepository } from '../../repositories/interconnect-members.repository';
import { InterconnectPeeringsRepository } from '../../repositories/interconnect-peerings.repository';
import type { InterconnectReconcileOutcome } from '../../types/interconnect-reconcile.types';
import { conflictMessage } from '../../utils/interconnect-errors.utils';

/** Servers that have to be brought in line soon: one at a time per server, a few at once. */
@Injectable()
export class InterconnectQueueService {
  private readonly logger = new Logger(InterconnectQueueService.name);
  private reconcile: ((itemId: string) => Promise<InterconnectReconcileOutcome>) | null = null;
  private readonly timers = new Map<string, NodeJS.Timeout>();
  private readonly running = new Set<string>();
  private readonly rerun = new Set<string>();
  private active = 0;
  private readonly waiters: (() => void)[] = [];

  constructor(
    private readonly membersRepository: InterconnectMembersRepository,
    private readonly peeringsRepository: InterconnectPeeringsRepository,
  ) {}

  /** What the queue runs for a server. */
  setReconcile(reconcile: (itemId: string) => Promise<InterconnectReconcileOutcome>): void {
    this.reconcile = reconcile;
  }

  onModuleDestroy(): void {
    for (const timer of this.timers.values()) clearTimeout(timer);

    this.timers.clear();
  }

  /** Reconciles the servers soon (debounced per server, bounded concurrency, in the caller's tenant). */
  trigger(itemIds: Iterable<string>, delayMs = DEBOUNCE_MS): void {
    const tenantId = getTenantIdOrDefault();

    for (const itemId of new Set(itemIds)) {
      const key = `${tenantId}:${itemId}`;
      const existing = this.timers.get(key);

      if (existing) clearTimeout(existing);

      const timer = setTimeout(() => {
        this.timers.delete(key);
        void runWithTenantId(tenantId, () => this.reconcileNow(key, itemId));
      }, delayMs);

      timer.unref?.();
      this.timers.set(key, timer);
    }
  }

  /** Reconciles every server of a network (and the gateways of its active peerings). */
  async triggerNetwork(networkId: string): Promise<void> {
    this.trigger(await this.itemIdsOfNetworks([networkId]));
  }

  /** Server items of the networks and of the gateways of their active peerings. */
  async itemIdsOfNetworks(networkIds: readonly string[]): Promise<string[]> {
    const members = await this.membersRepository.listByNetworkIds(networkIds);
    const peerings = await this.peeringsRepository.listActiveByNetworkIds(networkIds);
    const gatewayIds = peerings.flatMap((peering) =>
      [peering.gatewayAMemberId, peering.gatewayBMemberId].filter((id): id is string => !!id),
    );
    const gateways = await this.membersRepository.listByIds(gatewayIds);

    return [...new Set([...members, ...gateways].map((member) => member.itemId).filter((id): id is string => !!id))];
  }

  async reconcileNow(key: string, itemId: string): Promise<void> {
    if (this.running.has(key)) {
      this.rerun.add(key);

      return;
    }

    this.running.add(key);
    await this.acquire();

    try {
      const outcome = (await this.reconcile?.(itemId)) ?? 'skipped';

      if (outcome === 'busy') this.trigger([itemId], BUSY_RETRY_MS);
    } catch (error: unknown) {
      this.logger.warn(`Interconnect reconcile of item ${itemId} failed: ${conflictMessage(error)}`);
    } finally {
      this.release();
      this.running.delete(key);

      if (this.rerun.delete(key)) this.trigger([itemId]);
    }
  }

  private async acquire(): Promise<void> {
    if (this.active < Math.max(1, INTERCONNECT_SETTINGS.values.collectConcurrency)) {
      this.active += 1;

      return;
    }

    await new Promise<void>((resolve) => this.waiters.push(resolve));
    this.active += 1;
  }

  private release(): void {
    this.active = Math.max(0, this.active - 1);
    this.waiters.shift()?.();
  }
}
