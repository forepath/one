import { getRequiredTenantId } from '@forepath/decabill/backend/util-tenant-query';
import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';

import { InterconnectSummaryEntity } from '../entities/interconnect-summary.entity';

export type InterconnectSummaryPatch = Partial<
  Omit<InterconnectSummaryEntity, 'itemId' | 'tenantId' | 'subscriptionId' | 'updatedAt'>
>;

@Injectable()
export class InterconnectSummariesRepository {
  constructor(
    @InjectRepository(InterconnectSummaryEntity)
    private readonly repository: Repository<InterconnectSummaryEntity>,
  ) {}

  async findByItemId(itemId: string): Promise<InterconnectSummaryEntity | null> {
    return await this.repository.findOne({ where: { itemId, tenantId: getRequiredTenantId() } });
  }

  async findByItemIds(itemIds: readonly string[]): Promise<InterconnectSummaryEntity[]> {
    if (itemIds.length === 0) return [];

    return await this.repository.find({ where: { itemId: In([...itemIds]), tenantId: getRequiredTenantId() } });
  }

  /** Servers of the tenant whose Interconnect tooling is not installed yet (a join to resume after a restart). */
  async findWithoutTooling(limit = 500): Promise<Array<{ itemId: string; subscriptionId: string }>> {
    const rows = await this.repository.find({
      select: { itemId: true, subscriptionId: true },
      where: { toolingInstalled: false, tenantId: getRequiredTenantId() },
      take: limit,
    });

    return rows.map((row) => ({ itemId: row.itemId, subscriptionId: row.subscriptionId }));
  }

  /** Item and subscription of every summary of the tenant (housekeeping; bounded). */
  async findAllItems(limit = 2000): Promise<Array<{ itemId: string; subscriptionId: string }>> {
    const rows = await this.repository.find({
      select: { itemId: true, subscriptionId: true },
      where: { tenantId: getRequiredTenantId() },
      take: limit,
    });

    return rows.map((row) => ({ itemId: row.itemId, subscriptionId: row.subscriptionId }));
  }

  /** Creates the row on first use, then applies the patch. */
  async upsert(itemId: string, subscriptionId: string, patch: InterconnectSummaryPatch): Promise<void> {
    const tenantId = getRequiredTenantId();
    const existing = await this.repository.findOne({ where: { itemId, tenantId } });

    if (existing) {
      if (Object.keys(patch).length > 0) await this.repository.update({ itemId, tenantId }, patch);

      return;
    }

    await this.repository.save(
      this.repository.create({
        itemId,
        tenantId,
        subscriptionId,
        toolingInstalled: false,
        publicKey: null,
        wireguardAvailable: true,
        frrInstalled: false,
        frrForeign: false,
        dockerDetected: false,
        firewallBackend: null,
        publicIpv4: null,
        publicIpv6: null,
        privateNetworks: [],
        primaryNetworks: [],
        hostWarnings: [],
        appliedHash: null,
        lastCollectedAt: null,
        lastReconciledAt: null,
        error: null,
        ...patch,
      }),
    );
  }

  async deleteByItemId(itemId: string): Promise<void> {
    await this.repository.delete({ itemId, tenantId: getRequiredTenantId() });
  }
}
