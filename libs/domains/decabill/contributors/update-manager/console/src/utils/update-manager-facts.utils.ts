import { fpcFormatDateTime, type FpcKeyValueItem } from '@forepath/shared/frontend/ui-components';

import {
  runOptionLabel,
  UPDATE_MANAGER_INITIATOR_LABELS,
  UPDATE_MANAGER_MANAGER_LABELS,
} from '../labels/update-manager.labels';
import type { UpdateManagerManager, UpdateManagerOverview, UpdateManagerRun } from '../types/update-manager.types';

/** The date format of the console; a value that is no date is shown as it is. */
export function formatDateTime(value: string, locale: string): string {
  return fpcFormatDateTime(value, locale, value);
}

/** Facts of a package manager. The one of the operating system (`isSystem`) also shows the state of the server. */
export function managerFacts(
  manager: UpdateManagerManager,
  overview: UpdateManagerOverview | null,
  isSystem: boolean,
  locale: string,
): FpcKeyValueItem[] {
  const facts: FpcKeyValueItem[] = [
    {
      key: 'pending',
      label: $localize`:@@update-manager-factPending:Pending updates`,
      value: String(manager.pendingCount),
    },
  ];

  if (manager.capabilities.securityUpgrade) {
    facts.push({
      key: 'security',
      label: $localize`:@@update-manager-factSecurity:Security updates`,
      value: String(manager.securityCount),
    });
  }

  if (manager.capabilities.hold) {
    facts.push({
      key: 'held',
      label: $localize`:@@update-manager-factHeld:Held packages`,
      value: String(manager.held.length),
    });
  }

  if (manager.owner) {
    facts.push({
      key: 'owner',
      label: $localize`:@@update-manager-factOwner:Runs as`,
      value: manager.owner,
      mono: true,
    });
  }

  if (isSystem && overview) {
    facts.push(
      {
        key: 'os',
        label: $localize`:@@update-manager-factOs:Operating system`,
        value: overview.os.prettyName ?? overview.os.id ?? null,
      },
      {
        key: 'reboot',
        label: $localize`:@@update-manager-factReboot:Reboot`,
        value: overview.reboot.required
          ? $localize`:@@update-manager-rebootRequired:Required`
          : $localize`:@@update-manager-rebootNotRequired:Not required`,
      },
      {
        key: 'tooling',
        label: $localize`:@@update-manager-factTooling:Update tooling`,
        value: overview.tooling.installed
          ? $localize`:@@update-manager-toolingInstalled:Installed`
          : $localize`:@@update-manager-toolingMissing:Not installed`,
      },
    );
  }

  facts.push({
    key: 'checked',
    label: $localize`:@@update-manager-factChecked:Checked`,
    value: overview ? formatDateTime(overview.collectedAt, locale) : null,
  });

  return facts;
}

export function runFacts(run: UpdateManagerRun, locale: string): FpcKeyValueItem[] {
  return [
    { key: 'status', label: $localize`:@@update-manager-factStatus:Status` },
    {
      key: 'manager',
      label: $localize`:@@update-manager-factManager:Package manager`,
      value: run.manager ? UPDATE_MANAGER_MANAGER_LABELS[run.manager] : null,
    },
    {
      key: 'packages',
      label: $localize`:@@update-manager-factPackages:Packages`,
      value: run.packages.length > 0 ? run.packages.join(', ') : null,
      mono: run.packages.length > 0,
    },
    {
      key: 'option',
      label: $localize`:@@update-manager-factOption:Option`,
      value: runOptionLabel(run),
    },
    {
      key: 'initiator',
      label: $localize`:@@update-manager-factInitiator:Started by`,
      value: UPDATE_MANAGER_INITIATOR_LABELS[run.initiator],
    },
    {
      key: 'started',
      label: $localize`:@@update-manager-factStarted:Started`,
      value: formatDateTime(run.startedAt, locale),
    },
    {
      key: 'finished',
      label: $localize`:@@update-manager-factFinished:Finished`,
      value: run.finishedAt ? formatDateTime(run.finishedAt, locale) : null,
    },
    {
      key: 'exit',
      label: $localize`:@@update-manager-factExitCode:Exit code`,
      value: run.exitCode,
      mono: true,
    },
  ];
}
