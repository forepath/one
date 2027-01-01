import { CommonModule, formatDate, formatNumber } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  Input,
  LOCALE_ID,
  OnChanges,
  OnInit,
  SimpleChanges,
  afterRenderEffect,
  computed,
  effect,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import type { MetricRange } from '@forepath/decabill/frontend/data-access-billing-console';
import { BILLING_CHART_RESPONSIVE } from '@forepath/decabill/frontend/ui-billing-format';
import { NotifyService } from '@forepath/shared/frontend/data-access-notification-center';
import {
  FPC_CHART_AREA_FILL,
  FPC_CHART_AXIS,
  FPC_CHART_GRID,
  FPC_CHART_LABEL_STYLE,
  FPC_CHART_LINE_STROKE,
  FpcAlertComponent,
  FpcBadgeComponent,
  FpcButtonComponent,
  FpcButtonGroupComponent,
  FpcConfirmDialogComponent,
  FpcDatePipe,
  FpcEmptyStateComponent,
  FpcFormCheckComponent,
  FpcFormControlComponent,
  FpcFormFieldComponent,
  FpcItemCardComponent,
  FpcKeyValueDirective,
  FpcKeyValueListComponent,
  FpcLaneHeaderComponent,
  FpcListComponent,
  FpcListHeaderComponent,
  FpcListItemComponent,
  FpcListSearchComponent,
  FpcModalComponent,
  FpcModalFooterDirective,
  FpcPanelComponent,
  FpcPanelGridComponent,
  FpcSpinnerComponent,
  fpcChart,
  fpcChartColor,
  FpcTruncateTitleDirective,
  type FpcBadgeTone,
  type FpcTableState,
  type FpcKeyValueItem,
} from '@forepath/shared/frontend/ui-components';
import type {
  ApexAxisChartSeries,
  ApexChart,
  ApexDataLabels,
  ApexFill,
  ApexLegend,
  ApexStroke,
  ApexTooltip,
  ApexXAxis,
} from 'ng-apexcharts';
import { NgApexchartsModule } from 'ng-apexcharts';
import { interval, type Subscription } from 'rxjs';

import { EmptyChartComponent } from '../../../shared/empty-chart/empty-chart.component';
import { highlightLogLine } from '../../../shared/log-output/log-highlight';
import { MetricRangeSelectorComponent } from '../../../shared/metric-range-selector/metric-range-selector.component';
import { ComposeDraftHandoffService } from '../../compose-draft-handoff.service';
import { toastContributorFeedback } from '../../contributor-feedback';
import { ComposeFileFieldsComponent } from '../compose-file-fields/compose-file-fields.component';
import {
  ContainerLimitsModalComponent,
  type ContainerLimitsTarget,
} from '../container-limits-modal/container-limits-modal.component';
import type {
  ContainerManagerComposeProject,
  ContainerManagerContainer,
  ContainerManagerContainerAction,
  ContainerManagerImage,
  ContainerManagerNetwork,
  ContainerManagerRemovableType,
  ContainerManagerResourceRef,
  ContainerManagerResourceType,
  ContainerManagerStatsHistoryPoint,
  ContainerManagerOwner,
  ContainerManagerVolume,
} from '../container-manager.types';
import { ServiceSwarmPanelComponent } from '../service-swarm-panel/service-swarm-panel.component';
import { ContainerManagerFacade } from '../state/container-manager.facade';
import { nodeState, roleLabels } from '../swarms/container-swarms.labels';
import { ContainerSwarmsService } from '../swarms/container-swarms.service';
import type { ServiceSwarm } from '../swarms/container-swarms.types';

import { containerPortsText } from './container-manager-ports.utils';
import {
  buildResourceGroups,
  containerStatusKind,
  formatBytes,
  formatPercent,
  isInternalNetwork,
  parseDockerDate,
  shortImageId,
  type ContainerStatusKind,
  type ResourceRow,
} from './container-manager-tab.utils';

/** Starting point of a new compose project. */
const NEW_COMPOSE_TEMPLATE = `services:
  web:
    image: nginx:alpine
    restart: unless-stopped
    ports:
      - "8080:80"
`;
/** How often the swarm of the server is looked up while the tab is open. */
const SWARM_POLL_MS = 15_000;
/** Pixels from bottom still treated as "pinned" for auto-scroll. */
const LOGS_STICK_BOTTOM_THRESHOLD_PX = 32;
/** Datetime x-axis of the history charts (ranges up to 30 days: dates instead of times on long ranges). */
const HISTORY_TIME_AXIS = {
  type: 'datetime',
  labels: { datetimeUTC: false, style: FPC_CHART_LABEL_STYLE },
  ...FPC_CHART_AXIS,
} as ApexXAxis;

/** Action waiting for confirmation (stop / restart / remove). */
interface PendingConfirmation {
  title: string;
  message: string;
  confirmLabel: string;
  danger: boolean;
  run: () => void;
}

const CONTAINER_STATE_ICONS: Record<ContainerStatusKind, string> = {
  running: 'play-fill',
  restarting: 'arrow-repeat',
  paused: 'pause-fill',
  stopped: 'stop-fill',
  unknown: 'question-circle',
};

