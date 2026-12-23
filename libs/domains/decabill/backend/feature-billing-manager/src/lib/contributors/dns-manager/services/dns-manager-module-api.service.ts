import { Injectable } from '@nestjs/common';

import type { DnsOwnedRecordEntity } from '../entities/dns-owned-record.entity';

import {
  DnsManagerService,
  type DnsManagerActor,
  type DnsManagerOverview,
  type DnsRecordOwner,
  type DnsRecordView,
} from './dns-manager.service';

/**
 * Internal API for add-ons that publish hostnames through the DNS Manager (e.g. the Application Store). Records
 * created here carry the caller as owner: the DNS Manager lists them read-only and refuses changes to them. Access is
 * checked for the actor the owner acts for (customer: writable grant, quota; admin: always), like in the DNS Manager.
 */
@Injectable()
export class DnsManagerModuleApi {
  constructor(private readonly dnsManager: DnsManagerService) {}

  async isEnabled(subscriptionId: string): Promise<boolean> {
    return await this.dnsManager.isEnabled(subscriptionId);
  }

  /** Grants and offers of the service as the actor sees them (for hostname pickers). */
  async overview(subscriptionId: string, itemId: string, actor: DnsManagerActor): Promise<DnsManagerOverview> {
    return await this.dnsManager.getOverview(subscriptionId, itemId, actor);
  }

  async ensureOwnedRecord(
    subscriptionId: string,
    itemId: string,
    owner: DnsRecordOwner,
    input: { grantId: string; type: 'A' | 'AAAA' | 'CNAME'; name: string; content: string; ttl?: number },
    actor: DnsManagerActor,
  ): Promise<DnsRecordView> {
    return await this.dnsManager.ensureOwnedRecord(subscriptionId, itemId, owner, input, actor);
  }

  async removeOwnedRecords(subscriptionId: string, owner: { module: string; ref?: string }): Promise<number> {
    return await this.dnsManager.removeOwnedRecords(subscriptionId, owner);
  }

  async listOwnedRecords(subscriptionId: string, ownerModule: string): Promise<DnsOwnedRecordEntity[]> {
    return await this.dnsManager.listOwnedRecords(subscriptionId, ownerModule);
  }

  async deleteOwnedRows(itemId: string, ownerModule: string): Promise<void> {
    await this.dnsManager.deleteOwnedRows(itemId, ownerModule);
  }
}

export type { DnsRecordOwner, DnsRecordView } from './dns-manager.service';
