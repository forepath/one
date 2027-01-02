import { HttpErrorResponse } from '@angular/common/http';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  Input,
  OnChanges,
  computed,
  inject,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import {
  NodeAgentsService,
  type NodeAction,
  type NodeActionStatus,
  type NodeAgentDetail,
} from '@forepath/decabill/frontend/data-access-billing-console';
import { LogOutputComponent } from '@forepath/decabill/frontend/ui-server-resources';
import { NotifyService } from '@forepath/shared/frontend/data-access-notification-center';
import {
  FpcAlertComponent,
  FpcBadgeComponent,
  FpcButtonComponent,
  FpcButtonGroupComponent,
  FpcConfirmDialogComponent,
  FpcDataTableComponent,
  FpcKeyValueDirective,
  FpcKeyValueListComponent,
  FpcLaneHeaderComponent,
  FpcPanelComponent,
  FpcSpinnerComponent,
  FpcTableCellDirective,
  FpcTableRowDetailDirective,
  type FpcBadgeTone,
  type FpcDataTableLabels,
  type FpcKeyValueItem,
  type FpcTableColumn,
} from '@forepath/shared/frontend/ui-components';
import type { Observable, Subscription } from 'rxjs';

type AdminOperation = 'probe' | 'update' | 'install' | 'revoke';

/** Toast of a finished admin operation. */
interface NodeAgentOutcome {
  tone: 'success' | 'warning' | 'danger';
  message: string;
}

const SEARCH_DEBOUNCE_MS = 300;

/** Badge tone per action status. Exported for tests. */
export function nodeActionStatusTone(status: NodeActionStatus): FpcBadgeTone {
  switch (status) {
    case 'succeeded':
      return 'success';
    case 'failed':
    case 'timed_out':
      return 'danger';
    case 'expired':
    case 'canceled':
      return 'neutral';
    default:
      return 'info';
  }
}

/** Localized label per action status. Exported for tests. */
export function nodeActionStatusLabel(status: NodeActionStatus): string {
  const labels: Record<NodeActionStatus, string> = {
    queued: $localize`:@@featureNodeAgent-actionQueued:Queued`,
    dispatched: $localize`:@@featureNodeAgent-actionDispatched:Sent`,
    running: $localize`:@@featureNodeAgent-actionRunning:Running`,
    succeeded: $localize`:@@featureNodeAgent-actionSucceeded:Succeeded`,
    failed: $localize`:@@featureNodeAgent-actionFailed:Failed`,
    timed_out: $localize`:@@featureNodeAgent-actionTimedOut:Timed out`,
    expired: $localize`:@@featureNodeAgent-actionExpired:Expired`,
    canceled: $localize`:@@featureNodeAgent-actionCanceled:Canceled`,
  };

  return labels[status] ?? status;
}

/** Readable purpose of a node action. Exported for tests. */
export function nodeActionPurposeLabel(purpose: string): string {
  const labels: Record<string, string> = {
    'provisioning-script': $localize`:@@featureNodeAgent-purposeProvisioning:Provisioning script`,
    'addon-provision': $localize`:@@featureNodeAgent-purposeAddonProvision:Add-on setup`,
    'addon-deprovision': $localize`:@@featureNodeAgent-purposeAddonDeprovision:Add-on removal`,
    'stack-update': $localize`:@@featureNodeAgent-purposeStackUpdate:Stack update`,
    'config-change': $localize`:@@featureNodeAgent-purposeConfigChange:Configuration change`,
    'container-manager': $localize`:@@featureNodeAgent-purposeContainerManager:Containers`,
    'docker-setup': $localize`:@@featureNodeAgent-purposeDockerSetup:Docker setup`,
    antivirus: $localize`:@@featureNodeAgent-purposeAntivirus:Antivirus`,
    'antivirus-setup': $localize`:@@featureNodeAgent-purposeAntivirusSetup:Antivirus setup`,
    'update-manager': $localize`:@@featureNodeAgent-purposeUpdateManager:Updates`,
    'update-manager-setup': $localize`:@@featureNodeAgent-purposeUpdateManagerSetup:Update setup`,
    'network-manager': $localize`:@@featureNodeAgent-purposeNetworkManager:Network`,
    'network-manager-setup': $localize`:@@featureNodeAgent-purposeNetworkManagerSetup:Network setup`,
    'backup-manager': $localize`:@@featureNodeAgent-purposeBackups:Backups`,
    'backup-manager-setup': $localize`:@@featureNodeAgent-purposeBackupsSetup:Backup setup`,
    'addon-metrics': $localize`:@@featureNodeAgent-purposeMetrics:Metrics script`,
    'agent-update': $localize`:@@featureNodeAgent-purposeAgentUpdate:Agent update`,
  };

  return labels[purpose] ?? purpose;
}