@Component({
  selector: 'framework-container-manager-tab',
  standalone: true,
  imports: [
    EmptyChartComponent,
    CommonModule,
    FormsModule,
    NgApexchartsModule,
    MetricRangeSelectorComponent,
    ComposeFileFieldsComponent,
    ContainerLimitsModalComponent,
    ServiceSwarmPanelComponent,
    FpcDatePipe,
    FpcAlertComponent,
    FpcBadgeComponent,
    FpcButtonComponent,
    FpcButtonGroupComponent,
    FpcConfirmDialogComponent,
    FpcEmptyStateComponent,
    FpcFormCheckComponent,
    FpcFormControlComponent,
    FpcFormFieldComponent,
    FpcKeyValueDirective,
    FpcKeyValueListComponent,
    FpcLaneHeaderComponent,
    FpcListComponent,
    FpcListHeaderComponent,
    FpcListItemComponent,
    FpcListSearchComponent,
    FpcModalComponent,
    FpcModalFooterDirective,
    FpcPanelComponent,
    FpcPanelGridComponent,
    FpcSpinnerComponent,
    FpcItemCardComponent,
    FpcTruncateTitleDirective,
  ],
  templateUrl: './container-manager-tab.component.html',
  changeDetection: ChangeDetectionStrategy.Eager,
  styleUrl: './container-manager-tab.component.scss',
})
export class ContainerManagerTabComponent implements OnInit, OnChanges {
  @Input({ required: true }) subscriptionId!: string;
  @Input({ required: true }) itemId!: string;
  @Input() adminMode = false;

