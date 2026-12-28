import { stripTrailingSlashes } from '@forepath/shared/backend/util-security';
import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';

import type { BackupContents } from '../constants/backup-manager.constants';
import type { BackupRestoreDto, BackupRestoreListDto, CreateBackupRestoreDto } from '../dto/backup-manager.dto';
import type { BackupRestoreEntity, BackupRestoreSelection } from '../entities/backup-restore.entity';
import type { BackupRunEntity } from '../entities/backup-run.entity';
import { BackupRestoresRepository } from '../repositories/backup-restores.repository';
import { BackupRunsRepository } from '../repositories/backup-runs.repository';
import { BackupSetsRepository } from '../repositories/backup-sets.repository';
import { BackupTargetsRepository } from '../repositories/backup-targets.repository';
import { isSafeBackupPath } from '../utils/backup-parse.utils';
import { RESTORE_REFUSED_ORIGINAL_PATHS } from '../utils/backup-restore-script.utils';

import { BackupAccessService, backupConflict, type BackupActor } from './backup-access.service';
import { BackupEventsService } from './backup-events.service';
import { BackupRunnerService } from './backup-runner.service';
import { BackupRunsService, isUsableBackup } from './backup-runs.service';

const DEFAULT_PAGE = 50;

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
      query.limit ?? DEFAULT_PAGE,
      query.offset ?? 0,
    );

    return { items: await Promise.all(items.map((item) => this.toDto(item))), total };
  }

  async get(id: string, actor: BackupActor): Promise<BackupRestoreDto> {
    return await this.toDto(await this.require(id, actor));
  }

  async create(runId: string, dto: CreateBackupRestoreDto, actor: BackupActor): Promise<BackupRestoreDto> {
    const run = await this.runs.require(runId, actor);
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
      const safetySet = await this.runner.createSet(owner, target, null);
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
    this.runner.kick();

    return await this.toDto(restore);
  }

  /** Only before anything was changed on the server; a started restore runs to its end. */
  async cancel(id: string, actor: BackupActor): Promise<void> {
    const restore = await this.require(id, actor);

    if (!(await this.runner.cancelRestore(restore))) {
      throw backupConflict('restore_started', 'The restore has already started and cannot be canceled');
    }

    await this.audit(restore, actor, 'cancel');
  }

  private async require(id: string, actor: BackupActor): Promise<BackupRestoreEntity> {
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

/** Checked selection: every entry must be part of the backup. */
export function normalizeSelection(
  dto: Omit<CreateBackupRestoreDto, 'subscriptionItemId' | 'safetyBackup'>,
  run: Pick<BackupRunEntity, 'contents' | 'manifest' | 'snapshots'>,
): BackupRestoreSelection {
  const entries = [...new Set(dto.entries)];
  const requested = dto.folder?.trim();
  const folder = requested ? stripTrailingSlashes(requested) || '/' : null;
  const known: Record<'projects' | 'volumes' | 'dump', string[]> = {
    projects: (run.manifest?.projects ?? []).map((project) => project.name),
    volumes: (run.manifest?.volumes ?? []).map((volume) => volume.name),
    dump: run.snapshots.filter((snapshot) => snapshot.kind === 'dump').map((snapshot) => snapshot.id),
  };

  if (dto.scope === 'server') {
    if (!run.contents.entireServer) throw new BadRequestException('This backup does not contain the entire server');
  } else if (entries.length === 0) {
    throw new BadRequestException('Choose what to restore');
  }

  if (folder && (!isSafeBackupPath(folder) || RESTORE_REFUSED_ORIGINAL_PATHS.test(folder))) {
    throw new BadRequestException({
      statusCode: 400,
      error: 'Bad Request',
      code: 'folder_not_allowed',
      message: 'Choose another folder: this one is not allowed',
    });
  }

  if (dto.scope === 'files') {
    if (entries.some((path) => !isSafeBackupPath(path, 4096))) throw new BadRequestException('Invalid path');

    if (!folder && entries.some((path) => RESTORE_REFUSED_ORIGINAL_PATHS.test(path))) {
      throw new BadRequestException({
        statusCode: 400,
        error: 'Bad Request',
        code: 'system_folder',
        message: 'System folders cannot be restored to their original place. Choose another folder.',
      });
    }
  } else if (dto.scope !== 'server') {
    const available = known[dto.scope];

    if (entries.some((entry) => !available.includes(entry))) {
      throw new BadRequestException('The selection is not part of this backup');
    }
  }

  return {
    scope: dto.scope,
    entries: dto.scope === 'server' ? [] : entries,
    folder: dto.scope === 'files' || dto.scope === 'dump' ? folder : null,
    // Files copied while the databases were stopped are consistent; otherwise the export is the better source.
    importDatabases: dto.importDatabases ?? run.manifest?.containersStopped !== true,
    overwrite: dto.overwrite === true,
  };
}

/** What a restore overwrites (null: nothing). */
export function safetyContents(selection: BackupRestoreSelection): BackupContents | null {
  const empty: BackupContents = {
    entireServer: false,
    paths: [],
    excludes: [],
    projects: [],
    volumes: [],
    applications: [],
  };

  switch (selection.scope) {
    case 'server':
      return { ...empty, entireServer: true };
    case 'files':
      return selection.folder ? null : { ...empty, paths: selection.entries };
    case 'projects':
      return selection.overwrite ? { ...empty, projects: selection.entries } : null;
    case 'volumes':
      return selection.overwrite ? { ...empty, volumes: selection.entries } : null;
    default:
      return null;
  }
}
