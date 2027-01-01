import type { HttpErrorResponse } from '@angular/common/http';
import type { FpcTableState } from '@forepath/shared/frontend/ui-components';

import { knownContainersError } from '../container-manager/swarms/container-swarms.labels';
import type { SwarmState } from '../container-manager/swarms/container-swarms.types';

import { isSettling, targetsOf } from './application-store.targets';
import type {
  AppInstallation,
  AppInstallationStatus,
  AppInstallationStatusCode,
  AppOperation,
  AppOperationKind,
  AppStoreEntryNameReason,
  AppStoreEntryProblem,
  AppStoreSwarmBlocker,
  AppStoreSwarmOverview,
  AppStoreWebEntryHostname,
  AppStoreWebEntryServer,
  AppTarget,
  AppText,
  PortMode,
} from './application-store.types';

export type BadgeTone = 'success' | 'warning' | 'danger' | 'info' | 'neutral';

/** Text of a template in the console locale (English fallback). */
export function appText(text: AppText | null | undefined, locale: string, fallback = ''): string {
  if (!text) return fallback;

  return (locale.toLowerCase().startsWith('de') ? text.de : undefined) ?? text.en ?? fallback;
}

/** Names of the catalog's categories. */
export function appCategoryLabels(): Record<string, string> {
  return {
    ai: $localize`:@@featureAppStore-categoryAi:AI`,
    analytics: $localize`:@@featureAppStore-categoryAnalytics:Analytics`,
    automation: $localize`:@@featureAppStore-categoryAutomation:Automation`,
    billing: $localize`:@@featureAppStore-categoryBilling:Billing`,
    business: $localize`:@@featureAppStore-categoryBusiness:Business`,
    cache: $localize`:@@featureAppStore-categoryCache:Cache`,
    cms: $localize`:@@featureAppStore-categoryCms:Content management`,
    crm: $localize`:@@featureAppStore-categoryCrm:Customer relations`,
    database: $localize`:@@featureAppStore-categoryDatabase:Databases`,
    'developer-tools': $localize`:@@featureAppStore-categoryDeveloperTools:Developer tools`,
    'e-commerce': $localize`:@@featureAppStore-categoryECommerce:Online shops`,
    education: $localize`:@@featureAppStore-categoryEducation:Learning`,
    framework: $localize`:@@featureAppStore-categoryFramework:Frameworks`,
    identity: $localize`:@@featureAppStore-categoryIdentity:Identity`,
    iot: $localize`:@@featureAppStore-categoryIot:IoT`,
    'it-management': $localize`:@@featureAppStore-categoryItManagement:IT management`,
    knowledge: $localize`:@@featureAppStore-categoryKnowledge:Knowledge`,
    marketing: $localize`:@@featureAppStore-categoryMarketing:Marketing`,
    media: $localize`:@@featureAppStore-categoryMedia:Media`,
    messaging: $localize`:@@featureAppStore-categoryMessaging:Messaging`,
    monitoring: $localize`:@@featureAppStore-categoryMonitoring:Monitoring`,
    networking: $localize`:@@featureAppStore-categoryNetworking:Networking`,
    productivity: $localize`:@@featureAppStore-categoryProductivity:Productivity`,
    'project-management': $localize`:@@featureAppStore-categoryProjectManagement:Project management`,
    runtime: $localize`:@@featureAppStore-categoryRuntime:Programming languages`,
    search: $localize`:@@featureAppStore-categorySearch:Search`,
    security: $localize`:@@featureAppStore-categorySecurity:Security`,
    storage: $localize`:@@featureAppStore-categoryStorage:Storage`,
    telephony: $localize`:@@featureAppStore-categoryTelephony:Telephony`,
    website: $localize`:@@featureAppStore-categoryWebsite:Websites`,
  };
}

/** Name of a category; repositories may use categories the console does not know, those show their id. */
export function appCategoryLabel(labels: Record<string, string>, category: string): string {
  return Object.hasOwn(labels, category) ? labels[category] : category;
}

/** Categories of the given applications as filter options, sorted by name. */
export function appCategoryOptions(
  apps: ReadonlyArray<{ categories: string[] }>,
  labels: Record<string, string>,
): Array<{ id: string; label: string }> {
  return [...new Set(apps.flatMap((app) => app.categories))]
    .map((id) => ({ id, label: appCategoryLabel(labels, id) }))
    .sort((a, b) => a.label.localeCompare(b.label));
}

