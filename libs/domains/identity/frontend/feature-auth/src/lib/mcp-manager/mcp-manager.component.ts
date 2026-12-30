import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  inject,
  OnInit,
  signal,
} from '@angular/core';
import { takeUntilDestroyed, toObservable, toSignal } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import {
  IDENTITY_AUTH_ENVIRONMENT,
  McpAdminFacade,
  updateMcpSettingsFailure,
  updateMcpSettingsSuccess,
  type McpAccess,
  type McpActivityItem,
  type McpActivityOutcome,
  type McpOperation,
  type McpSettings,
} from '@forepath/identity/frontend';
import { NotifyService } from '@forepath/shared/frontend/data-access-notification-center';
import {
  FPC_DEFAULT_PAGE_SIZE,
  FpcAlertComponent,
  FpcButtonComponent,
  FpcCheckPickerComponent,
  FpcConfirmDialogComponent,
  FpcDataTableComponent,
  FpcDatePipe,
  FpcEmptyStateComponent,
  FpcFormControlComponent,
  FpcFormFieldComponent,
  FpcFormSwitchComponent,
  FpcItemCardComponent,
  FpcLabelComponent,
  FpcModalComponent,
  FpcModalFooterDirective,
  FpcPageHeaderComponent,
  FpcSpinnerComponent,
  FpcSummaryBarComponent,
  FpcSummaryCardComponent,
  FpcTabComponent,
  FpcTabGroupComponent,
  FpcTableCellDirective,
  type FpcCheckPickerItem,
  type FpcMenuItem,
  type FpcTableColumn,
  type FpcTableState,
} from '@forepath/shared/frontend/ui-components';
import { Actions, ofType } from '@ngrx/effects';
import { debounceTime } from 'rxjs';

import { IdentityMcpClientSetupModalComponent } from '../mcp-client-setup-modal/mcp-client-setup-modal.component';
import {
  copyToClipboard,
  mcpClientSetups,
  mcpServerName,
  mcpServerUrl,
  type McpClientSetup,
} from '../mcp-client-setup-modal/mcp-client-setups';
import { describePatScope } from '../scope-labels/pat-scope-labels';

type McpTab = 'overview' | 'access' | 'activity';

/** Why an operation is not offered; `null` = allowed. */
type BlockReason = 'operation' | 'area' | 'access' | null;

interface McpOperationRow extends McpOperation {
  areaLabel: string;
  blockedBy: BlockReason;
}

interface AccessForm {
  allowRead: boolean;
  allowWrite: boolean;
  allowDelete: boolean;
  allowedAreas: string[];
}