  private readonly facade = inject(ContainerManagerFacade);
  private readonly composeDraftHandoff = inject(ComposeDraftHandoffService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly notify = inject(NotifyService);
  private readonly swarms = inject(ContainerSwarmsService);
  private readonly logsViewport = viewChild<ElementRef<HTMLPreElement>>('logsViewport');
  private readonly locale = inject(LOCALE_ID);

  private enteredKey = '';
  private stickLogsToBottom = true;
  private lastPinnedContainerId: string | null = null;

  readonly formatBytes = formatBytes;
  readonly formatPercent = formatPercent;
  readonly shortImageId = shortImageId;

  /** Mobile drawer; closed by default. Desktop always shows the sidebar via CSS. */
  readonly sidebarOpen = signal(false);
  readonly searchQuery = signal('');
  readonly confirmation = signal<PendingConfirmation | null>(null);
  readonly confirmOpen = signal(false);

  readonly resources = toSignal(this.facade.resources$, { initialValue: null });
  readonly selected = toSignal(this.facade.selected$, { initialValue: null });
  readonly selectedContainerId = toSignal(this.facade.selectedContainerId$, { initialValue: null as string | null });
  readonly statsRange = toSignal(this.facade.statsHistoryRange$, { initialValue: '1h' as MetricRange });
  readonly statsHistoryPoints = toSignal(this.facade.statsHistoryPoints$, {
    initialValue: [] as ContainerManagerStatsHistoryPoint[],
  });
  readonly logLines = toSignal(this.facade.logLines$, { initialValue: [] as string[] });
  readonly logsCollectedAt = toSignal(this.facade.logsCollectedAt$, { initialValue: null as string | null });
  readonly logsTruncated = toSignal(this.facade.logsTruncated$, { initialValue: false });
  readonly loadingResources = toSignal(this.facade.loadingResources$, { initialValue: false });
  readonly loadingStatsHistory = toSignal(this.facade.loadingStatsHistory$, { initialValue: false });
  readonly loadingLogs = toSignal(this.facade.loadingLogs$, { initialValue: false });
  readonly pendingAction = toSignal(this.facade.pendingAction$, { initialValue: null as string | null });
  readonly actionError = toSignal(this.facade.actionError$, { initialValue: null as string | null });
  readonly error = toSignal(this.facade.error$, { initialValue: null as string | null });
  readonly composeEditor = toSignal(this.facade.composeEditor$, { initialValue: null });
  readonly dockerMissing = toSignal(this.facade.dockerMissing$, { initialValue: null });

  // Compose editor fields (filled from the host files when an existing project opens).
  composeName = '';
  readonly composeYaml = signal('');
  readonly composeEnv = signal('');
  composePull = false;
  composeRenewVolumes = false;
  private composeFilesLoadedFor: string | null = null;

  // Redeploy / remove dialogs of a compose project.
  readonly redeployOpen = signal(false);
  readonly removeComposeOpen = signal(false);
  /** Add-on the project to remove is left over from. */
  readonly removeComposeLeftOver = signal<ContainerManagerOwner | null>(null);
  readonly composeTarget = signal<string | null>(null);
  redeployPull = false;
  redeployRenewVolumes = false;
  removeComposeVolumes = false;

  // Resource limits.
  readonly limitsOpen = signal(false);
  readonly limitsTarget = signal<ContainerLimitsTarget | null>(null);
  readonly limitsLabel = $localize`:@@featureContainerManager-limitsTitle:Resource limits`;
  readonly overcommitText = $localize`:@@featureContainerManager-overcommit:The memory limits of the running containers add up to more than the server has. If they are used up, the server ends processes.`;
  private readonly noLimitText = $localize`:@@featureContainerManager-noLimit:no limit`;

  // Swarm of this server.
  readonly serviceSwarm = signal<ServiceSwarm | null>(null);
  readonly swarmOpen = signal(false);
  readonly swarmTitle = $localize`:@@featureContainerSwarm-groupSwarm:Swarm`;
  private readonly roles = roleLabels();
  private swarmRequest?: Subscription;

  readonly noDockerText = $localize`:@@featureContainerManager-noDocker:Docker is not installed on this host.`;
  readonly installingDockerText = $localize`:@@featureContainerManager-installingDocker:Installing Docker. This can take a few minutes; the list refreshes on its own.`;
  /** The .env of an existing project stays masked until revealed. */
  readonly envRevealed = signal(false);
  readonly newComposeLabel = $localize`:@@featureContainerManager-newCompose:New compose project`;
  readonly editComposeLabel = $localize`:@@featureContainerManager-editCompose:Edit compose files`;
  readonly redeployLabel = $localize`:@@featureContainerManager-redeploy:Redeploy`;
  readonly removeComposeLabel = $localize`:@@featureContainerManager-removeCompose:Remove project`;
  readonly composeActionsLabel = $localize`:@@featureContainerManager-composeActionsAria:Compose project actions`;
  readonly multiFileHint = $localize`:@@featureContainerManager-multiFileHint:Started from several compose files: edit them on the host`;

  readonly typeTitles: Record<ContainerManagerResourceType, string> = {
    compose: $localize`:@@featureContainerManager-groupCompose:Compose projects`,
    container: $localize`:@@featureContainerManager-groupContainers:Containers`,
    image: $localize`:@@featureContainerManager-groupImages:Images`,
    volume: $localize`:@@featureContainerManager-groupVolumes:Volumes`,
    network: $localize`:@@featureContainerManager-groupNetworks:Networks`,
  };
  readonly searchPlaceholder = $localize`:@@featureContainerManager-searchResources:Search resources`;
  readonly refreshLabel = $localize`:@@featureContainerManager-refresh:Refresh`;
  readonly containerActionsLabel = $localize`:@@featureContainerManager-containerActionsAria:Container actions`;
  readonly startLabel = $localize`:@@featureContainerManager-start:Start container`;
  readonly stopLabel = $localize`:@@featureContainerManager-stop:Stop container`;
  readonly restartLabel = $localize`:@@featureContainerManager-restart:Restart container`;
  readonly removeLabel = $localize`:@@featureContainerManager-remove:Remove`;
  readonly copyLabel = $localize`:@@featureContainerManager-copyReference:Copy name`;
  readonly copiedLabel = $localize`:@@featureContainerManager-copied:Copied`;
  readonly resourceActionsLabel = $localize`:@@featureContainerManager-resourceActionsAria:Resource actions`;
  /** Value copied last (check mark for 2 seconds). */
  readonly copiedValue = signal<string | null>(null);
  private copiedTimer: ReturnType<typeof setTimeout> | null = null;
  readonly inUseHint = $localize`:@@featureContainerManager-inUseHint:In use by containers: remove or recreate them first`;

  /** Template the new project was prefilled from (advanced mode of the Application Store). */
  composeOrigin: string | null = null;
  composeNotes: string[] = [];

  ownedTitle(owner: ContainerManagerOwner): string {
    if (owner.leftOver) {
      return $localize`:@@featureContainerManager-leftOverTitle:Left over from ${owner.label}:module:, which does not know this project on this server any more. You can only remove it.`;
    }

    return $localize`:@@featureContainerManager-ownedTitle:Managed by ${owner.label}:module:. Change it there.`;
  }

  originTitle(origin: string): string {
    const template = origin.replace(/^[^:]+:/, '').replace('@', ' ');

    return $localize`:@@featureContainerManager-originTitle:Prefilled from the template ${template}:template:. Once saved, this is a normal compose project of the Containers add-on: the store does not update or manage it.`;
  }
  readonly cpuChartTitle = $localize`:@@featureContainerManager-cpuHistoryTitle:CPU`;
  readonly memoryChartTitle = $localize`:@@featureContainerManager-memoryHistoryTitle:Memory`;

  readonly groups = computed(() =>
    buildResourceGroups(
      this.resources(),
      this.searchQuery(),
      (type, entry) => this.rowOf(type, entry),
      this.typeTitles,
    ),
  );
  readonly totalResources = computed(() => {
    const resources = this.resources();

    return resources
      ? resources.composeProjects.length +
          resources.containers.length +
          resources.images.length +
          resources.volumes.length +
          resources.networks.length
      : 0;
  });

  /** Row of the swarm group; null: the server neither is in a swarm nor can be. */
  readonly swarmRow = computed((): { title: string; meta: string; state: FpcTableState | null } | null => {
    const overview = this.serviceSwarm();

    if (!overview) return null;

    if (overview.swarm && overview.node) {
      return {
        title: overview.swarm.name,
        meta: this.roles[overview.node.role],
        state: nodeState(overview.node),
      };
    }

    if (this.resources()?.swarm === 'foreign') {
      return {
        title: $localize`:@@featureContainerSwarm-foreignRow:Set up outside of the console`,
        meta: '',
        state: null,
      };
    }

    return overview.available
      ? { title: $localize`:@@featureContainerSwarm-noneRow:Not in a swarm`, meta: '', state: null }
      : null;
  });
  /** What the limits of the running containers add up to. */
  readonly hostText = computed(() => {
    const host = this.resources()?.host;

    if (!host || (host.limitedMemoryBytes === 0 && host.unlimitedCount === 0)) return null;

    const memory = $localize`:@@featureContainerManager-hostLimits:Memory limits: ${formatBytes(host.limitedMemoryBytes)}:limited: of ${formatBytes(host.memoryBytes)}:total:`;

    return host.unlimitedCount > 0
      ? `${memory}, ${$localize`:@@featureContainerManager-hostUnlimited:without a limit: ${host.unlimitedCount}:count:`}`
      : memory;
  });

  readonly selectedCompose = computed(() => this.find('compose') as ContainerManagerComposeProject | null);
  readonly selectedContainer = computed(() => this.find('container') as ContainerManagerContainer | null);
  readonly selectedImage = computed(() => this.find('image') as ContainerManagerImage | null);
  readonly selectedVolume = computed(() => this.find('volume') as ContainerManagerVolume | null);
  readonly selectedNetwork = computed(() => this.find('network') as ContainerManagerNetwork | null);
  /** The details column shows once a resource is open (or the compose editor). */
  readonly showMain = computed(
    () =>
      this.composeEditor() != null ||
      (this.swarmOpen() && this.serviceSwarm() != null) ||
      (this.selected() != null && this.find(this.selected()!.type) != null),
  );

  readonly cpuChart = computed(() => this.buildCpuChart(this.statsHistoryPoints()));
  readonly memoryChart = computed(() => this.buildMemoryChart(this.statsHistoryPoints()));
  readonly logText = computed(() => this.logLines().join('\n'));
  /** Log lines split into highlighted tokens (timestamps, levels, HTTP methods / status codes, IPs, strings). */
  readonly highlightedLogLines = computed(() => this.logLines().map((line) => highlightLogLine(line)));

  constructor() {
    this.destroyRef.onDestroy(() => this.facade.clear());
    interval(SWARM_POLL_MS)
      .pipe(takeUntilDestroyed())
      .subscribe(() => this.loadSwarm());
    // Failed actions become error toasts; while the compose editor is open its errors stay inline above it.
    toastContributorFeedback({
      notify: this.notify,
      destroyRef: this.destroyRef,
      error$: this.facade.actionError$,
      clear: () => this.facade.clearActionError(),
      inline: () => this.composeEditor() !== null,
    });

    // Fill the editor once the files of an existing project arrived.
    effect(() => {
      const editor = this.composeEditor();
      const files = editor?.files;

      if (files && this.composeFilesLoadedFor !== files.name) {
        this.composeFilesLoadedFor = files.name;
        this.composeName = files.name;
        this.composeYaml.set(files.composeYaml);
        this.composeEnv.set(files.env);
      }

      if (!editor) {
        this.composeFilesLoadedFor = null;
      }
    });

    afterRenderEffect(() => {
      const containerId = this.selectedContainerId();
      const text = this.logText();
      const viewport = this.logsViewport()?.nativeElement;

      if (containerId !== this.lastPinnedContainerId) {
        this.lastPinnedContainerId = containerId;
        this.stickLogsToBottom = true;
      }

      if (!this.stickLogsToBottom || !viewport || text.length === 0) {
        return;
      }

      viewport.scrollTop = viewport.scrollHeight;
    });
  }

  ngOnInit(): void {
    this.enterIfReady();
  }

  ngOnChanges(changes: SimpleChanges): void {
    if (!changes['subscriptionId'] && !changes['itemId'] && !changes['adminMode']) {
      return;
    }

    this.enterIfReady();
  }

  open(ref: ContainerManagerResourceRef): void {
    this.stickLogsToBottom = true;
    this.swarmOpen.set(false);
    this.facade.select(ref);
    this.sidebarOpen.set(false);
  }

  isActive(ref: ContainerManagerResourceRef): boolean {
    const selected = this.selected();

    return selected?.type === ref.type && selected.id === ref.id;
  }

  refresh(): void {
    this.facade.reload();
    this.loadSwarm();
  }

  openSwarm(): void {
    this.facade.closeComposeEditor();
    this.facade.select(null);
    this.swarmOpen.set(true);
    this.sidebarOpen.set(false);
  }

  /** Without an answer the group stays as it is: the containers do not depend on it. */
  loadSwarm(): void {
    if (!this.enteredKey) return;

    this.swarmRequest?.unsubscribe();
    this.swarmRequest = this.swarms
      .ofService(this.subscriptionId, this.itemId, this.adminMode)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({ next: (overview) => this.serviceSwarm.set(overview), error: () => undefined });
  }

  /** Why a container cannot be changed here; null: it can. */
  lockedTitle({ owner, swarm }: ContainerManagerContainer): string | null {
    if (owner) return this.ownedTitle(owner);

    return swarm
      ? $localize`:@@featureContainerSwarm-errorTask:This container belongs to a swarm. Change its service there.`
      : null;
  }

  /** Containers of a compose project get their limits from its file. */
  containerLimitsTarget(container: ContainerManagerContainer): ContainerLimitsTarget | null {
    if (this.lockedTitle(container)) return null;

    if (container.composeProject) {
      const project = this.resources()?.composeProjects.find(({ name }) => name === container.composeProject);

      return project ? this.composeLimitsTarget(project) : null;
    }

    return { kind: 'container', subscriptionId: this.subscriptionId, itemId: this.itemId, container };
  }

  composeLimitsTarget(project: ContainerManagerComposeProject): ContainerLimitsTarget | null {
    return project.owner || !this.composeEditable(project)
      ? null
      : { kind: 'compose', subscriptionId: this.subscriptionId, itemId: this.itemId, name: project.name };
  }

  openLimits(target: ContainerLimitsTarget | null): void {
    if (!target) return;

    this.limitsTarget.set(target);
    this.limitsOpen.set(true);
  }

  cpuLimitText({ limits }: ContainerManagerContainer): string {
    return this.limitText(limits?.cpus == null ? null : formatNumber(limits.cpus, this.locale, '1.0-2'));
  }

  memoryLimitText({ limits }: ContainerManagerContainer): string {
    return this.limitText(limits?.memoryBytes == null ? null : formatBytes(limits.memoryBytes));
  }

  pidsLimitText({ limits }: ContainerManagerContainer): string {
    return this.limitText(limits?.pids == null ? null : String(limits.pids));
  }

  private limitText(value: string | null): string {
    return value === null ? this.noLimitText : $localize`:@@featureContainerManager-limitValue:limit ${value}:value:`;
  }

  setStatsRange(range: MetricRange): void {
    this.facade.setStatsHistoryRange(range, this.adminMode);
  }

  toggleSidebar(): void {
    this.sidebarOpen.update((open) => !open);
  }

  closeSidebar(): void {
    this.sidebarOpen.set(false);
  }

  dismissActionError(): void {
    this.facade.clearActionError();
  }

  isPending(type: ContainerManagerResourceType, id: string): boolean {
    return this.pendingAction() === `${type}:${id}`;
  }

  /** Start runs at once; stop and restart ask first (they interrupt the service). */
  containerAction(container: ContainerManagerContainer, action: ContainerManagerContainerAction): void {
    if (action === 'start') {
      this.facade.runContainerAction(container.id, action);

      return;
    }

    this.ask({
      title: action === 'stop' ? this.stopLabel : this.restartLabel,
      message:
        action === 'stop'
          ? $localize`:@@featureContainerManager-stopConfirm:Stop ${container.name}:name:? It stays stopped until it is started again (or Docker restarts it by its restart policy).`
          : $localize`:@@featureContainerManager-restartConfirm:Restart ${container.name}:name:? It is briefly unavailable.`,
      confirmLabel:
        action === 'stop'
          ? $localize`:@@featureContainerManager-stopSubmit:Stop`
          : $localize`:@@featureContainerManager-restartSubmit:Restart`,
      danger: action === 'stop',
      run: () => this.facade.runContainerAction(container.id, action),
    });
  }

  remove(type: ContainerManagerRemovableType, id: string, name: string): void {
    const titles: Record<ContainerManagerRemovableType, string> = {
      image: $localize`:@@featureContainerManager-removeImage:Remove image`,
      volume: $localize`:@@featureContainerManager-removeVolume:Remove volume`,
      network: $localize`:@@featureContainerManager-removeNetwork:Remove network`,
    };

    this.ask({
      title: titles[type],
      message:
        type === 'volume'
          ? $localize`:@@featureContainerManager-removeVolumeConfirm:Remove the volume ${name}:name:? Its data is deleted and cannot be restored.`
          : $localize`:@@featureContainerManager-removeConfirm:Remove ${name}:name: from the host?`,
      confirmLabel: this.removeLabel,
      danger: true,
      run: () => this.facade.removeResource(type, id),
    });
  }

  /** Copies a resource reference (container / project / volume / network name, image tag) for the Docker CLI. */
  async copyReference(value: string): Promise<void> {
    if (!value || !navigator.clipboard?.writeText) return;

    try {
      await navigator.clipboard.writeText(value);
      this.copiedValue.set(value);

      if (this.copiedTimer) clearTimeout(this.copiedTimer);

      this.copiedTimer = setTimeout(() => this.copiedValue.set(null), 2000);
    } catch {
      this.copiedValue.set(null);
    }
  }

  installDocker(): void {
    this.facade.installDocker();
  }

  // ---- Compose projects ----

  /** Multi-file projects can only be redeployed or removed here. */
  composeEditable(project: ContainerManagerComposeProject): boolean {
    return project.configFiles.length <= 1;
  }

  newCompose(): void {
    this.composeOrigin = null;
    this.composeNotes = [];
    this.envRevealed.set(true);
    this.composeName = '';
    this.composeYaml.set(NEW_COMPOSE_TEMPLATE);
    this.composeEnv.set('');
    this.composePull = true;
    this.composeRenewVolumes = false;
    this.swarmOpen.set(false);
    this.facade.openComposeEditor(null);
    this.sidebarOpen.set(false);
  }

  editCompose(name: string): void {
    this.envRevealed.set(false);
    this.composeYaml.set('');
    this.composeEnv.set('');
    this.composePull = false;
    this.composeRenewVolumes = false;
    this.facade.openComposeEditor(name);
  }

  cancelComposeEditor(): void {
    this.facade.closeComposeEditor();
  }

  saveComposeEditor(): void {
    const editor = this.composeEditor();

    if (!editor) return;

    const create = editor.name === null;

    this.facade.saveCompose(create ? this.composeName.trim() : editor.name!, create, {
      composeYaml: this.composeYaml(),
      env: this.composeEnv(),
      pull: this.composePull,
      renewVolumes: this.composeRenewVolumes,
      ...(create && this.composeOrigin ? { origin: this.composeOrigin } : {}),
    });
  }

  composeNameValid(): boolean {
    return /^[a-z0-9][a-z0-9_-]{0,62}$/.test(this.composeName.trim());
  }

  openRedeploy(name: string): void {
    this.composeTarget.set(name);
    this.redeployPull = false;
    this.redeployRenewVolumes = false;
    this.redeployOpen.set(true);
  }

  confirmRedeploy(): void {
    const name = this.composeTarget();

    if (name) {
      this.facade.redeployCompose(name, { pull: this.redeployPull, renewVolumes: this.redeployRenewVolumes });
    }

    this.redeployOpen.set(false);
  }

  /** A project of an add-on is removed there, unless the add-on does not know it any more. */
  composeRemovable({ owner }: ContainerManagerComposeProject): boolean {
    return !owner || !!owner.leftOver;
  }

  openRemoveCompose({ name, owner }: ContainerManagerComposeProject): void {
    this.composeTarget.set(name);
    this.removeComposeLeftOver.set(owner?.leftOver ? owner : null);
    this.removeComposeVolumes = false;
    this.removeComposeOpen.set(true);
  }

  confirmRemoveCompose(): void {
    const name = this.composeTarget();

    if (name) {
      this.facade.removeCompose(name, this.removeComposeVolumes);
    }

    this.removeComposeOpen.set(false);
  }

  confirm(): void {
    this.confirmation()?.run();
    this.confirmOpen.set(false);
    this.confirmation.set(null);
  }

  cancelConfirmation(): void {
    this.confirmation.set(null);
  }

  onLogsScroll(event: Event): void {
    const target = event.target;

    if (!(target instanceof HTMLElement)) {
      return;
    }

    this.stickLogsToBottom =
      target.scrollHeight - target.scrollTop - target.clientHeight <= LOGS_STICK_BOTTOM_THRESHOLD_PX;
  }

  containerState(container: ContainerManagerContainer): FpcTableState {
    const kind = containerStatusKind(container);
    const tones: Record<ContainerStatusKind, FpcBadgeTone> = {
      running: 'success',
      restarting: 'warning',
      paused: 'info',
      stopped: 'danger',
      unknown: 'neutral',
    };
    const labels: Record<ContainerStatusKind, string> = {
      running: $localize`:@@featureContainerManager-statusRunning:Running`,
      restarting: $localize`:@@featureContainerManager-statusRestarting:Restarting`,
      paused: $localize`:@@featureContainerManager-statusPaused:Paused`,
      stopped: $localize`:@@featureContainerManager-statusStopped:Stopped`,
      unknown: $localize`:@@featureContainerManager-statusUnknown:Unknown`,
    };

    return { label: labels[kind], tone: tones[kind], icon: CONTAINER_STATE_ICONS[kind] };
  }

  isRunning(container: ContainerManagerContainer): boolean {
    return containerStatusKind(container) === 'running';
  }

  // ---- Details ----

  containerFacts(container: ContainerManagerContainer): FpcKeyValueItem[] {
    return [
      { key: 'state', label: $localize`:@@featureContainerManager-factState:State`, value: container.status || null },
      { key: 'image', label: $localize`:@@featureContainerManager-colImage:Image`, value: container.image },
      container.swarm
        ? {
            key: 'swarm',
            label: $localize`:@@featureContainerSwarm-factService:Service of the swarm`,
            value: container.swarm.service,
          }
        : { key: 'compose', label: $localize`:@@featureContainerManager-factCompose:Compose project` },
      {
        key: 'health',
        label: $localize`:@@featureContainerManager-factHealth:Health check`,
        value: container.health ?? null,
      },
      {
        key: 'restarts',
        label: $localize`:@@featureContainerManager-factRestarts:Restarts`,
        value: container.restartCount ?? 0,
      },
      { key: 'ports', label: $localize`:@@featureContainerManager-factPorts:Ports`, value: this.portsText(container) },
      {
        key: 'id',
        label: $localize`:@@featureContainerManager-factId:ID`,
        value: container.id.slice(0, 12),
        mono: true,
      },
      {
        key: 'created',
        label: $localize`:@@featureContainerManager-factCreated:Created`,
        value: this.dockerDate(container.createdAt),
      },
    ];
  }

  composeFacts(project: ContainerManagerComposeProject): FpcKeyValueItem[] {
    return [
      {
        key: 'running',
        label: $localize`:@@featureContainerManager-factRunning:Running`,
        value: `${project.runningCount} / ${project.containerIds.length}`,
      },
      {
        key: 'services',
        label: $localize`:@@featureContainerManager-factServices:Services`,
        value: project.services.join(', ') || null,
      },
      {
        key: 'workingDir',
        label: $localize`:@@featureContainerManager-factWorkingDir:Directory`,
        value: project.workingDir,
        mono: true,
      },
      {
        key: 'configFiles',
        label: $localize`:@@featureContainerManager-factConfigFiles:Compose files`,
        value: project.configFiles.join(', ') || null,
        mono: true,
      },
    ];
  }

  imageFacts(image: ContainerManagerImage): FpcKeyValueItem[] {
    return [
      {
        key: 'tags',
        label: $localize`:@@featureContainerManager-factTags:Tags`,
        value: image.tags.join(', ') || $localize`:@@featureContainerManager-untagged:Untagged`,
      },
      { key: 'size', label: $localize`:@@featureContainerManager-factSize:Size`, value: formatBytes(image.sizeBytes) },
      { key: 'id', label: $localize`:@@featureContainerManager-factId:ID`, value: shortImageId(image.id), mono: true },
      {
        key: 'created',
        label: $localize`:@@featureContainerManager-factCreated:Created`,
        value: this.dockerDate(image.createdAt),
      },
    ];
  }

  volumeFacts(volume: ContainerManagerVolume): FpcKeyValueItem[] {
    return [
      { key: 'driver', label: $localize`:@@featureContainerManager-factDriver:Driver`, value: volume.driver },
      { key: 'compose', label: $localize`:@@featureContainerManager-factCompose:Compose project` },
      {
        key: 'mountpoint',
        label: $localize`:@@featureContainerManager-factMountpoint:Mount point`,
        value: volume.mountpoint,
        mono: true,
      },
      {
        key: 'created',
        label: $localize`:@@featureContainerManager-factCreated:Created`,
        value: this.dockerDate(volume.createdAt),
      },
    ];
  }

  networkFacts(network: ContainerManagerNetwork): FpcKeyValueItem[] {
    return [
      { key: 'driver', label: $localize`:@@featureContainerManager-factDriver:Driver`, value: network.driver },
      { key: 'scope', label: $localize`:@@featureContainerManager-factScope:Scope`, value: network.scope },
      { key: 'compose', label: $localize`:@@featureContainerManager-factCompose:Compose project` },
      {
        key: 'subnets',
        label: $localize`:@@featureContainerManager-factSubnets:Subnets`,
        value: network.subnets.join(', ') || null,
        mono: true,
      },
      {
        key: 'gateways',
        label: $localize`:@@featureContainerManager-factGateways:Gateways`,
        value: network.gateways.join(', ') || null,
        mono: true,
      },
      {
        key: 'internal',
        label: $localize`:@@featureContainerManager-factInternal:Internal`,
        value: network.internal
          ? $localize`:@@featureContainerManager-yes:Yes`
          : $localize`:@@featureContainerManager-no:No`,
      },
      ...(network.driver === 'overlay'
        ? [
            {
              key: 'attachable',
              label: $localize`:@@featureContainerManager-factAttachable:Single containers can join`,
              value: network.attachable
                ? $localize`:@@featureContainerManager-yes:Yes`
                : $localize`:@@featureContainerManager-no:No`,
            },
          ]
        : []),
      ...(network.stack
        ? [{ key: 'stack', label: $localize`:@@featureContainerSwarm-colStack:Stack`, value: network.stack }]
        : []),
      { key: 'id', label: $localize`:@@featureContainerManager-factId:ID`, value: network.id.slice(0, 12), mono: true },
    ];
  }

  /** Rows of the given resources (related lists in the details). */
  rowsFor(type: ContainerManagerResourceType, ids: readonly string[]): ResourceRow[] {
    const resources = this.resources();

    if (!resources) return [];

    const lists: Record<ContainerManagerResourceType, Array<{ key: string; entry: unknown }>> = {
      compose: resources.composeProjects.map((entry) => ({ key: entry.name, entry })),
      container: resources.containers.map((entry) => ({ key: entry.id, entry })),
      image: resources.images.map((entry) => ({ key: entry.id, entry })),
      volume: resources.volumes.map((entry) => ({ key: entry.name, entry })),
      network: resources.networks.map((entry) => ({ key: entry.id, entry })),
    };
    const wanted = new Set(ids);

    return lists[type].filter(({ key }) => wanted.has(key)).map(({ entry }) => this.rowOf(type, entry));
  }

  /** Networks of a container (by name) as rows. */
  networkRowsByName(names: readonly string[] | undefined): ResourceRow[] {
    const ids = (this.resources()?.networks ?? [])
      .filter((network) => (names ?? []).includes(network.name))
      .map((network) => network.id);

    return this.rowsFor('network', ids);
  }

  /** Named volumes a container mounts, as rows. */
  volumeRowsOf(container: ContainerManagerContainer): ResourceRow[] {
    return this.rowsFor(
      'volume',
      (container.mounts ?? []).flatMap((mount) => (mount.type === 'volume' && mount.name ? [mount.name] : [])),
    );
  }

  imageRef(container: ContainerManagerContainer): ContainerManagerResourceRef | null {
    return container.imageId && this.resources()?.images.some((image) => image.id === container.imageId)
      ? { type: 'image', id: container.imageId }
      : null;
  }

  composeRef(name: string | null | undefined): ContainerManagerResourceRef | null {
    return name && this.resources()?.composeProjects.some((project) => project.name === name)
      ? { type: 'compose', id: name }
      : null;
  }

  /** Docker timestamp in the console's medium date-time format ('-' when unknown). */
  dockerDate(value: string | null | undefined): string | null {
    const date = parseDockerDate(value);

    return date ? formatDate(date, 'medium', this.locale) : null;
  }

  private portsText(container: ContainerManagerContainer): string | null {
    return containerPortsText(container.ports ?? []);
  }

  private find(type: ContainerManagerResourceType): unknown {
    const selected = this.selected();
    const resources = this.resources();

    if (!selected || selected.type !== type || !resources) return null;

    switch (type) {
      case 'compose':
        return resources.composeProjects.find((project) => project.name === selected.id) ?? null;
      case 'container':
        return resources.containers.find((container) => container.id === selected.id) ?? null;
      case 'image':
        return resources.images.find((image) => image.id === selected.id) ?? null;
      case 'volume':
        return resources.volumes.find((volume) => volume.name === selected.id) ?? null;
      case 'network':
        return resources.networks.find((network) => network.id === selected.id) ?? null;
    }
  }

  private rowOf(type: ContainerManagerResourceType, entry: unknown): ResourceRow {
    switch (type) {
      case 'compose': {
        const project = entry as ContainerManagerComposeProject;
        const allRunning = project.containerIds.length > 0 && project.runningCount === project.containerIds.length;

        return {
          ref: { type, id: project.name },
          title: project.name,
          meta: project.services.join(', '),
          aside: null,
          count: `${project.runningCount} / ${project.containerIds.length}`,
          state: {
            label: allRunning ? this.containerStateLabel('running') : this.containerStateLabel('stopped'),
            tone: allRunning ? 'success' : project.runningCount > 0 ? 'warning' : 'danger',
            icon: CONTAINER_STATE_ICONS[allRunning ? 'running' : 'stopped'],
          },
          haystack: [project.name, ...project.services, project.workingDir ?? ''].join(' ').toLowerCase(),
        };
      }

      case 'container': {
        const container = entry as ContainerManagerContainer;

        return {
          ref: { type, id: container.id },
          title: container.name,
          meta: container.swarm ? container.swarm.service : container.image,
          aside: container.stats ? formatPercent(container.stats.cpuPercent) : null,
          state: this.containerState(container),
          haystack: [
            container.name,
            container.image,
            container.status,
            container.composeProject ?? '',
            container.swarm?.service ?? '',
            container.id,
          ]
            .join(' ')
            .toLowerCase(),
        };
      }

      case 'image': {
        const image = entry as ContainerManagerImage;

        return {
          ref: { type, id: image.id },
          title: image.tags[0] ?? shortImageId(image.id),
          meta: image.tags.length > 1 ? image.tags.slice(1).join(', ') : shortImageId(image.id),
          aside: formatBytes(image.sizeBytes),
          state: null,
          haystack: [...image.tags, image.id].join(' ').toLowerCase(),
        };
      }

      case 'volume': {
        const volume = entry as ContainerManagerVolume;

        return {
          ref: { type, id: volume.name },
          title: volume.name,
          meta: volume.composeProject ?? volume.driver,
          aside: null,
          state: null,
          haystack: [volume.name, volume.driver, volume.composeProject ?? ''].join(' ').toLowerCase(),
        };
      }

      case 'network': {
        const network = entry as ContainerManagerNetwork;

        return {
          ref: { type, id: network.id },
          title: network.name,
          meta: [network.driver, ...network.subnets].join(' '),
          aside: null,
          state: this.networkReach(network),
          haystack: [network.name, network.driver, ...network.subnets, network.composeProject ?? '', network.id]
            .join(' ')
            .toLowerCase(),
        };
      }
    }
  }

  /** Internal: no route out (Docker `internal` flag or the `none` network); external otherwise. */
  networkReach(network: ContainerManagerNetwork): FpcTableState {
    return isInternalNetwork(network)
      ? { label: $localize`:@@featureContainerManager-networkInternal:Internal`, tone: 'neutral', icon: 'lock' }
      : { label: $localize`:@@featureContainerManager-networkExternal:External`, tone: 'info', icon: 'globe2' };
  }

  private containerStateLabel(kind: ContainerStatusKind): string {
    return this.containerState({ state: kind === 'stopped' ? 'exited' : kind, status: '' } as ContainerManagerContainer)
      .label;
  }

  private ask(confirmation: PendingConfirmation): void {
    this.confirmation.set(confirmation);
    this.confirmOpen.set(true);
  }

  private enterIfReady(): void {
    const subscriptionId = this.subscriptionId?.trim() ?? '';
    const itemId = this.itemId?.trim() ?? '';

    if (!subscriptionId || !itemId) {
      return;
    }

    const key = `${this.adminMode}:${subscriptionId}:${itemId}`;

    if (key === this.enteredKey) {
      return;
    }

    this.enteredKey = key;
    this.facade.enter(subscriptionId, itemId, this.adminMode);
    this.swarmOpen.set(false);
    this.serviceSwarm.set(null);
    this.loadSwarm();

    // A draft handed over by another add-on (Application Store advanced mode) opens the new-project editor prefilled.
    const draft = this.composeDraftHandoff.take(subscriptionId, itemId);

    if (draft) {
      this.newCompose();
      this.composeName = draft.name;
      this.composeYaml.set(draft.composeYaml);
      this.composeEnv.set(draft.env);
      this.composeOrigin = draft.origin ?? null;
      this.composeNotes = draft.notes ?? [];
      this.envRevealed.set(false);
    }
  }

  private buildCpuChart(points: ContainerManagerStatsHistoryPoint[]) {
    if (points.length === 0) {
      return null;
    }

    return {
      series: [
        {
          name: $localize`:@@featureContainerManager-cpuSeries:CPU %`,
          data: points.map((point) => ({ x: Date.parse(point.timestamp), y: point.cpuPercent ?? 0 })),
        },
      ] as ApexAxisChartSeries,
      chart: fpcChart('area', 280) as ApexChart,
      colors: [fpcChartColor(0)],
      stroke: FPC_CHART_LINE_STROKE as ApexStroke,
      fill: FPC_CHART_AREA_FILL as ApexFill,
      dataLabels: { enabled: false } as ApexDataLabels,
      xaxis: HISTORY_TIME_AXIS,
      yaxis: {
        min: 0,
        max: 100,
        labels: { style: FPC_CHART_LABEL_STYLE, formatter: (value: number) => `${value.toFixed(0)}%` },
      },
      grid: FPC_CHART_GRID,
      legend: { show: false } as ApexLegend,
      responsive: BILLING_CHART_RESPONSIVE,
    };
  }

  private buildMemoryChart(points: ContainerManagerStatsHistoryPoint[]) {
    if (points.length === 0) {
      return null;
    }

    const values = points.flatMap((point) =>
      [point.memoryUsageBytes, point.memoryLimitBytes].filter((value): value is number => value != null && value > 0),
    );
    const maxBytes = Math.max(0, ...values);

    if (maxBytes <= 0) {
      return null;
    }

    return {
      series: [
        {
          name: $localize`:@@featureContainerManager-memorySeries:Memory`,
          data: points.map((point) => ({ x: Date.parse(point.timestamp), y: point.memoryUsageBytes ?? 0 })),
        },
      ] as ApexAxisChartSeries,
      chart: fpcChart('area', 280) as ApexChart,
      colors: [fpcChartColor(1)],
      stroke: FPC_CHART_LINE_STROKE as ApexStroke,
      fill: FPC_CHART_AREA_FILL as ApexFill,
      dataLabels: { enabled: false } as ApexDataLabels,
      xaxis: HISTORY_TIME_AXIS,
      yaxis: {
        min: 0,
        max: maxBytes,
        labels: { style: FPC_CHART_LABEL_STYLE, formatter: (value: number) => formatBytes(value) },
      },
      grid: FPC_CHART_GRID,
      legend: { show: false } as ApexLegend,
      responsive: BILLING_CHART_RESPONSIVE,
      tooltip: { y: { formatter: (value: number) => formatBytes(value) } } as ApexTooltip,
    };
  }
}