export function installationStatusLabels(): Record<AppInstallationStatus, string> {
  return {
    waiting: $localize`:@@featureAppStore-statusWaiting:Waiting`,
    queued: $localize`:@@featureAppStore-statusQueued:Queued`,
    installing: $localize`:@@featureAppStore-statusInstalling:Installing`,
    running: $localize`:@@featureAppStore-statusRunning:Running`,
    degraded: $localize`:@@featureAppStore-statusDegraded:Needs attention`,
    stopped: $localize`:@@featureAppStore-statusStopped:Stopped`,
    updating: $localize`:@@featureAppStore-statusUpdating:Updating`,
    removing: $localize`:@@featureAppStore-statusRemoving:Removing`,
    failed: $localize`:@@featureAppStore-statusFailed:Failed`,
  };
}

export function installationStatusTone(status: AppInstallationStatus): BadgeTone {
  switch (status) {
    case 'running':
      return 'success';
    case 'degraded':
    case 'stopped':
      return 'warning';
    case 'failed':
      return 'danger';
    case 'waiting':
    case 'queued':
    case 'installing':
    case 'updating':
    case 'removing':
      return 'info';
  }
}

/** Statuses during which an operation is in progress (polling, actions locked). */
export function isBusyStatus(status: AppInstallationStatus): boolean {
  return ['queued', 'installing', 'updating', 'removing'].includes(status);
}

/** Status column of the installation lists. */
export function installationState({ status }: Pick<AppInstallation, 'status'>): FpcTableState {
  return {
    label: installationStatusLabels()[status],
    tone: installationStatusTone(status),
    ...(status === 'waiting' ? { icon: 'pause-circle' } : isBusyStatus(status) ? { icon: 'hourglass-split' } : {}),
  };
}

export function targetLabels(): Record<AppTarget, string> {
  return {
    server: $localize`:@@featureAppStore-targetServer:Server`,
    swarm: $localize`:@@featureAppStore-targetSwarm:Swarm`,
  };
}

/** `Server, Swarm`: where an application can run. */
export function targetsText(app: Parameters<typeof targetsOf>[0]): string {
  const labels = targetLabels();

  return targetsOf(app)
    .map((target) => labels[target])
    .join(', ');
}

/** Where an installation runs: `Server: web-1` or `Swarm: production`. */
export function installationPlaceText({ swarm, serverName }: Pick<AppInstallation, 'swarm' | 'serverName'>): string {
  const label = targetLabels()[swarm ? 'swarm' : 'server'];
  const name = swarm ? swarm.name : serverName;

  return name ? `${label}: ${name}` : label;
}

/** Reasons of a status; undefined for a code the console does not know. */
function statusCodeText(
  code: string,
  counts?: { running: number; wanted: number },
  unchecked: readonly string[] = [],
): string | undefined {
  switch (code as AppInstallationStatusCode | 'replaced') {
    case 'waiting_swarm':
      return $localize`:@@featureAppStore-reasonWaitingSwarm:Waits until the swarm runs.`;
    case 'waiting_store':
      return $localize`:@@featureAppStore-reasonWaitingStore:Waits for a server with the Application Store.`;
    case 'waiting_suspended':
      return $localize`:@@featureAppStore-reasonWaitingSuspended:Waits because the servers with the Application Store are suspended.`;
    case 'waiting_volumes':
      return unchecked.length > 0
        ? $localize`:@@featureAppStore-reasonWaitingVolumesServers:Waits for your decision about a volume, because ${unchecked.join(', ')}:servers: could not be searched for earlier data. Start the server, or decide without it.`
        : $localize`:@@featureAppStore-reasonWaitingVolumes:Waits for your decision about a volume.`;
    case 'waiting_server':
      return $localize`:@@featureAppStore-reasonWaitingServer:Waits for the server that has its data.`;
    case 'waiting_deploy':
      return $localize`:@@featureAppStore-reasonWaitingDeploy:Is about to be deployed.`;
    case 'services_missing':
      return counts
        ? $localize`:@@featureAppStore-reasonServicesMissing:Only ${counts.running}:running: of ${counts.wanted}:wanted: containers run.`
        : undefined;
    case 'services_down':
      return $localize`:@@featureAppStore-reasonServicesDown:No container runs.`;
    case 'web_entry_missing':
      return $localize`:@@featureAppStore-reasonEntryMissing:Runs, but its web address is not reachable: the swarm has no entry server.`;
    case 'web_entry_problem':
      return $localize`:@@featureAppStore-reasonEntryProblem:Runs, but its web address may not be reachable: the entry server has a problem.`;
    case 'deploy_failed':
      return $localize`:@@featureAppStore-reasonDeployFailed:Could not be deployed.`;
    case 'step_failed':
      return $localize`:@@featureAppStore-reasonStepFailed:A step of the change failed.`;
    case 'rolled_back':
      return $localize`:@@featureAppStore-reasonRolledBack:The update failed. The previous version runs again.`;
    case 'rollback_failed':
      return $localize`:@@featureAppStore-reasonRollbackFailed:The update failed, and the previous version could not be restored.`;
    case 'data_not_deleted':
      return $localize`:@@featureAppStore-reasonDataNotDeleted:Was removed, but its data could not be deleted. Remove it again.`;
    case 'failed':
      return $localize`:@@featureAppStore-reasonFailed:The change failed.`;
    case 'replaced':
      return $localize`:@@featureAppStore-reasonReplaced:Was replaced by a newer change before it was finished.`;
    default:
      return undefined;
  }
}

