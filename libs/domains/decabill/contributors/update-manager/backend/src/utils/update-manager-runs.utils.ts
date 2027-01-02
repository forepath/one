import {
  UPDATE_MANAGER_PURPOSE,
  UPDATE_MANAGER_SETUP_PURPOSE,
  type UpdateManagerPackageManager,
  type UpdateManagerRunAction,
  type UpdateManagerRunStatus,
} from '../constants/update-manager.constants';
import type { UpdateManagerRunDto } from '../dto/update-manager.dto';
import type { UpdateManagerRunEntity } from '../entities/update-manager-run.entity';
import type { UpdateManagerProtectedPackages, UpdateManagerRunRequest } from '../types/update-manager-run.types';

export function toRunDto(run: UpdateManagerRunEntity): UpdateManagerRunDto {
  return {
    id: run.id,
    action: run.action as UpdateManagerRunAction,
    manager: (run.manager as UpdateManagerPackageManager | null) ?? null,
    packages: Array.isArray(run.packages) ? run.packages : [],
    option: run.option ?? null,
    status: run.status as UpdateManagerRunStatus,
    exitCode: run.exitCode ?? null,
    initiator: run.asAdmin ? 'admin' : run.actorUserId ? 'customer' : 'system',
    startedAt: run.startedAt.toISOString(),
    finishedAt: run.finishedAt ? run.finishedAt.toISOString() : null,
  };
}

export function isProtected(name: string, protectedPackages: UpdateManagerProtectedPackages): boolean {
  return protectedPackages.names.includes(name) || protectedPackages.prefixes.some((prefix) => name.startsWith(prefix));
}

export function resourceTypeOf(action: UpdateManagerRunRequest['action']): string {
  switch (action) {
    case 'automatic-updates':
      return 'automatic_updates';
    case 'install-tooling':
    case 'uninstall-tooling':
      return 'tooling';
    default:
      return 'packages';
  }
}

/** Audit / webhook action: tooling `install` / `uninstall`, automatic updates `set`, package actions as they are. */
export function auditActionOf(action: UpdateManagerRunRequest['action']): string {
  switch (action) {
    case 'install-tooling':
      return 'install';
    case 'uninstall-tooling':
      return 'uninstall';
    case 'automatic-updates':
      return 'set';
    default:
      return action;
  }
}

export function setupPurpose(action: UpdateManagerRunRequest['action']): string {
  return action === 'install-tooling' || action === 'uninstall-tooling'
    ? UPDATE_MANAGER_SETUP_PURPOSE
    : UPDATE_MANAGER_PURPOSE;
}

export function firstLine(text: string | undefined): string {
  return (
    (text ?? '')
      .split('\n')
      .find((line) => line.trim())
      ?.trim()
      .slice(0, 300) ?? ''
  );
}

export function tailBytes(text: string, bytes: number): string {
  const buffer = Buffer.from(text, 'utf-8');

  return buffer.length <= bytes ? text : buffer.subarray(buffer.length - bytes).toString('utf-8');
}
