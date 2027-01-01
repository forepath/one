import { randomUUID } from 'node:crypto';

import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';

import { isUniqueConstraintViolation } from '../../../utils/postgres-unique-violation.util';
import { BACKUP_MAX_TARGETS_PER_CUSTOMER, type BackupErrorCode } from '../constants/backup-manager.constants';
import type { BackupTargetDto, CreateBackupTargetDto, UpdateBackupTargetDto } from '../dto/backup-manager.dto';
import type { BackupTargetEntity } from '../entities/backup-target.entity';
import { BackupPlansRepository } from '../repositories/backup-plans.repository';
import { BackupRestoresRepository } from '../repositories/backup-restores.repository';
import { BackupRunsRepository } from '../repositories/backup-runs.repository';
import { BackupSetsRepository } from '../repositories/backup-sets.repository';
import { BackupTargetsRepository } from '../repositories/backup-targets.repository';
import { BACKUP_TARGET_OK_MARKER, buildBackupTargetTestScript } from '../utils/backup-host-script.utils';
import { backupErrorOfExit, parseBackupHostResult } from '../utils/backup-parse.utils';
import {
  hostKeyFingerprints,
  isSameSftpServer,
  normalizeTargetConfig,
  normalizeTargetCredentials,
  sftpServer,
  targetAddress,
} from '../utils/backup-target-input.utils';
import { buildTargetEnv, isUnencryptedTarget, targetLocation } from '../utils/backup-target.utils';

import { BackupAccessService, backupConflict, type BackupActor } from './backup-access.service';
import { BackupEventsService } from './backup-events.service';
import { BackupHostService } from './backup-host.service';

const TEST_TIMEOUT_MS = 100_000;

/** Backup targets of customers. Credentials are write-only: they go in, are used on the customer's servers, never out. */
@Injectable()
export class BackupTargetsService {
  constructor(
    private readonly targets: BackupTargetsRepository,
    private readonly plans: BackupPlansRepository,
    private readonly sets: BackupSetsRepository,
    private readonly runs: BackupRunsRepository,
    private readonly restores: BackupRestoresRepository,
    private readonly access: BackupAccessService,
    private readonly host: BackupHostService,
    private readonly events: BackupEventsService,
  ) {}

  async list(actor: BackupActor, userId?: string): Promise<BackupTargetDto[]> {
    const rows =
      actor.asAdmin && !userId
        ? await this.targets.findAll()
        : await this.targets.findByUser(this.access.ownerOf(actor, userId));

    return await Promise.all(rows.map((row) => this.toDto(row)));
  }

  async get(id: string, actor: BackupActor): Promise<BackupTargetDto> {
    return await this.toDto(await this.require(id, actor));
  }

  async create(dto: CreateBackupTargetDto, actor: BackupActor): Promise<BackupTargetDto> {
    const userId = this.access.ownerOf(actor, dto.userId);

    await this.access.assertAvailable(actor);

    // Admins name the customer: it must be one of this tenant with a service that has the add-on.
    if (actor.asAdmin && (await this.access.servicesOf(userId)).length === 0) {
      throw new BadRequestException('This customer has no service with backups');
    }

    const count = await this.targets.countByUser(userId);

    if (count >= BACKUP_MAX_TARGETS_PER_CUSTOMER) {
      throw backupConflict('too_many_targets', `At most ${BACKUP_MAX_TARGETS_PER_CUSTOMER} backup targets are allowed`);
    }

    const data = {
      userId,
      name: dto.name.trim(),
      type: dto.type,
      config: normalizeTargetConfig(dto.type, dto.config),
      credentials: normalizeTargetCredentials(dto.type, dto.credentials),
      status: 'unverified' as const,
      createdByUserId: actor.actorUserId ?? null,
    };
    const hasDefault = (await this.targets.findDefault(userId)) !== null;
    let row: BackupTargetEntity;

    try {
      row = await this.targets.create({ ...data, isDefault: !hasDefault });
    } catch (error) {
      // Two first targets at the same time: only one becomes the default.
      if (!isUniqueConstraintViolation(error)) throw error;

      row = await this.targets.create({ ...data, isDefault: false });
    }

    if (dto.isDefault && !row.isDefault) {
      await this.targets.setDefault(userId, row.id);
      row.isDefault = true;
    }

    await this.audit(row, actor, 'create');

    return await this.toDto(row);
  }