/** A translated reason and the sentence of the API as its detail; only the sentence when there is no translation. */
export interface ReasonText {
  text: string;
  detail: string | null;
}

function reasonText(text: string | undefined, message: string | null): ReasonText | null {
  if (text) return { text, detail: message && message !== text ? message : null };

  return message ? { text: message, detail: null } : null;
}

/** Why an installation has its status (null: nothing to say). */
export function installationReason(
  row: Pick<AppInstallation, 'statusCode' | 'statusMessage' | 'runningCount' | 'containerCount'> &
    Partial<Pick<AppInstallation, 'swarm'>>,
): ReasonText | null {
  const counts = { running: row.runningCount, wanted: row.containerCount };

  return reasonText(
    row.statusCode ? statusCodeText(row.statusCode, counts, row.swarm?.uncheckedServers) : undefined,
    row.statusMessage,
  );
}

export function operationReason({ errorCode, error }: Pick<AppOperation, 'errorCode' | 'error'>): ReasonText | null {
  return reasonText(errorCode ? statusCodeText(errorCode) : undefined, error);
}

/** Volumes of an installation that wait for a decision (null: none). */
export function openVolumesText({ swarm }: Pick<AppInstallation, 'swarm'>): string | null {
  if (!swarm?.openVolumes) return null;

  return swarm.openVolumes === 1
    ? $localize`:@@featureAppStore-openVolume:Decide about a volume`
    : $localize`:@@featureAppStore-openVolumes:Decide about ${swarm.openVolumes}:count: volumes`;
}

/** Why applications of a swarm cannot be installed or changed. */
export function swarmBlockerLabels(): Record<AppStoreSwarmBlocker, string> {
  return {
    store_missing: $localize`:@@featureAppStore-blockerStoreMissing:No server of the swarm has the Application Store. Add it to one of them to install or change applications.`,
    suspended: $localize`:@@featureAppStore-blockerSuspended:The services with the Application Store are suspended. Applications keep running, but cannot be installed or changed.`,
    dissolving: $localize`:@@featureAppStore-blockerDissolving:The swarm is being dissolved.`,
  };
}

/** The same reasons for the list of targets. */
export function swarmBlockerHints(): Record<AppStoreSwarmBlocker, string> {
  return {
    store_missing: $localize`:@@featureAppStore-hintStoreMissing:no server with the Application Store`,
    suspended: $localize`:@@featureAppStore-hintSuspended:suspended`,
    dissolving: $localize`:@@featureAppStore-hintDissolving:being dissolved`,
  };
}

/** The installation waits: the swarm has not started. */
export function swarmPlanned(state: SwarmState): boolean {
  return state === 'planned' || state === 'starting';
}

