import { randomUUID } from 'node:crypto';

import { AuthService, getAuthenticationMethod, toSecondFactorProof, UsersRepository } from '@forepath/identity/backend';
import { stripTrailingSlashes } from '@forepath/shared/backend/util-security';
import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { ModuleRef } from '@nestjs/core';

import { BACKUP_RESTIC_VERSION, BACKUP_USABLE_STATUSES } from '../constants/backup-manager.constants';
import type {
  BackupBrowseDto,
  BackupListQueryDto,
  BackupRecoveryKitDto,
  BackupRecoveryKitRequestDto,
  BackupRunDetailDto,
  BackupRunDto,
  BackupRunListDto,
} from '../dto/backup-manager.dto';
import type { BackupRunEntity } from '../entities/backup-run.entity';
import { BackupRestoresRepository } from '../repositories/backup-restores.repository';
import { BackupRunsRepository } from '../repositories/backup-runs.repository';
import { BackupSetsRepository } from '../repositories/backup-sets.repository';
import { BackupTargetsRepository } from '../repositories/backup-targets.repository';
import { buildBackupBrowseInput, buildBackupBrowseScript } from '../utils/backup-host-script.utils';
import { backupErrorOfExit, isSafeBackupPath, parseBackupListing } from '../utils/backup-parse.utils';
import { buildTargetEnv } from '../utils/backup-target.utils';

import { BackupAccessService, backupConflict, type BackupActor } from './backup-access.service';
import { BackupEventsService } from './backup-events.service';
import { BackupHostService } from './backup-host.service';
import { BackupRunnerService } from './backup-runner.service';
import { BackupSetupService } from './backup-setup.service';

const BROWSE_LIMIT = 1000;
const BROWSE_TIMEOUT_MS = 100_000;
const DEFAULT_PAGE = 50;

export function isUsableBackup(run: Pick<BackupRunEntity, 'status' | 'deleting'>): boolean {
  return !run.deleting && (BACKUP_USABLE_STATUSES as readonly string[]).includes(run.status);
}

/** History of backups: listing, browsing, deleting, canceling and the recovery kit. */
@Injectable()
export class BackupRunsService {
  constructor(
    private readonly runs: BackupRunsRepository,
    private readonly sets: BackupSetsRepository,
    private readonly targets: BackupTargetsRepository,
    private readonly restores: BackupRestoresRepository,
    private readonly access: BackupAccessService,
    private readonly host: BackupHostService,
    private readonly setup: BackupSetupService,
    private readonly runner: BackupRunnerService,
    private readonly events: BackupEventsService,
    private readonly users: UsersRepository,
    private readonly moduleRef: ModuleRef,
  ) {}

  async list(query: BackupListQueryDto, actor: BackupActor): Promise<BackupRunListDto> {
    const userId = actor.asAdmin ? query.userId : this.access.ownerOf(actor);
    const { items, total } = await this.runs.list(
      {
        ...(userId ? { userId } : {}),
        ...(query.subscriptionItemId ? { subscriptionItemId: query.subscriptionItemId } : {}),
        ...(query.planId ? { planId: query.planId } : {}),
        ...(query.status ? { status: query.status } : {}),
      },
      query.limit ?? DEFAULT_PAGE,
      query.offset ?? 0,
      query.search?.trim(),
    );

    return { items: await this.toDtos(items), total };
  }

  async get(id: string, actor: BackupActor): Promise<BackupRunDetailDto> {
    const run = await this.require(id, actor);
    const [base] = await this.toDtos([run]);
    const { manifest } = run;

    return {
      ...base,
      log: run.log,
      system: manifest ? { id: manifest.osId, version: manifest.osVersion, arch: manifest.arch } : null,
      containersStopped: manifest?.containersStopped ?? false,
      pausedSeconds: manifest?.pausedSeconds ?? null,
      projects: (manifest?.projects ?? []).map(({ name, volumes }) => ({ name, volumes })),
      volumes: (manifest?.volumes ?? []).map((volume) => volume.name),
      volumeLabels: Object.fromEntries(
        (manifest?.volumes ?? []).flatMap(({ name, label }) => (label ? [[name, label]] : [])),
      ),
      looseContainers: manifest?.looseContainers ?? [],
      dumps: run.snapshots
        .filter((snapshot) => snapshot.kind === 'dump')
        .map((snapshot) => ({
          id: snapshot.id,
          engine: snapshot.engine ?? '',
          container: snapshot.container ?? null,
          project: snapshot.project ?? null,
          file: snapshot.file ?? '',
        })),
    };
  }

