import type { SwarmState } from '@decabill/container-manager-api';
import type { FpcTableState } from '@forepath/shared/frontend/ui-components';

import type {
  AppStoreEntryNameReason,
  AppStoreEntryProblem,
  AppStoreSwarmBlocker,
  AppStoreSwarmOverview,
  AppStoreWebEntryHostname,
  AppStoreWebEntryServer,
} from '../types/application-store.types';
import { isSettling } from '../utils/app-store-targets.utils';

/** Why applications of a swarm cannot be installed or changed. */
export function swarmBlockerLabels(): Record<AppStoreSwarmBlocker, string> {
  return {
    store_missing: $localize`:@@application-store-blockerStoreMissing:No server of the swarm has the Application Store. Add it to one of them to install or change applications.`,
    suspended: $localize`:@@application-store-blockerSuspended:The services with the Application Store are suspended. Applications keep running, but cannot be installed or changed.`,
    dissolving: $localize`:@@application-store-blockerDissolving:The swarm is being dissolved.`,
  };
}

/** The same reasons for the list of targets. */
export function swarmBlockerHints(): Record<AppStoreSwarmBlocker, string> {
  return {
    store_missing: $localize`:@@application-store-hintStoreMissing:no server with the Application Store`,
    suspended: $localize`:@@application-store-hintSuspended:suspended`,
    dissolving: $localize`:@@application-store-hintDissolving:being dissolved`,
  };
}

/** The installation waits: the swarm has not started. */
export function swarmPlanned(state: SwarmState): boolean {
  return state === 'planned' || state === 'starting';
}

/** Why a server cannot be the entry server. */
export function entryProblemLabels(): Record<AppStoreEntryProblem, string> {
  return {
    left_swarm: $localize`:@@application-store-entryLeftSwarm:not in the swarm any more`,
    server_gone: $localize`:@@application-store-entryServerGone:the server no longer exists`,
    store_missing: $localize`:@@application-store-entryStoreMissing:without the Application Store`,
    suspended: $localize`:@@application-store-hintSuspended:suspended`,
    drained: $localize`:@@application-store-entryDrained:takes no containers`,
    no_address: $localize`:@@application-store-entryNoAddress:without a public IPv4 address`,
    unreachable: $localize`:@@application-store-entryUnreachable:switched off or not connected`,
    failed: $localize`:@@application-store-entryFailed:could not be set up`,
  };
}

/** State of the entry server as an icon. */
export function entryServerState({
  state,
  problem,
  error,
}: Pick<AppStoreWebEntryServer, 'state' | 'problem' | 'error'>): Required<
  Pick<FpcTableState, 'label' | 'tone' | 'icon'>
> {
  if (state === 'ready') {
    return { label: $localize`:@@application-store-entryReady:Ready`, tone: 'success', icon: 'check-circle-fill' };
  }

  if (state === 'pending') {
    return {
      label: $localize`:@@application-store-entrySettingUp:Being set up`,
      tone: 'info',
      icon: 'hourglass-split',
    };
  }

  if (problem === 'unreachable') {
    return {
      label: $localize`:@@application-store-entryStateUnreachable:Unreachable`,
      tone: 'danger',
      icon: 'x-circle-fill',
    };
  }

  return {
    label:
      (problem ? entryProblemLabels()[problem] : null) ??
      error ??
      $localize`:@@application-store-statusDegraded:Needs attention`,
    tone: 'warning',
    icon: 'exclamation-triangle-fill',
  };
}

/** The web addresses are down because the entry server cannot be reached (null: it can). */
export function entryUnreachableText(server: Pick<AppStoreWebEntryServer, 'name' | 'problem'> | null): string | null {
  return server?.problem === 'unreachable'
    ? $localize`:@@application-store-entryUnreachableText:The web addresses of this swarm are not reachable: the entry server ${server.name}:server: is switched off or not connected. Start it again, or choose another entry server.`
    : null;
}

/** Applications that start again when the entry server changes (null: none). */
export function settlingEntryText({
  installations,
  webEntry,
}: Pick<AppStoreSwarmOverview, 'installations' | 'webEntry'>): string | null {
  const names = installations
    .filter((row) => isSettling(row) && webEntry.hostnames.some(({ installationId }) => installationId === row.id))
    .map(({ name }) => name)
    .join(', ');

  return names
    ? $localize`:@@application-store-settlingEntry:Still starting: ${names}:names:. Changing the entry server ends the running attempt and starts a new one.`
    : null;
}

/** Why a web address cannot move to the new entry server. */
export function entryNameReasons(): Record<AppStoreEntryNameReason, string> {
  return {
    name_in_use: $localize`:@@application-store-entryNameInUse:already used by an application of the new server`,
    domain_missing: $localize`:@@application-store-entryDomainMissing:the domain is not available on the new server (DNS add-on)`,
    no_hostname: $localize`:@@application-store-entryNoHostname:the new server has no hostname`,
    no_address: $localize`:@@application-store-entryNameNoAddress:the new server has no public IPv4 address`,
    needs_entry: $localize`:@@application-store-entryNeeded:needs an entry server`,
  };
}

/** What happens to a web address when another server becomes the entry server. */
export function hostnameChangeText({ kind }: Pick<AppStoreWebEntryHostname, 'kind'>): string {
  switch (kind) {
    case 'service':
      return $localize`:@@application-store-entryChangeService:Changes to the hostname of the new server.`;
    case 'custom':
      return $localize`:@@application-store-entryChangeCustom:Not reachable until you point its DNS record to the new server.`;
    case 'dns':
    case 'random':
      return $localize`:@@application-store-entryChangeDns:Stays the same. Its DNS record is changed automatically.`;
  }
}
