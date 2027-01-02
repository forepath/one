import { BadRequestException } from '@nestjs/common';

import { BACKUP_PAUSE_DEFAULT_SECONDS } from '../constants/backup-limits.constants';
import type { BackupPlanInputDto, BackupPlanState } from '../dto/backup-manager.dto';
import type { BackupPlanEntity } from '../entities/backup-plan.entity';
import type { BackupRunEntity } from '../entities/backup-run.entity';
import type { BackupTargetEntity } from '../entities/backup-target.entity';
import type { BackupContents, BackupSchedule } from '../types/backup-model.types';

import { isSafeBackupPath } from './backup-path.utils';
import { isBackupOverdue, isValidTimezone } from './backup-schedule.utils';

export function planState(
  plan: Pick<BackupPlanEntity, 'enabled' | 'schedule' | 'activeSince'>,
  target: Pick<BackupTargetEntity, 'createdAt'> | null,
  open: BackupRunEntity | null,
  last: BackupRunEntity | null,
  success: BackupRunEntity | null,
  now: Date,
): BackupPlanState {
  if (open) return 'running';

  if (!plan.enabled) return 'disabled';

  if (!target) return 'waiting_target';

  if (last?.status === 'failed') return 'failed';

  if (isBackupOverdue(plan.schedule, overdueBaseline(plan, target, success), now)) return 'overdue';

  return success ? 'ok' : 'never_run';
}

/** Overdue counts from the last usable backup, never from before the plan and its target were ready. */
export function overdueBaseline(
  plan: Pick<BackupPlanEntity, 'activeSince'>,
  target: Pick<BackupTargetEntity, 'createdAt'>,
  success: Pick<BackupRunEntity, 'finishedAt'> | null,
): Date {
  return new Date(
    Math.max(plan.activeSince.getTime(), target.createdAt.getTime(), success?.finishedAt?.getTime() ?? 0),
  );
}

export function normalizeSchedule(input: BackupSchedule): BackupSchedule {
  if (!isValidTimezone(input.timezone)) throw new BadRequestException('Unknown time zone');

  return {
    frequency: input.frequency,
    time: input.time,
    timezone: input.timezone,
    ...(input.frequency === 'hourly' ? { everyHours: input.everyHours ?? 6 } : {}),
    ...(input.frequency === 'weekly' ? { weekday: input.weekday ?? 1 } : {}),
    ...(input.frequency === 'monthly' ? { dayOfMonth: input.dayOfMonth ?? 1 } : {}),
  };
}

/** What happens to containers during the copy. Stopping and pausing exclude each other. */
export function normalizeContainerHandling(
  input: Pick<BackupPlanInputDto, 'stopContainers' | 'pauseContainers' | 'maxPauseSeconds'>,
  stored: Pick<BackupPlanEntity, 'pauseContainers' | 'maxPauseSeconds'> | null,
): Pick<BackupPlanEntity, 'stopContainers' | 'pauseContainers' | 'maxPauseSeconds'> {
  if (input.stopContainers && input.pauseContainers) {
    throw new BadRequestException('Containers are either stopped or paused during a backup, not both');
  }

  return {
    stopContainers: input.stopContainers,
    pauseContainers: !input.stopContainers && (input.pauseContainers ?? stored?.pauseContainers ?? false),
    maxPauseSeconds: input.maxPauseSeconds ?? stored?.maxPauseSeconds ?? BACKUP_PAUSE_DEFAULT_SECONDS,
  };
}

/** Clean, bounded contents. Projects and volumes need the Containers add-on, applications the Application Store. */
export function normalizeContents(
  input: BackupContents,
  modules: { containerManager: boolean; applicationStore: boolean },
  stored: BackupContents | null,
): BackupContents {
  const unique = (values: readonly string[]): string[] => [
    ...new Set(values.map((value) => value.trim()).filter(Boolean)),
  ];
  const paths = unique(input.paths).map((path) => path.replace(/\/{2,}/g, '/').replace(/(.)\/$/, '$1'));
  const excludes = unique(input.excludes);

  if (paths.some((path) => !isSafeBackupPath(path))) {
    throw new BadRequestException('Folders must be absolute paths without . or .. segments');
  }

  // eslint-disable-next-line no-control-regex
  if (excludes.some((pattern) => /[\u0000-\u001f\u007f]/.test(pattern) || pattern.startsWith('!'))) {
    throw new BadRequestException('Exclusions contain invalid characters');
  }

  if (input.entireServer || paths.includes('/')) {
    return { entireServer: true, paths: [], excludes, projects: [], volumes: [], applications: [] };
  }

  const contents = {
    entireServer: false,
    paths,
    excludes,
    projects: unique(input.projects),
    volumes: unique(input.volumes),
    applications: unique(input.applications),
  };
  // Names a plan already has stay valid after the other add-on was removed.
  const added = (key: 'projects' | 'volumes' | 'applications'): boolean =>
    contents[key].some((entry) => !stored?.[key].includes(entry));

  if (!modules.containerManager && (added('projects') || added('volumes'))) {
    throw new BadRequestException('Compose projects and volumes need the Containers add-on on this service');
  }

  if (!modules.applicationStore && added('applications')) {
    throw new BadRequestException('Applications need the Application Store on this service');
  }

  if (contents.paths.length + contents.projects.length + contents.volumes.length + contents.applications.length === 0) {
    throw new BadRequestException('Choose what to back up');
  }

  return contents;
}
