import { getRequiredTenantId } from '@forepath/decabill/backend/util-tenant-query';
import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { IsNull, LessThan, QueryFailedError, Repository } from 'typeorm';

import type { AntivirusScanEntity as AntivirusScanRow, AntivirusScanFinding } from '../entities/antivirus-scan.entity';
import { AntivirusScanEntity } from '../entities/antivirus-scan.entity';

/** Another scan of the service is already `running` (partial unique index `uq_billing_antivirus_scans_item_running`). */
export class AntivirusScanAlreadyRunningError extends Error {
  constructor() {
    super('A scan is already running on this service');
    this.name = 'AntivirusScanAlreadyRunningError';
  }
}

/** Result fields written when a scan leaves `running`. */
export type AntivirusScanResult = Pick<
  AntivirusScanRow,
  'status' | 'finishedAt' | 'exitCode' | 'warnings' | 'infectedFiles' | 'scannedFiles'
>;

function isUniqueViolation(error: unknown): boolean {
  return (
    error instanceof QueryFailedError &&
    (error as QueryFailedError & { driverError?: { code?: string } }).driverError?.code === '23505'
  );
}

@Injectable()
export class AntivirusScansRepository {
  constructor(
    @InjectRepository(AntivirusScanEntity)
    private readonly repository: Repository<AntivirusScanEntity>,
  ) {}

  /** Inserts a scan; a second `running` scan of the same service throws {@link AntivirusScanAlreadyRunningError}. */
  async create(input: Omit<AntivirusScanEntity, 'tenantId' | 'createdAt' | 'updatedAt'>): Promise<AntivirusScanEntity> {
    try {
      await this.repository.insert({ ...input, tenantId: getRequiredTenantId() });
    } catch (error: unknown) {
      if (isUniqueViolation(error)) {
        throw new AntivirusScanAlreadyRunningError();
      }

      throw error;
    }

    return this.repository.create({ ...input, tenantId: getRequiredTenantId() });
  }

  async findById(itemId: string, id: string): Promise<AntivirusScanEntity | null> {
    return await this.repository.findOne({
      where: { id, subscriptionItemId: itemId, tenantId: getRequiredTenantId() },
    });
  }

  /** Any scan with this id (host scans are keyed by their run id; ids are UUIDs). */
  async findAnyById(id: string): Promise<AntivirusScanEntity | null> {
    return await this.repository.findOne({ where: { id, tenantId: getRequiredTenantId() } });
  }

  async listByItem(itemId: string, limit: number): Promise<AntivirusScanEntity[]> {
    return await this.repository.find({
      where: { subscriptionItemId: itemId, tenantId: getRequiredTenantId() },
      order: { startedAt: 'DESC' },
      take: limit,
    });
  }

  /**
   * Whether the service has open findings: `detected` findings of finished scans not superseded by a later completed
   * full scan (same rule as `countOpenAntivirusFindings` and the `decabill.services.antivirus_threats` to-do; no scan
   * window, so the threat notification and the to-do always agree).
   */
  async hasOpenFindings(itemId: string): Promise<boolean> {
    const rows = (await this.repository.query(
      `SELECT 1 FROM billing_antivirus_scans f
        WHERE f.tenant_id = $1 AND f.subscription_item_id = $2 AND f.status <> 'running'
          AND f.findings @> '[{"state":"detected"}]'::jsonb
          AND NOT EXISTS (
            SELECT 1 FROM billing_antivirus_scans later
             WHERE later.tenant_id = f.tenant_id AND later.subscription_item_id = f.subscription_item_id
               AND later.status = 'completed' AND later.paths = '[]'::jsonb AND later.started_at > f.started_at
          )
        LIMIT 1`,
      [getRequiredTenantId(), itemId],
    )) as unknown[];

    return Array.isArray(rows) && rows.length > 0;
  }

  async findRunningByItem(itemId: string): Promise<AntivirusScanEntity[]> {
    return await this.repository.find({
      where: { subscriptionItemId: itemId, tenantId: getRequiredTenantId(), status: 'running' },
    });
  }

  /**
   * Moves a running scan to its result, atomically: true only for the caller that won (the collect job and a console
   * poll may finish the same scan at once; only the winner reads and stores the findings).
   */
  async claimResult(id: string, result: AntivirusScanResult): Promise<boolean> {
    const update = await this.repository.update({ id, tenantId: getRequiredTenantId(), status: 'running' }, result);

    return (update.affected ?? 0) > 0;
  }

  /** Findings of a finished scan (written by the winner of {@link claimResult}). */
  async saveFindings(
    id: string,
    values: {
      findings: AntivirusScanFinding[];
      findingsTruncated: boolean;
      rejectedRecords: number;
      infectedFiles: number;
    },
  ): Promise<void> {
    await this.repository.update({ id, tenantId: getRequiredTenantId() }, values);
  }

  /** Replaces one finding in place (jsonb element), so two actions on the same scan do not overwrite each other. */
  async updateFinding(id: string, index: number, finding: AntivirusScanFinding): Promise<boolean> {
    const result = await this.repository
      .createQueryBuilder()
      .update(AntivirusScanEntity)
      .set({ findings: () => `jsonb_set("findings", ARRAY[CAST(:index AS text)], CAST(:finding AS jsonb))` })
      .where('id = :id AND tenant_id = :tenantId AND ("findings" -> CAST(:position AS int)) ->> \'id\' = :findingId', {
        id,
        tenantId: getRequiredTenantId(),
        position: index,
        findingId: finding.id,
      })
      .setParameters({ index: String(index), finding: JSON.stringify(finding) })
      .execute();

    return (result.affected ?? 0) > 0;
  }

  /** Marks a failed start (the row was created, the host refused). */
  async markFailed(id: string): Promise<void> {
    await this.repository.update(
      { id, tenantId: getRequiredTenantId(), status: 'running' },
      { status: 'failed', finishedAt: new Date(), notifiedAt: new Date() },
    );
  }

  /** Claims the result notification of a scan; true only for the first caller (collect job vs. console poll). */
  async claimNotification(id: string): Promise<boolean> {
    const result = await this.repository.update(
      { id, tenantId: getRequiredTenantId(), notifiedAt: IsNull() },
      { notifiedAt: new Date() },
    );

    return (result.affected ?? 0) > 0;
  }

  /** Retention for the whole tenant (also services whose add-on or subscription ended). */
  async deleteAllOlderThan(before: Date): Promise<void> {
    await this.repository.delete({ tenantId: getRequiredTenantId(), startedAt: LessThan(before) });
  }

  async deleteOlderThan(itemId: string, before: Date): Promise<void> {
    await this.repository.delete({
      subscriptionItemId: itemId,
      tenantId: getRequiredTenantId(),
      startedAt: LessThan(before),
    });
  }
}
