import type { ServiceRecord } from '@forepath/decabill/backend/util-contributor-host';

import { UPDATE_MANAGER_CAPABILITIES } from '../constants/update-manager-packages.constants';
import type { UpdateManagerOverviewDto } from '../dto/update-manager.dto';
import type { UpdateManagerRunEntity } from '../entities/update-manager-run.entity';
import type { UpdateManagerHostProbe } from '../types/update-manager-host.types';
import type { UpdateManagerSummaryInput } from '../types/update-manager-summaries.types';

import { toRunDto } from './update-manager-runs.utils';

/** What the page of the service shows, from what the server has reported. */
export function toOverviewDto(
  probe: UpdateManagerHostProbe,
  activeRun: UpdateManagerRunEntity | null,
): UpdateManagerOverviewDto {
  const systemManager = probe.managers.some((entry) => entry.manager === 'apt')
    ? 'apt'
    : probe.managers.some((entry) => entry.manager === 'dnf')
      ? 'dnf'
      : null;

  return {
    collectedAt: new Date().toISOString(),
    os: probe.os,
    tooling: {
      installed: probe.toolingInstalled,
      installing: activeRun?.action === 'install-tooling',
    },
    systemManager,
    managers: probe.managers.map((entry) => ({
      manager: entry.manager,
      capabilities: UPDATE_MANAGER_CAPABILITIES[entry.manager],
      pendingCount: entry.updates.length,
      securityCount: entry.updates.filter((update) => update.security).length,
      updates: entry.updates,
      held: entry.held,
      owner: entry.owner ?? null,
      listingFailed: entry.listingFailed,
      truncated: entry.truncated,
    })),
    unsupportedManagers: probe.unsupportedManagers,
    reboot: probe.reboot,
    automaticUpdates: probe.automaticUpdates,
    activeRun: activeRun ? toRunDto(activeRun) : null,
  };
}

/** The counts that are stored for the lists, notices and tasks. */
export function toSummaryInput(
  item: Pick<ServiceRecord, 'id' | 'subscriptionId'>,
  probe: UpdateManagerHostProbe,
): UpdateManagerSummaryInput {
  const managers = probe.managers.map((entry) => ({
    manager: entry.manager,
    pendingCount: entry.updates.length,
    securityCount: entry.updates.filter((update) => update.security).length,
  }));

  return {
    itemId: item.id,
    subscriptionId: item.subscriptionId,
    osId: probe.os.id?.slice(0, 64) ?? null,
    osVersion: probe.os.versionId?.slice(0, 32) ?? null,
    managers,
    pendingCount: managers.reduce((sum, entry) => sum + entry.pendingCount, 0),
    securityCount: managers.reduce((sum, entry) => sum + entry.securityCount, 0),
    rebootRequired: probe.reboot.required,
    automaticUpdates: probe.automaticUpdates,
    toolingInstalled: probe.toolingInstalled,
    lastCheckedAt: new Date(),
  };
}