/** Why a server cannot be the entry server. */
export function entryProblemLabels(): Record<AppStoreEntryProblem, string> {
  return {
    left_swarm: $localize`:@@featureAppStore-entryLeftSwarm:not in the swarm any more`,
    server_gone: $localize`:@@featureAppStore-entryServerGone:the server no longer exists`,
    store_missing: $localize`:@@featureAppStore-entryStoreMissing:without the Application Store`,
    suspended: $localize`:@@featureAppStore-hintSuspended:suspended`,
    drained: $localize`:@@featureAppStore-entryDrained:takes no containers`,
    no_address: $localize`:@@featureAppStore-entryNoAddress:without a public IPv4 address`,
    unreachable: $localize`:@@featureAppStore-entryUnreachable:switched off or not connected`,
    failed: $localize`:@@featureAppStore-entryFailed:could not be set up`,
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
    return { label: $localize`:@@featureAppStore-entryReady:Ready`, tone: 'success', icon: 'check-circle-fill' };
  }

  if (state === 'pending') {
    return {
      label: $localize`:@@featureAppStore-entrySettingUp:Being set up`,
      tone: 'info',
      icon: 'hourglass-split',
    };
  }

  if (problem === 'unreachable') {
    return {
      label: $localize`:@@featureAppStore-entryStateUnreachable:Unreachable`,
      tone: 'danger',
      icon: 'x-circle-fill',
    };
  }

  return {
    label:
      (problem ? entryProblemLabels()[problem] : null) ??
      error ??
      $localize`:@@featureAppStore-statusDegraded:Needs attention`,
    tone: 'warning',
    icon: 'exclamation-triangle-fill',
  };
}

/** The web addresses are down because the entry server cannot be reached (null: it can). */
export function entryUnreachableText(server: Pick<AppStoreWebEntryServer, 'name' | 'problem'> | null): string | null {
  return server?.problem === 'unreachable'
    ? $localize`:@@featureAppStore-entryUnreachableText:The web addresses of this swarm are not reachable: the entry server ${server.name}:server: is switched off or not connected. Start it again, or choose another entry server.`
    : null;
}

/** What happens to the attempt that runs right now (null: nothing is replaced). */
export function settlingText(
  row: Pick<AppInstallation, 'pendingOperation'>,
  action: 'change' | 'redeploy' | 'remove',
): string | null {
  if (!isSettling(row)) return null;

  if (action === 'remove') {
    return $localize`:@@featureAppStore-settlingRemove:The application is still starting. Removing it ends the running attempt.`;
  }

  return action === 'change' && row.pendingOperation?.kind === 'update'
    ? $localize`:@@featureAppStore-settlingUpdate:The update is still running and waits for its containers. Saving ends this attempt and starts the update again with the new settings.`
    : $localize`:@@featureAppStore-settlingChange:The application is still starting. This change ends the running attempt and starts a new one.`;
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
    ? $localize`:@@featureAppStore-settlingEntry:Still starting: ${names}:names:. Changing the entry server ends the running attempt and starts a new one.`
    : null;
}

function entryNameReasons(): Record<AppStoreEntryNameReason, string> {
  return {
    name_in_use: $localize`:@@featureAppStore-entryNameInUse:already used by an application of the new server`,
    domain_missing: $localize`:@@featureAppStore-entryDomainMissing:the domain is not available on the new server (DNS add-on)`,
    no_hostname: $localize`:@@featureAppStore-entryNoHostname:the new server has no hostname`,
    no_address: $localize`:@@featureAppStore-entryNameNoAddress:the new server has no public IPv4 address`,
    needs_entry: $localize`:@@featureAppStore-entryNeeded:needs an entry server`,
  };
}

/** What happens to a web address when another server becomes the entry server. */
export function hostnameChangeText({ kind }: Pick<AppStoreWebEntryHostname, 'kind'>): string {
  switch (kind) {
    case 'service':
      return $localize`:@@featureAppStore-entryChangeService:Changes to the hostname of the new server.`;
    case 'custom':
      return $localize`:@@featureAppStore-entryChangeCustom:Not reachable until you point its DNS record to the new server.`;
    case 'dns':
    case 'random':
      return $localize`:@@featureAppStore-entryChangeDns:Stays the same. Its DNS record is changed automatically.`;
  }
}

export function portModeLabels(): Record<PortMode, string> {
  return {
    private: $localize`:@@featureAppStore-portPrivate:Private (only other containers of the app)`,
    localhost: $localize`:@@featureAppStore-portLocalhost:This server only (127.0.0.1)`,
    address: $localize`:@@featureAppStore-portAddress:One address of the server (e.g. a private network)`,
    public: $localize`:@@featureAppStore-portPublic:Public (every address of the server)`,
  };
}

