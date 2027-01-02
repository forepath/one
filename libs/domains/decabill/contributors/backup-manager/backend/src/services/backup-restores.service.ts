import { Injectable, NotFoundException } from '@nestjs/common';

import { BACKUP_DEFAULT_PAGE } from '../constants/backup-limits.constants';
import type { BackupRestoreDto, BackupRestoreListDto, CreateBackupRestoreDto } from '../dto/backup-manager.dto';
import type { BackupRestoreEntity } from '../entities/backup-restore.entity';
import { BackupRestoresRepository } from '../repositories/backup-restores.repository';
import { BackupRunsRepository } from '../repositories/backup-runs.repository';
import { BackupSetsRepository } from '../repositories/backup-sets.repository';
import { BackupTargetsRepository } from '../repositories/backup-targets.repository';
import type { BackupActor } from '../types/backup-access.types';
import { isUsableBackup } from '../utils/backup-access.utils';
import { backupConflict } from '../utils/backup-errors.utils';
import { normalizeSelection, safetyContents } from '../utils/backup-restore-selection.utils';

import { BackupAccessService } from './backup-access.service';
import { BackupEventsService } from './backup-events.service';
import { BackupRunsService } from './backup-runs.service';
import { BackupQueueService } from './worker/backup-queue.service';
import { BackupRunnerService } from './worker/backup-runner.service';
import { BackupStorageService } from './worker/backup-storage.service';

/** Restores of backups to the same or another service of the same customer. */
@Injectable()
export class BackupRestoresService {
  constructor(
    private readonly restores: BackupRestoresRepository,
    private readonly runRows: BackupRunsRepository,
    private readonly sets: BackupSetsRepository,
    private readonly targets: BackupTargetsRepository,
    private readonly runs: BackupRunsService,
    private readonly access: BackupAccessService,
    private readonly storage: BackupStorageService,
    private readonly queue: BackupQueueService,
    private readonly runner: BackupRunnerService,
    private readonly events: BackupEventsService,
  ) {}

  async list(
    query: { userId?: string; subscriptionItemId?: string; limit?: number; offset?: number },
    actor: BackupActor,
  ): Promise<BackupRestoreListDto> {
    const userId = actor.asAdmin ? query.userId : this.access.ownerOf(actor);
    const { items, total } = await this.restores.list(
      {
        ...(userId ? { userId } : {}),
        ...(query.subscriptionItemId ? { subscriptionItemId: query.subscriptionItemId } : {}),
      },
      query.limit ?? BACKUP_DEFAULT_PAGE,
      query.offset ?? 0,
    );

    return { items: await Promise.all(items.map((item) => this.toDto(item))), total };
  }

  async get(id: string, actor: BackupActor): Promise<BackupRestoreDto> {
    return await this.toDto(await this.getOwned(id, actor));
  }

  async create(runId: string, dto: CreateBackupRestoreDto, actor: BackupActor): Promise<BackupRestoreDto> {
    const run = await this.runs.getOwned(runId, actor);
    // The destination is always compared with the owner of the backup, for admins too.
    const destination = await this.access.assertOwnItem(dto.subscriptionItemId, run.userId);
    const set = run.setId ? await this.sets.findById(run.setId) : null;
    const target = set ? await this.targets.findById(set.targetId) : null;

    if (!isUsableBackup(run) || !set || !target) {
      throw backupConflict('backup_not_usable', 'This backup cannot be restored');
    }

    if ((await this.restores.countOpen({ subscriptionItemId: destination.item.id })) > 0) {
      throw backupConflict('restore_running', 'A restore to this service is already running');
    }

    const selection = normalizeSelection(dto, run);
    const contents = dto.safetyBackup === false ? null : safetyContents(selection);
    let safetyRunId: string | null = null;

    if (contents) {
      const owner = { userId: run.userId, subscriptionItemId: destination.item.id };
      const safetySet = await this.storage.createSet(owner, target, null);
      const safety = await this.runRows.create({
        ...owner,
        subscriptionId: destination.subscription.id,
        serviceName: destination.serviceName,
        setId: safetySet.id,
        planId: null,
        planName: null,
        kind: 'safety',
        trigger: 'restore',
        mode: 'full',
        status: 'queued',
        contents,
        stopContainers: false,
        pauseSeconds: null,
        actorUserId: actor.actorUserId ?? null,
        queuedAt: new Date(),
      });

      safetyRunId = safety.id;
    }

    const restore = await this.restores.create({
      userId: run.userId,
      runId: run.id,
      subscriptionId: destination.subscription.id,
      subscriptionItemId: destination.item.id,
      serviceName: destination.serviceName,
      selection,
      safetyRunId,
      status: safetyRunId ? 'waiting' : 'queued',
      warnings: [],
      actorUserId: actor.actorUserId ?? null,
      queuedAt: new Date(),
    });

    await this.audit(restore, actor, 'start');
    this.runner.startSoon();

    return await this.toDto(restore);
  }

  /** Only before anything was changed on the server; a started restore runs to its end. */
  async cancel(id: string, actor: BackupActor): Promise<void> {
    const restore = await this.getOwned(id, actor);

    if (!(await this.queue.cancelRestore(restore))) {
      throw backupConflict('restore_started', 'The restore has already started and cannot be canceled');
    }

    await this.audit(restore, actor, 'cancel');
  }

  private async getOwned(id: string, actor: BackupActor): Promise<BackupRestoreEntity> {
    const restore = await this.restores.findById(id);

    this.access.assertOwner(restore, actor, 'Restore not found');

    if (!restore) throw new NotFoundException('Restore not found');

    return restore;
  }

  private async audit(restore: BackupRestoreEntity, actor: BackupActor, action: string): Promise<void> {
    await this.events.record(restore.userId, actor, {
      resourceType: 'restore',
      action,
      resourceId: restore.id,
      subscriptionId: restore.subscriptionId,
      itemId: restore.subscriptionItemId,
      context: { backupId: restore.runId, scope: restore.selection.scope },
    });
  }

  private async toDto(restore: BackupRestoreEntity): Promise<BackupRestoreDto> {
    return {
      id: restore.id,
      userId: restore.userId,
      runId: restore.runId,
      subscriptionId: restore.subscriptionId,
      subscriptionItemId: restore.subscriptionItemId,
      serviceName: restore.serviceName,
      sourceServiceName: (await this.runRows.findById(restore.runId))?.serviceName ?? null,
      selection: restore.selection,
      safetyRunId: restore.safetyRunId ?? null,
      status: restore.status,
      warnings: restore.warnings ?? [],
      error: restore.error ?? null,
      log: restore.log ?? null,
      queuedAt: restore.queuedAt.toISOString(),
      startedAt: restore.startedAt?.toISOString() ?? null,
      finishedAt: restore.finishedAt?.toISOString() ?? null,
    };
  }
}