  async update(id: string, dto: UpdateBackupTargetDto, actor: BackupActor): Promise<BackupTargetDto> {
    const row = await this.require(id, actor);

    await this.access.assertAvailable(actor);

    const before = targetAddress(row.config);

    if (dto.name !== undefined) row.name = dto.name.trim();

    if (dto.config) {
      const config = normalizeTargetConfig(row.type, dto.config);

      // Stored secrets are only ever sent to the server they were entered for.
      if (targetAddress(config) !== before && Object.values(row.credentials).some(Boolean) && !hasNewCredentials(dto)) {
        throw new BadRequestException({
          statusCode: 400,
          error: 'Bad Request',
          code: 'credentials_required',
          message: 'Enter the login data again when the address of the target changes',
        });
      }

      if (row.type === 'sftp' && !dto.config.hostKeys) {
        config.hostKeys = isSameSftpServer(config, row.config) ? row.config.hostKeys : [];
      }

      row.config = config;
    }

    if (dto.credentials) row.credentials = normalizeTargetCredentials(row.type, dto.credentials, row.credentials);

    if (dto.config || dto.credentials) {
      row.status = 'unverified';
      row.lastError = null;
    }

    const saved = await this.targets.save(row);

    await this.audit(saved, actor, 'update');

    return await this.toDto(saved);
  }

  async setDefault(id: string, actor: BackupActor): Promise<BackupTargetDto> {
    const row = await this.require(id, actor);

    await this.access.assertAvailable(actor);
    await this.targets.setDefault(row.userId, row.id);
    row.isDefault = true;
    await this.audit(row, actor, 'set_default');

    return await this.toDto(row);
  }

  /**
   * Forgets the target and the backups listed on it; the data on the target itself is not touched. Refused while a
   * backup or restore uses it. The next target (oldest first) becomes the default when the default goes.
   */
  async remove(id: string, actor: BackupActor): Promise<void> {
    const row = await this.require(id, actor);
    const plans = await this.plans.findByUser(row.userId);

    if (plans.some((plan) => plan.targetId === row.id)) {
      throw backupConflict('target_in_use', 'Backup plans use this target. Choose another target for them first.');
    }

    if ((await this.countRuns(row.id)).open > 0 || (await this.restores.countOpen({ userId: row.userId })) > 0) {
      throw backupConflict('target_busy', 'A backup or restore is using this target');
    }

    await this.targets.delete(row.id);

    if (row.isDefault) {
      const [next] = (await this.targets.findByUser(row.userId)).sort(
        (a, b) => a.createdAt.getTime() - b.createdAt.getTime(),
      );

      if (next) {
        await this.targets.setDefault(row.userId, next.id);
      } else {
        await this.announceMissing(row.userId, plans);
      }
    }

    await this.audit(row, actor, 'delete');
  }