/** Published ports of a swarm are open on all of its servers. */
export function swarmPortModeLabels(): Record<PortMode, string> {
  return {
    ...portModeLabels(),
    private: $localize`:@@featureAppStore-portSwarmPrivate:Private (not published)`,
    public: $localize`:@@featureAppStore-portSwarmPublic:Public (every server of the swarm)`,
  };
}

export function operationLabels(): Record<AppOperationKind, string> {
  return {
    install: $localize`:@@featureAppStore-opInstall:Installation`,
    update: $localize`:@@featureAppStore-opUpdate:Update`,
    reconfigure: $localize`:@@featureAppStore-opReconfigure:Settings change`,
    redeploy: $localize`:@@featureAppStore-opRedeploy:Redeployment`,
    uninstall: $localize`:@@featureAppStore-opUninstall:Removal`,
  };
}

export function moduleLabels(): Record<string, string> {
  return {
    'dns-manager': $localize`:@@featureAppStore-moduleDnsManager:DNS`,
    'network-manager': $localize`:@@featureAppStore-moduleNetworkManager:Network`,
    interconnect: $localize`:@@featureAppStore-moduleInterconnect:Interconnect`,
  };
}

interface StoreErrorBody {
  code?: string;
  problem?: AppStoreEntryProblem;
  hostnames?: Array<{ installationName: string; fqdn: string; reason: string; reasonCode?: string }>;
}

/** Localized texts of errors by code (most of them only swarms have). */
function swarmErrorText(error: unknown, body: StoreErrorBody | null): string | undefined {
  switch (body?.code) {
    case 'APP_STORE_INSTALLATION_BUSY':
      return $localize`:@@featureAppStore-errorBusy:An application is being changed right now. Try again once that is finished.`;
    case 'APP_STORE_TARGET_UNSUPPORTED':
      return $localize`:@@featureAppStore-errorTarget:This version of the application cannot run there.`;
    case 'APP_STORE_SWARM_STORE_MISSING':
      return swarmBlockerLabels().store_missing;
    case 'APP_STORE_SWARM_ENTRY_MISSING':
      return $localize`:@@featureAppStore-errorEntryMissing:The swarm has no entry server for web addresses yet. Choose one first.`;

    case 'APP_STORE_SWARM_ENTRY_INVALID': {
      const problem = body.problem ? entryProblemLabels()[body.problem] : undefined;
      const text = $localize`:@@featureAppStore-errorEntryInvalid:This server cannot be the entry server.`;

      return problem ? `${text} (${problem})` : text;
    }

    case 'APP_STORE_SWARM_ENTRY_NAMES': {
      const reasons: Partial<Record<string, string>> = entryNameReasons();

      return [
        $localize`:@@featureAppStore-errorEntryNames:These web addresses cannot move to the new server:`,
        ...(body.hostnames ?? []).map(
          ({ installationName, fqdn, reason, reasonCode }) =>
            `${fqdn} (${installationName}): ${reasons[reasonCode ?? ''] ?? reason}`,
        ),
      ].join('\n');
    }

    default:
      return body?.code?.startsWith('CONTAINER_SWARM_') ? knownContainersError(error) : undefined;
  }
}

/** Message of an API error (the store's 400s list every problem). */
export function appStoreErrorMessage(error: unknown): string {
  const response = error as HttpErrorResponse;
  const body = response?.error as
    | ({
        message?: string | string[];
        issues?: Array<{ key: string; message: string }>;
      } & StoreErrorBody)
    | null;
  const swarmError = swarmErrorText(error, body);

  if (swarmError) return swarmError;

  if (body?.issues?.length) {
    return body.issues.map((issue) => `${issue.key}: ${issue.message}`).join('\n');
  }

  if (Array.isArray(body?.message)) return body.message.join('\n');

  if (typeof body?.message === 'string' && body.message) return body.message;

  return $localize`:@@featureAppStore-genericError:The request failed. Please try again.`;
}

/** Who answers for the images; shown in the store and in the first step of the install wizard (advanced mode skips the review). */
export function appImageNotice(): string {
  return $localize`:@@featureAppStore-imageNotice:Applications run from container images. The distributor of each image is responsible for its content and security.`;
}