  async require(id: string, actor: BackupActor): Promise<BackupRunEntity> {
    const run = await this.runs.findById(id);

    this.access.assertOwner(run, actor, 'Backup not found');

    if (!run) throw new NotFoundException('Backup not found');

    return run;
  }

  /** Content of one folder of a backup, read live through one of the customer's servers. */
  async browse(id: string, path: string | undefined, viaItemId: string | undefined, actor: BackupActor) {
    const run = await this.require(id, actor);
    const folder = stripTrailingSlashes(path ?? '/') || '/';

    if (!isSafeBackupPath(folder, 4096)) throw new BadRequestException('Invalid path');

    const files = run.snapshots.find((snapshot) => snapshot.kind === 'files');

    if (!isUsableBackup(run) || !files) throw backupConflict('backup_not_usable', 'This backup has no files to show');

    const set = run.setId ? await this.sets.findById(run.setId) : null;
    const target = set ? await this.targets.findById(set.targetId) : null;

    if (!set || !target) throw backupConflict('target_missing', 'The target of this backup is no longer available');

    const via = viaItemId ? await this.access.assertOwnItem(viaItemId, run.userId) : await this.runner.serverFor(set);

    if (!via) throw backupConflict('no_server', 'No service with backups can read this backup');

    if ((await this.setup.probe(via.item)) === 'installing') {
      throw backupConflict('tools_missing', 'The backup tools are being installed. Try again in a few minutes.');
    }

    const result = await this.host
      .run(via.item, buildBackupBrowseScript(randomUUID(), files.id, BROWSE_LIMIT), {
        input: buildBackupBrowseInput(buildTargetEnv(target, set), folder),
        timeoutMs: BROWSE_TIMEOUT_MS,
      })
      .catch(() => null);

    if (!result) throw backupConflict('server_unreachable', 'The server cannot be reached right now');

    if (result.code !== 0) {
      throw backupConflict(backupErrorOfExit(result.code, 'target_unreachable'), 'The backup cannot be read right now');
    }

    return { path: folder, ...parseBackupListing(result.stdout, folder, BROWSE_LIMIT) } satisfies BackupBrowseDto;
  }

  async cancel(id: string, actor: BackupActor): Promise<void> {
    const run = await this.require(id, actor);

    if (!(await this.runner.cancelRun(run))) throw backupConflict('not_running', 'This backup is not running');

    await this.audit(run, actor, 'cancel');
  }

  /**
   * Deletes a backup with its data (removed in the background through a server of the customer). With `keepData` only
   * the entry here goes; that is the way when the target or every server is gone.
   */
  async remove(id: string, keepData: boolean, actor: BackupActor): Promise<void> {
    const run = await this.require(id, actor);

    if (run.status === 'queued' || run.status === 'running') {
      throw backupConflict('backup_running', 'Cancel the running backup first');
    }

    if ((await this.restores.countOpen({ runId: run.id })) > 0) {
      throw backupConflict('backup_in_use', 'A restore is using this backup');
    }

    if (keepData || run.snapshots.length === 0) {
      await this.runs.deleteByIds([run.id]);
    } else {
      const set = run.setId ? await this.sets.findById(run.setId) : null;

      if (!set || !(await this.runner.serverFor(set))) {
        throw backupConflict(
          'no_server',
          'No service with backups can reach the target. Remove the entry only, then delete the data on the target.',
        );
      }

      await this.runs.markDeleting([run.id]);
      await this.sets.update(set.id, { cleanupAt: null });
    }

    await this.audit(run, actor, keepData ? 'forget' : 'delete');
  }