/** Administration of the MCP server: status and client setup, what AI clients may use, and what they did. */
@Component({
  selector: 'identity-auth-mcp-manager',
  standalone: true,
  imports: [
    FormsModule,
    FpcAlertComponent,
    FpcButtonComponent,
    FpcCheckPickerComponent,
    FpcConfirmDialogComponent,
    FpcDataTableComponent,
    FpcDatePipe,
    FpcEmptyStateComponent,
    FpcFormControlComponent,
    FpcFormFieldComponent,
    FpcFormSwitchComponent,
    FpcItemCardComponent,
    FpcLabelComponent,
    FpcModalComponent,
    FpcModalFooterDirective,
    FpcPageHeaderComponent,
    FpcSpinnerComponent,
    FpcSummaryBarComponent,
    FpcSummaryCardComponent,
    FpcTabComponent,
    FpcTabGroupComponent,
    FpcTableCellDirective,
    IdentityMcpClientSetupModalComponent,
  ],
  templateUrl: './mcp-manager.component.html',
  styleUrl: './mcp-manager.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class IdentityMcpManagerComponent implements OnInit {
  private readonly facade = inject(McpAdminFacade);
  private readonly environment = inject(IDENTITY_AUTH_ENVIRONMENT);
  private readonly actions$ = inject(Actions);
  private readonly notify = inject(NotifyService);
  private readonly destroyRef = inject(DestroyRef);

  readonly pageTitle = $localize`:@@featureMcp-title:MCP server`;
  readonly overviewLabel = $localize`:@@featureMcp-tabOverview:Overview`;
  readonly accessLabel = $localize`:@@featureMcp-tabAccess:Access`;
  readonly activityLabel = $localize`:@@featureMcp-tabActivity:Activity`;
  readonly statusLabel = $localize`:@@featureMcp-status:Status`;
  readonly addressLabel = $localize`:@@featureMcp-address:Server address`;
  readonly scopeLabel = $localize`:@@featureMcp-requiredScope:Required token scope`;
  readonly copyAddressLabel = $localize`:@@featureMcp-copyAddress:Copy server address`;
  readonly switchOffLabel = $localize`:@@featureMcp-switchOff:Switch off`;
  readonly switchOnLabel = $localize`:@@featureMcp-switchOn:Switch on`;
  readonly rulesLabel = $localize`:@@featureMcp-rules:Access rules`;
  readonly allowLabel = $localize`:@@featureMcp-allow:Allow`;
  readonly blockLabel = $localize`:@@featureMcp-block:Block`;
  readonly searchOperations = $localize`:@@featureMcp-searchOperations:Search operations`;
  readonly searchActivity = $localize`:@@featureMcp-searchActivity:Search by operation or area`;
  readonly searchClients = $localize`:@@featureMcp-searchClients:Search AI clients`;

  readonly state = this.facade.state;
  readonly settings = computed(() => this.state().settings);
  readonly saving = computed(() => this.state().saving);
  readonly activeTab = signal<McpTab>('overview');
  readonly url = mcpServerUrl(this.environment);

  // Overview
  readonly clients = mcpClientSetups(this.url, mcpServerName(this.environment.productName));
  readonly clientQuery = signal('');
  readonly visibleClients = computed(() => {
    const needle = this.clientQuery().trim().toLowerCase();

    return this.clients.filter((client) => this.clientName(client).toLowerCase().includes(needle));
  });
  readonly setupOpen = signal(false);
  readonly setupClientId = signal('claude-code');
  readonly switchOffOpen = signal(false);

  // Access
  readonly operationQuery = signal('');
  readonly accessFilter = signal<McpAccess | ''>('');
  readonly stateFilter = signal<'allowed' | 'blocked' | ''>('');
  readonly accessFiltersActive = computed(() => (this.accessFilter() ? 1 : 0) + (this.stateFilter() ? 1 : 0));
  readonly selectedOperations = signal<readonly string[]>([]);
  readonly rulesOpen = signal(false);
  rulesForm: AccessForm = { allowRead: true, allowWrite: true, allowDelete: true, allowedAreas: [] };

  readonly operations = computed<McpOperationRow[]>(() => {
    const settings = this.settings();

    return this.state().operations.map((operation) => ({
      ...operation,
      areaLabel: areaLabel(operation.area),
      blockedBy: settings ? blockReason(settings, operation) : null,
    }));
  });
  readonly visibleOperations = computed(() => {
    const words = this.operationQuery().toLowerCase().split(/\s+/).filter(Boolean);
    const access = this.accessFilter();
    const state = this.stateFilter();

    return this.operations().filter(
      (row) =>
        (!access || row.access === access) &&
        (!state || (state === 'blocked') === (row.blockedBy !== null)) &&
        words.every((word) => `${row.summary} ${row.id} ${row.area} ${row.areaLabel}`.toLowerCase().includes(word)),
    );
  });
  readonly areaItems = computed<FpcCheckPickerItem[]>(() =>
    [...new Set(this.state().operations.map((operation) => operation.area))]
      .map((area) => ({ id: area, label: areaLabel(area), code: area }))
      .sort((a, b) => a.label.localeCompare(b.label)),
  );

  // Activity
  readonly activityQuery = signal('');
  readonly outcomeFilter = signal<McpActivityOutcome | ''>('');
  readonly page = signal(1);
  readonly pageSize = signal(FPC_DEFAULT_PAGE_SIZE);
  private readonly activitySearch = toSignal(toObservable(this.activityQuery).pipe(debounceTime(300)), {
    initialValue: '',
  });

  readonly clientColumns: FpcTableColumn<McpClientSetup>[] = [
    {
      id: 'client',
      label: $localize`:@@featureMcp-client:AI client`,
      value: (row) => this.clientName(row),
      required: true,
      priority: 1,
    },
    {
      id: 'setup',
      label: $localize`:@@featureMcp-setup:Setup`,
      value: (row) =>
        row.file ??
        (row.name
          ? $localize`:@@featureMcp-setupCommand:Command`
          : $localize`:@@featureMcp-setupManual:Address and header`),
      priority: 1,
    },
  ];
  readonly operationColumns: FpcTableColumn<McpOperationRow>[] = [
    {
      id: 'state',
      label: $localize`:@@featureMcp-colState:State`,
      type: 'state',
      state: (row) => operationState(row.blockedBy),
    },
    {
      id: 'summary',
      label: $localize`:@@featureMcp-colOperation:Operation`,
      value: (row) => row.summary,
      required: true,
      priority: 1,
    },
    { id: 'area', label: $localize`:@@featureMcp-colArea:Area`, value: (row) => row.areaLabel, priority: 2 },
    {
      id: 'access',
      label: $localize`:@@featureMcp-colAccess:Access`,
      value: (row) => accessLabel(row.access),
      priority: 1,
      width: '8rem',
    },
    {
      id: 'id',
      label: $localize`:@@featureMcp-colName:Name`,
      value: (row) => row.id,
      mono: true,
      priority: 3,
    },
  ];
  readonly activityColumns: FpcTableColumn<McpActivityItem>[] = [
    {
      id: 'outcome',
      label: $localize`:@@featureMcp-colResult:Result`,
      type: 'state',
      state: (row) => outcomeState(row.outcome),
    },
    {
      id: 'operation',
      label: $localize`:@@featureMcp-colOperation:Operation`,
      value: (row) => this.operationSummary(row.operation),
      required: true,
      priority: 1,
    },
    {
      id: 'access',
      label: $localize`:@@featureMcp-colAccess:Access`,
      value: (row) => accessLabel(row.access),
      priority: 2,
      width: '8rem',
    },
    {
      id: 'user',
      label: $localize`:@@featureMcp-colUser:User`,
      value: (row) => row.userEmail ?? '—',
      priority: 1,
    },
    {
      id: 'token',
      label: $localize`:@@featureMcp-colToken:Token`,
      value: (row) => row.tokenName ?? '—',
      priority: 2,
    },
    {
      id: 'duration',
      label: $localize`:@@featureMcp-colDuration:Duration`,
      value: (row) => `${(row.durationMs / 1000).toFixed(1)} s`,
      priority: 3,
      width: '7rem',
    },
    { id: 'createdAt', label: $localize`:@@featureMcp-colTime:Time`, priority: 1 },
  ];

  readonly clientRowId = (row: McpClientSetup) => row.id;
  readonly clientRowMenu = (): FpcMenuItem[] => [
    { id: 'setup', label: $localize`:@@featureMcp-showSetup:Show setup`, icon: 'plug' },
  ];
  readonly operationRowMenu = (row: McpOperationRow): FpcMenuItem[] =>
    row.blockedBy === 'operation'
      ? [{ id: 'allow', label: this.allowLabel, icon: 'check-circle' }]
      : [{ id: 'block', label: this.blockLabel, icon: 'slash-circle' }];

  private readonly summaries = computed(
    () => new Map(this.state().operations.map((operation) => [operation.id, operation.summary])),
  );

  constructor() {
    effect(() => {
      const search = this.activitySearch();
      const outcome = this.outcomeFilter();
      const limit = this.pageSize();
      const offset = (this.page() - 1) * limit;

      if (this.activeTab() === 'activity') {
        this.facade.loadActivity({ limit, offset, search, ...(outcome ? { outcome } : {}) });
      }
    });
  }

  ngOnInit(): void {
    this.facade.loadSettings();
    this.facade.loadOperations();
    this.actions$.pipe(ofType(updateMcpSettingsSuccess), takeUntilDestroyed(this.destroyRef)).subscribe(() => {
      this.switchOffOpen.set(false);
      this.rulesOpen.set(false);
      this.selectedOperations.set([]);
      this.notify.success($localize`:@@featureMcp-saved:MCP settings saved.`);
    });
    this.actions$
      .pipe(ofType(updateMcpSettingsFailure), takeUntilDestroyed(this.destroyRef))
      .subscribe(({ error }) => this.notify.error(error));
  }

  refresh(): void {
    this.facade.loadSettings();
    this.facade.loadOperations();
  }

  refreshActivity(): void {
    const limit = this.pageSize();
    const outcome = this.outcomeFilter();

    this.facade.loadActivity({
      limit,
      offset: (this.page() - 1) * limit,
      search: this.activitySearch(),
      ...(outcome ? { outcome } : {}),
    });
  }

  setActivityQuery(query: string): void {
    this.activityQuery.set(query);
    this.page.set(1);
  }

  setOutcome(outcome: McpActivityOutcome | ''): void {
    this.outcomeFilter.set(outcome);
    this.page.set(1);
  }

  clearAccessFilters(): void {
    this.accessFilter.set('');
    this.stateFilter.set('');
  }

  async copyAddress(): Promise<void> {
    if (await copyToClipboard(this.url)) {
      this.notify.success($localize`:@@featureMcp-addressCopied:Server address copied.`);
    }
  }

  showSetup(client: McpClientSetup): void {
    this.setupClientId.set(client.id);
    this.setupOpen.set(true);
  }

  setEnabled(enabled: boolean): void {
    this.facade.updateSettings({ enabled });
  }

  openRules(): void {
    const settings = this.settings();

    if (!settings) {
      return;
    }

    this.rulesForm = {
      allowRead: settings.allowRead,
      allowWrite: settings.allowWrite,
      allowDelete: settings.allowDelete,
      allowedAreas: this.areaItems()
        .map((item) => item.id)
        .filter((area) => !settings.disabledAreas.includes(area)),
    };
    this.rulesOpen.set(true);
  }

  saveRules(): void {
    const { allowedAreas, ...access } = this.rulesForm;
    const shown = this.areaItems().map((item) => item.id);
    // Areas of add-ons that are not installed right now keep their setting.
    const hidden = (this.settings()?.disabledAreas ?? []).filter((area) => !shown.includes(area));

    this.facade.updateSettings({
      ...access,
      disabledAreas: [...hidden, ...shown.filter((area) => !allowedAreas.includes(area))],
    });
  }

  setBlocked(ids: readonly string[], blocked: boolean): void {
    const current = this.settings()?.disabledOperations ?? [];

    this.facade.updateSettings({
      disabledOperations: blocked
        ? [...new Set([...current, ...ids])]
        : current.filter((operation) => !ids.includes(operation)),
    });
  }

  clientName(client: McpClientSetup): string {
    return client.name ?? $localize`:@@featureMcp-otherClient:Other client (HTTP)`;
  }

  operationSummary(id: string): string {
    return this.summaries().get(id) ?? id;
  }
}

function areaLabel(area: string): string {
  return describePatScope(`${area}:read`).label;
}

function accessLabel(access: McpAccess): string {
  switch (access) {
    case 'read':
      return $localize`:@@featureMcp-accessRead:Read`;
    case 'write':
      return $localize`:@@featureMcp-accessWrite:Write`;
    case 'delete':
      return $localize`:@@featureMcp-accessDelete:Delete`;
  }
}

function blockReason(settings: McpSettings, operation: McpOperation): BlockReason {
  if (settings.disabledOperations.includes(operation.id)) {
    return 'operation';
  }

  if (settings.disabledAreas.includes(operation.area)) {
    return 'area';
  }

  const allowed = { read: settings.allowRead, write: settings.allowWrite, delete: settings.allowDelete };

  return allowed[operation.access] ? null : 'access';
}

function operationState(blockedBy: BlockReason): FpcTableState {
  switch (blockedBy) {
    case 'operation':
      return { label: $localize`:@@featureMcp-stateBlocked:Blocked`, tone: 'danger', icon: 'slash-circle' };
    case 'area':
      return {
        label: $localize`:@@featureMcp-stateBlockedArea:Blocked (area)`,
        tone: 'warning',
        icon: 'slash-circle',
      };
    case 'access':
      return {
        label: $localize`:@@featureMcp-stateBlockedAccess:Blocked (access type)`,
        tone: 'warning',
        icon: 'slash-circle',
      };
    default:
      return { label: $localize`:@@featureMcp-stateAllowed:Allowed`, tone: 'success', icon: 'check-circle' };
  }
}

function outcomeState(outcome: McpActivityOutcome): FpcTableState {
  switch (outcome) {
    case 'success':
      return { label: $localize`:@@featureMcp-outcomeSuccess:Successful`, tone: 'success', icon: 'check-circle' };
    case 'denied':
      return { label: $localize`:@@featureMcp-outcomeDenied:Not allowed`, tone: 'warning', icon: 'slash-circle' };
    default:
      return { label: $localize`:@@featureMcp-outcomeFailed:Failed`, tone: 'danger', icon: 'x-circle' };
  }
}