/**
 * Node agent section of the service Details tab: connection status, version and the action history. Admins also see
 * host facts, the listener and the output of actions, and can check the listener, update, (re)install or revoke the
 * agent. Without an agent the section is hidden for customers.
 */
@Component({
  selector: 'framework-node-agent-section',
  standalone: true,
  imports: [
    FpcAlertComponent,
    FpcBadgeComponent,
    FpcButtonComponent,
    FpcButtonGroupComponent,
    FpcConfirmDialogComponent,
    FpcDataTableComponent,
    FpcKeyValueDirective,
    FpcKeyValueListComponent,
    FpcLaneHeaderComponent,
    FpcPanelComponent,
    FpcSpinnerComponent,
    FpcTableCellDirective,
    FpcTableRowDetailDirective,
    LogOutputComponent,
  ],
  templateUrl: './node-agent-section.component.html',
  styleUrl: './node-agent-section.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class NodeAgentSectionComponent implements OnChanges {
  @Input({ required: true }) subscriptionId!: string;
  @Input({ required: true }) itemId!: string;
  @Input() adminMode = false;

  private readonly service = inject(NodeAgentsService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly notify = inject(NotifyService);

  readonly detail = signal<NodeAgentDetail | null>(null);
  /** True once loaded and the service has no agent (404). */
  readonly missing = signal(false);
  readonly loading = signal(false);
  readonly busy = signal<AdminOperation | null>(null);
  /** Load failure of the status or the operations (operation results and failures are toasts). */
  readonly error = signal<string | null>(null);
  readonly confirm = signal<'install' | 'revoke' | null>(null);

  /** Server-side search (operation, status, kind, exit code), page and page size of the history. */
  readonly query = signal('');
  readonly page = signal(1);
  readonly pageSize = signal(10);
  readonly actions = signal<NodeAction[]>([]);
  readonly actionsTotal = signal<number | null>(null);
  readonly loadingActions = signal(false);
  private actionsRequest?: Subscription;
  private searchTimer?: ReturnType<typeof setTimeout>;
  /** Admin: operation whose output is shown under its row. */
  readonly expandedId = signal<string | null>(null);

  readonly labels = {
    actions: $localize`:@@featureNodeAgent-actions:Actions of the node agent`,
    probe: $localize`:@@featureNodeAgent-probe:Check listener`,
    update: $localize`:@@featureNodeAgent-update:Update agent`,
    install: $localize`:@@featureNodeAgent-install:Install agent`,
    reinstall: $localize`:@@featureNodeAgent-reinstall:Reinstall agent`,
    revoke: $localize`:@@featureNodeAgent-revoke:Revoke`,
  };
  readonly historyLabel = $localize`:@@featureNodeAgent-historyAria:Recent operations of the node agent`;
  readonly searchPlaceholder = $localize`:@@featureNodeAgent-searchOperations:Search operations`;
  readonly tableLabels: Partial<FpcDataTableLabels> = {
    empty: $localize`:@@featureNodeAgent-noActions:No operations yet.`,
  };
  readonly actionId = (action: NodeAction) => action.id;
  readonly columns: readonly FpcTableColumn<NodeAction>[] = [
    {
      id: 'status',
      label: $localize`:@@featureNodeAgent-colStatus:Status`,
      type: 'state',
      iconOnly: false,
      state: (action) => ({ label: nodeActionStatusLabel(action.status), tone: nodeActionStatusTone(action.status) }),
    },
    {
      id: 'purpose',
      label: $localize`:@@featureNodeAgent-colPurpose:Operation`,
      value: (action) => nodeActionPurposeLabel(action.purpose),
      sortable: false,
      required: true,
    },
    {
      id: 'mode',
      label: $localize`:@@featureNodeAgent-colMode:Mode`,
      value: (action) =>
        action.mode === 'durable'
          ? $localize`:@@featureNodeAgent-modeDurable:Durable`
          : $localize`:@@featureNodeAgent-modeInteractive:Interactive`,
      sortable: false,
    },
    {
      id: 'exitCode',
      label: $localize`:@@featureNodeAgent-colExitCode:Exit code`,
      value: (action) => action.exitCode,
      sortable: false,
      align: 'end',
      width: '7rem',
    },
    {
      id: 'createdAt',
      label: $localize`:@@featureNodeAgent-colCreated:Queued`,
      value: (action) => new Date(action.createdAt).toLocaleString(),
      sortable: false,
      width: '12rem',
    },
  ];

  readonly facts = computed<FpcKeyValueItem[]>(() => {
    const detail = this.detail();

    if (!detail) return [];

    const items: FpcKeyValueItem[] = [
      { key: 'connection', label: $localize`:@@featureNodeAgent-connection:Connection` },
      {
        key: 'version',
        label: $localize`:@@featureNodeAgent-version:Agent version`,
        value: detail.agentVersion,
        hint: this.updateAvailable()
          ? $localize`:@@featureNodeAgent-updateAvailable:Version ${detail.latestVersion}:VERSION: is available`
          : null,
      },
      {
        key: 'lastSeen',
        label: $localize`:@@featureNodeAgent-lastSeen:Last seen`,
        value: this.formatDate(detail.lastSeenAt),
      },
      {
        key: 'enrolled',
        label: $localize`:@@featureNodeAgent-enrolled:Enrolled`,
        value: this.formatDate(detail.enrolledAt),
      },
      {
        key: 'rotated',
        label: $localize`:@@featureNodeAgent-keyRotated:Identity key rotated`,
        value: this.formatDate(detail.identityRotatedAt),
      },
    ];

    if (this.adminMode && detail.listener) {
      items.push({
        key: 'listener',
        label: $localize`:@@featureNodeAgent-listener:Listener`,
        value: detail.listener.port ? String(detail.listener.port) : null,
        hint: detail.listener.lastProbeAt
          ? detail.listener.lastProbeOk
            ? $localize`:@@featureNodeAgent-listenerOk:Reachable at last check`
            : $localize`:@@featureNodeAgent-listenerFailed:Not reachable at last check`
          : null,
      });
      items.push({
        key: 'fingerprint',
        label: $localize`:@@featureNodeAgent-listenerFingerprint:Listener certificate`,
        value: detail.listener.certificateFingerprint,
        mono: true,
      });
    }

    if (this.adminMode && detail.hostFacts) {
      const facts = detail.hostFacts;
      const fact = (key: string): string | null => (typeof facts[key] === 'string' ? (facts[key] as string) : null);

      items.push(
        {
          key: 'hostname',
          label: $localize`:@@featureNodeAgent-hostname:Hostname`,
          value: fact('hostname'),
          mono: true,
        },
        { key: 'os', label: $localize`:@@featureNodeAgent-os:Operating system`, value: fact('os') },
        { key: 'kernel', label: $localize`:@@featureNodeAgent-kernel:Kernel`, value: fact('kernel'), mono: true },
        { key: 'arch', label: $localize`:@@featureNodeAgent-arch:Architecture`, value: fact('arch') },
      );
      items.push({
        key: 'runtime',
        label: $localize`:@@featureNodeAgent-runtime:Node.js`,
        value: typeof facts['nodeVersion'] === 'string' ? facts['nodeVersion'] : null,
        mono: true,
      });
    }

    return items;
  });

  readonly updateAvailable = computed(() => {
    const detail = this.detail();

    return (
      !!detail &&
      detail.status === 'enrolled' &&
      !!detail.latestVersion &&
      !!detail.agentVersion &&
      detail.latestVersion !== detail.agentVersion
    );
  });

  ngOnChanges(): void {
    this.load();
  }

  load(): void {
    this.loading.set(true);
    this.error.set(null);
    this.service
      .getDetail(this.subscriptionId, this.itemId, this.adminMode)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (detail) => {
          this.detail.set(detail);
          this.missing.set(false);
          this.loading.set(false);

          this.loadActions();
        },
        error: (error: unknown) => {
          this.loading.set(false);
          this.detail.set(null);

          if (error instanceof HttpErrorResponse && error.status === 404) {
            this.missing.set(true);
          } else {
            this.error.set($localize`:@@featureNodeAgent-loadFailed:The node agent status could not be loaded.`);
          }
        },
      });
  }

  onQueryChange(query: string): void {
    this.query.set(query);
    clearTimeout(this.searchTimer);
    this.searchTimer = setTimeout(() => {
      this.page.set(1);
      this.loadActions();
    }, SEARCH_DEBOUNCE_MS);
  }

  onPageChange(page: number): void {
    this.page.set(page);
    this.loadActions();
  }

  onPageSizeChange(pageSize: number): void {
    this.pageSize.set(pageSize);
    this.page.set(1);
    this.loadActions();
  }

  loadActions(): void {
    if (!this.detail()) return;

    this.actionsRequest?.unsubscribe();
    this.loadingActions.set(true);
    this.actionsRequest = this.service
      .getActions(
        this.subscriptionId,
        this.itemId,
        { page: this.page(), pageSize: this.pageSize(), q: this.query() },
        this.adminMode,
      )
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (result) => {
          this.actions.set(result.items);
          this.actionsTotal.set(result.total);
          this.loadingActions.set(false);
        },
        error: () => {
          this.loadingActions.set(false);
          this.error.set($localize`:@@featureNodeAgent-actionsFailed:The operations could not be loaded.`);
        },
      });
  }

  probe(): void {
    this.run('probe', this.service.probe(this.subscriptionId, this.itemId), (result) =>
      result.reachable
        ? {
            tone: 'success',
            message: $localize`:@@featureNodeAgent-probeOk:The listener answered and proved the node identity.`,
          }
        : {
            tone: 'warning',
            message: $localize`:@@featureNodeAgent-probeFailed:The listener is not reachable: ${result.reason ?? ''}:REASON:`,
          },
    );
  }

  update(): void {
    this.run('update', this.service.update(this.subscriptionId, this.itemId), () => ({
      tone: 'success',
      message: $localize`:@@featureNodeAgent-updateQueued:The update was queued. The agent restarts with the new version.`,
    }));
  }

  install(): void {
    this.confirm.set(null);
    this.run('install', this.service.install(this.subscriptionId, this.itemId), (result) =>
      result.exitCode === 0
        ? {
            tone: 'success',
            message: $localize`:@@featureNodeAgent-installOk:The agent was installed and enrolls in a moment.`,
          }
        : {
            tone: 'danger',
            message: $localize`:@@featureNodeAgent-installFailed:The installer ended with exit code ${result.exitCode ?? '–'}:CODE:.`,
          },
    );
  }

  revoke(): void {
    this.confirm.set(null);
    this.run('revoke', this.service.revoke(this.subscriptionId, this.itemId), () => ({
      tone: 'success',
      message: $localize`:@@featureNodeAgent-revoked:The agent was revoked. Operations use SSH again.`,
    }));
  }

  toggleOutput(action: NodeAction): void {
    if (!this.adminMode) return;

    this.expandedId.update((current) => (current === action.id ? null : action.id));
  }

  hasOutput(action: NodeAction): boolean {
    return !!(action.stdout || action.stderr || action.error);
  }

  /** Runs an admin operation; its outcome (result or failure) becomes a toast. */
  private run<T>(operation: AdminOperation, request: Observable<T>, outcome: (result: T) => NodeAgentOutcome): void {
    this.busy.set(operation);
    request.pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (result) => {
        this.busy.set(null);
        this.notify.result(outcome(result));
        this.load();
      },
      error: (error: unknown) => {
        this.busy.set(null);
        this.notify.error(
          error instanceof HttpErrorResponse && typeof error.error?.message === 'string'
            ? error.error.message
            : $localize`:@@featureNodeAgent-operationFailed:The operation failed.`,
        );
      },
    });
  }

  private formatDate(value: string | null): string | null {
    return value ? new Date(value).toLocaleString() : null;
  }
}