  /** Passwords and folders of the service's backup sets, only for the customer and after confirming the account. */
  async recoveryKit(
    subscriptionId: string,
    itemId: string,
    dto: BackupRecoveryKitRequestDto,
    principal: { userId: string; sid?: string },
  ): Promise<BackupRecoveryKitDto> {
    const actor: BackupActor = { userId: principal.userId, actorUserId: principal.userId };
    const context = await this.access.assertService(subscriptionId, itemId, actor);

    await this.confirm(principal, dto);

    const sets = (await this.sets.findByItem(itemId)).filter((set) => set.initialized);
    const targets = new Map((await this.targets.findByUser(principal.userId)).map((target) => [target.id, target]));

    await this.events.record(principal.userId, actor, {
      resourceType: 'recovery_kit',
      action: 'download',
      resourceId: itemId,
      subscriptionId,
      itemId,
    });

    return {
      serviceName: context.serviceName,
      subscriptionItemId: itemId,
      createdAt: new Date().toISOString(),
      resticVersion: BACKUP_RESTIC_VERSION,
      sets: sets.flatMap((set) => {
        const target = targets.get(set.targetId);

        return target
          ? [
              {
                targetName: target.name,
                targetType: target.type,
                config: target.config,
                folder: set.path,
                password: set.password,
                createdAt: set.createdAt.toISOString(),
              },
            ]
          : [];
      }),
    };
  }

  /** Accounts with a local password confirm it (plus second factor); OIDC and SAML sign-ins have none to ask for. */
  private async confirm(principal: { userId: string; sid?: string }, dto: BackupRecoveryKitRequestDto): Promise<void> {
    if (getAuthenticationMethod() !== 'users') return;

    if (!(await this.users.findByIdForTenant(principal.userId))?.passwordHash) return;

    // Users mode always registers it; failing here is safer than skipping the confirmation.
    await this.moduleRef
      .get(AuthService, { strict: false })
      .assertStepUp(
        { id: principal.userId, sid: principal.sid },
        { currentPassword: dto.currentPassword, ...toSecondFactorProof(dto) },
      );
  }

  private async audit(run: BackupRunEntity, actor: BackupActor, action: string): Promise<void> {
    await this.events.record(run.userId, actor, {
      resourceType: 'backup',
      action,
      resourceId: run.id,
      subscriptionId: run.subscriptionId,
      itemId: run.subscriptionItemId,
    });
  }

  private async toDtos(runs: BackupRunEntity[]): Promise<BackupRunDto[]> {
    const sets = new Map(
      (await this.sets.findByIds([...new Set(runs.flatMap((run) => run.setId ?? []))])).map((set) => [set.id, set]),
    );
    const targets = new Map(
      (await this.targets.findByIds([...new Set([...sets.values()].map((set) => set.targetId))])).map((target) => [
        target.id,
        target,
      ]),
    );
    const available = new Map<string, boolean>();

    for (const run of runs) {
      if (!available.has(run.subscriptionItemId)) {
        available.set(
          run.subscriptionItemId,
          (await this.access.find(run.subscriptionId, run.subscriptionItemId)) !== null,
        );
      }
    }

    return runs.map((run) => {
      const target = targets.get(sets.get(run.setId ?? '')?.targetId ?? '');

      return {
        id: run.id,
        userId: run.userId,
        subscriptionId: run.subscriptionId,
        subscriptionItemId: run.subscriptionItemId,
        serviceName: run.serviceName,
        serviceAvailable: available.get(run.subscriptionItemId) ?? false,
        planId: run.planId,
        planName: run.planName,
        targetId: target?.id ?? null,
        targetName: target?.name ?? null,
        kind: run.kind,
        trigger: run.trigger,
        mode: run.mode,
        status: run.status,
        contents: run.contents,
        filesTotal: numeric(run.filesTotal),
        bytesTotal: numeric(run.bytesTotal),
        bytesAdded: numeric(run.bytesAdded),
        progress: run.progress,
        warnings: run.warnings,
        error: run.error,
        deleting: run.deleting,
        queuedAt: run.queuedAt.toISOString(),
        startedAt: run.startedAt?.toISOString() ?? null,
        finishedAt: run.finishedAt?.toISOString() ?? null,
      };
    });
  }
}

function numeric(value: string | null): number | null {
  return value === null || value === undefined ? null : Number(value);
}