  /** Writes, reads and deletes a small file from one of the customer's own servers (never from Decabill). */
  async test(id: string, itemId: string, actor: BackupActor): Promise<BackupTargetDto> {
    const row = await this.require(id, actor);
    const context = await this.access.assertOwnItem(itemId, row.userId);
    const runId = randomUUID();
    let error: BackupErrorCode | null = 'server_unreachable';

    try {
      const result = await this.host.run(
        context.item,
        buildBackupTargetTestScript(runId, targetLocation(row, 'decabill-backups')),
        { input: buildTargetEnv(row), timeoutMs: TEST_TIMEOUT_MS },
      );

      error =
        result.code === 0 && result.stdout.includes(BACKUP_TARGET_OK_MARKER)
          ? null
          : backupErrorOfExit(result.code, 'target_unreachable');

      const { hostKeys } = parseBackupHostResult(result.stdout, runId);

      if (!error && hostKeys.length > 0 && row.type === 'sftp' && !row.config.hostKeys?.length) {
        await this.targets.pinHostKeys(row.id, sftpServer(row.config), hostKeys);
      }
    } catch {
      error = 'server_unreachable';
    }

    // An unreachable server says nothing about the target.
    if (error !== 'server_unreachable' && error !== 'tools_missing') {
      row.status = error ? 'failed' : 'verified';
      row.lastVerifiedAt = error ? row.lastVerifiedAt : new Date();
      row.lastError = error;
      await this.targets.update(row.id, {
        status: row.status,
        lastVerifiedAt: row.lastVerifiedAt,
        lastError: row.lastError,
      });
    } else {
      throw backupConflict(error, 'The server could not run the connection test. Try again later.');
    }

    // Read again: the target may have been changed during the test.
    return await this.toDto(await this.require(id, actor));
  }

  private async announceMissing(
    userId: string,
    plans: Awaited<ReturnType<BackupPlansRepository['findByUser']>>,
  ): Promise<void> {
    const waiting = new Set(plans.filter((plan) => plan.enabled).map((plan) => plan.subscriptionItemId));

    for (const item of await this.access.servicesOf(userId)) {
      if (!waiting.has(item.id)) continue;

      this.events.targetMissing(userId, {
        subscriptionId: item.subscriptionId,
        itemId: item.id,
        serviceName: item.displayName?.trim() || item.hostname?.trim() || item.id,
      });
    }
  }

  private async countRuns(targetId: string): Promise<{ usable: number; open: number }> {
    const setIds = await this.sets.findIdsByTarget(targetId);

    return setIds.length === 0
      ? { usable: 0, open: 0 }
      : {
          usable: (await this.runs.findUsableBySets(setIds)).length,
          open: await this.runs.countOpen({ setIds }),
        };
  }

  private async require(id: string, actor: BackupActor): Promise<BackupTargetEntity> {
    const row = await this.targets.findById(id);

    this.access.assertOwner(row, actor, 'Backup target not found');

    if (!row) throw new NotFoundException('Backup target not found');

    return row;
  }

  private async audit(row: BackupTargetEntity, actor: BackupActor, action: string): Promise<void> {
    await this.events.record(row.userId, actor, {
      resourceType: 'target',
      action,
      resourceId: row.id,
      context: { type: row.type, name: row.name },
    });
  }

  private async toDto(row: BackupTargetEntity): Promise<BackupTargetDto> {
    const [plans, counts] = await Promise.all([this.plans.findByUser(row.userId), this.countRuns(row.id)]);

    return {
      id: row.id,
      userId: row.userId,
      name: row.name,
      type: row.type,
      config: row.config,
      storedCredentials: Object.entries(row.credentials ?? {})
        .filter(([, value]) => !!value)
        .map(([key]) => key),
      unencrypted: isUnencryptedTarget(row.type, row.config),
      hostKeyFingerprints: hostKeyFingerprints(row.config.hostKeys),
      isDefault: row.isDefault,
      status: row.status,
      lastVerifiedAt: row.lastVerifiedAt?.toISOString() ?? null,
      lastError: row.lastError ?? null,
      planCount: plans.filter((plan) => plan.targetId === row.id || (plan.targetId === null && row.isDefault)).length,
      backupCount: counts.usable,
      createdAt: row.createdAt.toISOString(),
    };
  }
}

function hasNewCredentials(dto: UpdateBackupTargetDto): boolean {
  const { password, privateKey, secretAccessKey } = dto.credentials ?? {};

  return !!(password || privateKey || secretAccessKey);
}
