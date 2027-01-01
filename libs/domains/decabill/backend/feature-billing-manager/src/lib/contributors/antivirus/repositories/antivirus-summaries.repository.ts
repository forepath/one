import { getRequiredTenantId } from '@forepath/decabill/backend/util-tenant-query';
import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';

import { AntivirusSummaryEntity } from '../entities/antivirus-summary.entity';

export interface AntivirusSummaryInput {
  itemId: string;
  subscriptionId: string;
  installed: boolean;
  engineVersion: string | null;
  signatureVersion: string | null;
  signaturesUpdatedAt: Date | null;
  daemonActive: boolean;
  /** The host runs in daemon mode (absent: kept). */
  daemonExpected?: boolean;
  quarantineCount: number;
  lastCollectedAt: Date;
  /** Only set when a scan finished (keeps the previous values otherwise). */
  lastScan?: { at: Date; infectedFiles: number };
}

@Injectable()
export class AntivirusSummariesRepository {
  constructor(
    @InjectRepository(AntivirusSummaryEntity)
    private readonly repository: Repository<AntivirusSummaryEntity>,
  ) {}

  async findByItemId(itemId: string): Promise<AntivirusSummaryEntity | null> {
    return await this.repository.findOne({ where: { itemId, tenantId: getRequiredTenantId() } });
  }

  async upsert(input: AntivirusSummaryInput): Promise<void> {
    const tenantId = getRequiredTenantId();
    const existing = await this.repository.findOne({ where: { itemId: input.itemId, tenantId } });
    const entity =
      existing ??
      this.repository.create({
        itemId: input.itemId,
        tenantId,
        subscriptionId: input.subscriptionId,
        lastScanAt: null,
        lastInfectedCount: 0,
      });

    entity.subscriptionId = input.subscriptionId;
    entity.installed = input.installed;
    entity.engineVersion = input.engineVersion;
    entity.signatureVersion = input.signatureVersion;
    entity.signaturesUpdatedAt = input.signaturesUpdatedAt;
    entity.daemonActive = input.daemonActive;

    if (input.daemonExpected !== undefined) {
      entity.daemonExpected = input.daemonExpected;
    }

    entity.quarantineCount = input.quarantineCount;
    entity.lastCollectedAt = input.lastCollectedAt;

    if (input.lastScan) {
      entity.lastScanAt = input.lastScan.at;
      entity.lastInfectedCount = input.lastScan.infectedFiles;
    }

    await this.repository.save(entity);
  }

  async recordScanResult(itemId: string, at: Date, infectedFiles: number): Promise<void> {
    await this.repository.update(
      { itemId, tenantId: getRequiredTenantId() },
      { lastScanAt: at, lastInfectedCount: infectedFiles },
    );
  }
}
