import { CommonModule } from '@angular/common';
import {
  Component,
  computed,
  DestroyRef,
  inject,
  LOCALE_ID,
  OnInit,
  signal,
  ChangeDetectionStrategy,
} from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { RouterModule } from '@angular/router';
import {
  AtlassianContextImportFacade,
  clearExternalImportMarkersFailure,
  clearExternalImportMarkersSuccess,
  ClientsFacade,
  ContextImportAdminService,
  runExternalImportConfigFailure,
  runExternalImportConfigSuccess,
  testAtlassianConnectionFailure,
  testAtlassianConnectionSuccess,
  createAtlassianConnectionFailure,
  createAtlassianConnectionSuccess,
  createExternalImportConfigFailure,
  createExternalImportConfigSuccess,
  deleteAtlassianConnectionFailure,
  deleteAtlassianConnectionSuccess,
  deleteExternalImportConfigFailure,
  deleteExternalImportConfigSuccess,
  KnowledgeFacade,
  TicketsFacade,
  updateAtlassianConnectionFailure,
  updateAtlassianConnectionSuccess,
  updateExternalImportConfigFailure,
  updateExternalImportConfigSuccess,
  type AtlassianConnectionAuthType,
  type AtlassianSiteConnectionDto,
  type ClientResponseDto,
  type CreateExternalImportConfigDto,
  type ExternalImportConfigDto,
  type ExternalImportKind,
  type KnowledgeNodeDto,
  type TicketResponseDto,
  type TicketStatus,
  type UpdateExternalImportConfigDto,
} from '@forepath/agenstra/frontend/data-access-agent-console';
import { NotifyService } from '@forepath/shared/frontend/data-access-notification-center';
import {
  FpcAlertComponent,
  FpcButtonComponent,
  FpcConfirmDialogComponent,
  FpcDataTableComponent,
  FpcEmptyStateComponent,
  FpcFormCheckComponent,
  FpcFormCheckGroupComponent,
  FpcFormControlComponent,
  FpcFormFieldComponent,
  FpcItemCardComponent,
  FpcModalComponent,
  FpcModalFooterDirective,
  FpcPageHeaderComponent,
  FpcTabComponent,
  FpcTabGroupComponent,
  FpcTableCellDirective,
  FpcTableRowDetailDirective,
  FpcTypeaheadSelectComponent,
  fpcCopyText,
  fpcFormatDateTime,
  fpcRunBulk,
  type FpcTableState,
  type FpcMenuItem,
  type FpcTableColumn,
  FpcDatePipe,
} from '@forepath/shared/frontend/ui-components';
import { Actions, ofType } from '@ngrx/effects';
import { firstValueFrom } from 'rxjs';

import { resolveNamedDisplayLabel } from '../display-name.util';
import {
  AG_DL_CLEAR_MARKERS,
  AG_DL_DELETE,
  AG_DL_EDIT,
  AG_DL_RUN_NOW,
  AG_DL_TEST,
  agBulkSummary,
  agCopyIdItem,
} from '../shared/data-list';
import { agServerPage } from '../shared/server-page';

import {
  type AtlassianConnectionFormErrors,
  type AtlassianConnectionFormField,
  type AtlassianConnectionFormModel,
  emptyAtlassianConnectionForm,
  hasAtlassianConnectionFormErrors,
  toCreateAtlassianConnectionDto,
  toUpdateAtlassianConnectionDto,
  validateAtlassianConnectionForm,
} from './atlassian-connection-form.util';
import { DEFAULT_ATLASSIAN_CONFLUENCE_CQL, DEFAULT_ATLASSIAN_JIRA_JQL } from './atlassian-import-defaults';
import {
  filterKnowledgeFoldersForImportSuggest,
  filterTicketsForImportParentSuggest,
  flattenKnowledgeFolders,
} from './atlassian-import-parent-suggest.utils';
import { buildConfluenceImportSearchCql } from './confluence-import-search-cql.util';

export type AtlassianImportAdminLane = 'connections' | 'configs';

@Component({
  selector: 'framework-atlassian-import-admin',
  standalone: true,
  imports: [
    FpcDatePipe,
    CommonModule,
    FormsModule,
    RouterModule,
    FpcAlertComponent,
    FpcButtonComponent,
    FpcConfirmDialogComponent,
    FpcDataTableComponent,
    FpcEmptyStateComponent,
    FpcFormCheckComponent,
    FpcFormCheckGroupComponent,
    FpcFormControlComponent,
    FpcFormFieldComponent,
    FpcItemCardComponent,
    FpcModalComponent,
    FpcModalFooterDirective,
    FpcPageHeaderComponent,
    FpcTabComponent,
    FpcTabGroupComponent,
    FpcTableCellDirective,
    FpcTableRowDetailDirective,
    FpcTypeaheadSelectComponent,
  ],
  templateUrl: './atlassian-import-admin.component.html',
  changeDetection: ChangeDetectionStrategy.Eager,
  styleUrl: './atlassian-import-admin.component.scss',
})
export class AtlassianImportAdminComponent implements OnInit {
  readonly createConnectionModalOpen = signal(false);
  readonly createConfigModalOpen = signal(false);
  readonly editConnectionModalOpen = signal(false);
  readonly editConfigModalOpen = signal(false);
  readonly deleteConnectionModalOpen = signal(false);
  readonly deleteConfigModalOpen = signal(false);
  readonly clearMarkersModalOpen = signal(false);

  private readonly facade = inject(AtlassianContextImportFacade);
  private readonly adminService = inject(ContextImportAdminService);
  private readonly clientsFacade = inject(ClientsFacade);
  private readonly ticketsFacade = inject(TicketsFacade);
  private readonly knowledgeFacade = inject(KnowledgeFacade);
  private readonly actions$ = inject(Actions);
  private readonly notify = inject(NotifyService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly locale = inject(LOCALE_ID);

  readonly pageTitle = $localize`:@@featureAtlassianImportAdmin-pageTitle:Atlassian connections`;
  readonly pageSubtitle = $localize`:@@featureAtlassianImportAdmin-pageSubtitle:Atlassian Jira and Confluence sites, and the imports that pull their issues and pages into workspaces.`;
  readonly refreshTitle = $localize`:@@featureAtlassianImportAdmin-refresh:Refresh`;
  readonly dismissAriaLabel = $localize`:@@featureAtlassianImportAdmin-dismiss:Dismiss`;
  readonly searchConnectionsPlaceholder = $localize`:@@featureAtlassianImportAdmin-searchConnectionsPlaceholder:Search connections`;
  readonly searchConfigsPlaceholder = $localize`:@@featureAtlassianImportAdmin-searchConfigsPlaceholder:Search import configs`;

  /**
   * Full connection list (one bounded request, not the table): the config editors' connection select and the
   * config table's connection names. The tables below load only their shown page.
   */
  readonly connections = toSignal(this.facade.connections$, { initialValue: [] as AtlassianSiteConnectionDto[] });
  /** Connections table: server page (`limit: pageSize + 1`, `offset`, `search`). */
  readonly connectionsPage = agServerPage((query) => this.adminService.listConnections(query));
  /** Import configs table: server page (`limit: pageSize + 1`, `offset`, `search`). */
  readonly configsPage = agServerPage((query) => this.adminService.listConfigs(query));
  readonly clients = toSignal(this.clientsFacade.clients$, { initialValue: [] as ClientResponseDto[] });
  readonly tickets = toSignal(this.ticketsFacade.tickets$, { initialValue: [] as TicketResponseDto[] });
  readonly knowledgeTree = toSignal(this.knowledgeFacade.tree$, { initialValue: [] as KnowledgeNodeDto[] });
  readonly loading$ = this.facade.loading$;
  readonly error$ = this.facade.error$;
  readonly saving$ = this.facade.saving$;
  readonly deleting$ = this.facade.deleting$;
  readonly runningConfigId$ = this.facade.runningConfigId$;
  readonly testingConnectionId$ = this.facade.testingConnectionId$;
  readonly clearingMarkersId$ = this.facade.clearingMarkersId$;

  readonly adminLanes: AtlassianImportAdminLane[] = ['connections', 'configs'];

  // Tables (3.38: tabs instead of side-by-side lanes, ⋮ row actions, bulk actions on selection)
  readonly addConnectionLabel = $localize`:@@featureAtlassianImportAdmin-addConnection:Add connection`;
  readonly addConfigLabel = $localize`:@@featureAtlassianImportAdmin-addConfig:Add import config`;
  readonly testConnectionLabel = $localize`:@@featureAtlassianImportAdmin-testConnectionTitle:Test connection`;
  readonly runNowLabel = $localize`:@@featureAtlassianImportAdmin-runImportTitle:Run import now`;
  readonly enableLabel = $localize`:@@featureAtlassianImportAdmin-enable:Enable`;
  readonly disableLabel = $localize`:@@featureAtlassianImportAdmin-disable:Disable`;
  readonly deleteLabel = AG_DL_DELETE;
  private readonly connectionTestFailedLabel = $localize`:@@featureAtlassianImportAdmin-connectionTestFailed:Failed`;

  readonly selectedConnectionIds = signal<readonly string[]>([]);
  readonly selectedConfigIds = signal<readonly string[]>([]);
  readonly expandedConfigId = signal<string | null>(null);
  readonly bulkBusy = signal(false);
  /** Failure of a mutation started from a still open dialog (shown inline there; other failures are toasts). */
  readonly dialogError = signal<string | null>(null);
  readonly bulkDeleteConnectionsOpen = signal(false);
  readonly bulkDeleteConfigsOpen = signal(false);

  readonly selectedConnections = computed(() => {
    const ids = new Set(this.selectedConnectionIds());

    return this.connectionsPage.rows().filter((c) => ids.has(c.id));
  });
  readonly selectedConfigs = computed(() => {
    const ids = new Set(this.selectedConfigIds());

    return this.configsPage.rows().filter((c) => ids.has(c.id));
  });
  readonly selectedEnabledConfigs = computed(() => this.selectedConfigs().filter((c) => c.enabled));

  readonly authTypeOptions: readonly { value: AtlassianConnectionAuthType; label: string; hint: string }[] = [
    {
      value: 'app',
      label: $localize`:@@featureAtlassianImportAdmin-authTypeApp:OAuth (service account)`,
      hint: $localize`:@@featureAtlassianImportAdmin-authTypeAppHint:Recommended. OAuth 2.0 client credentials of an Atlassian service account (Atlassian Cloud).`,
    },
    {
      value: 'token',
      label: $localize`:@@featureAtlassianImportAdmin-authTypeToken:API token`,
      hint: $localize`:@@featureAtlassianImportAdmin-authTypeTokenHint:Account email and API token (HTTP Basic). Also works with Jira / Confluence Server and Data Center.`,
    },
  ];

  readonly connectionColumns: FpcTableColumn<AtlassianSiteConnectionDto>[] = [
    {
      id: 'status',
      label: $localize`:@@featureAtlassianImportAdmin-colStatus:Status`,
      type: 'state',
      state: (c) => this.connectionStatusState(c),
    },
    {
      id: 'name',
      label: $localize`:@@featureAtlassianImportAdmin-colConnection:Connection`,
      value: (c) => this.connectionLabel(c) || this.unnamedConnectionLabel(),
      required: true,
      priority: 1,
    },
    {
      id: 'site',
      label: $localize`:@@featureAtlassianImportAdmin-colSite:Site`,
      value: (c) => this.connectionHostname(c),
      priority: 1,
    },
    {
      id: 'auth',
      label: $localize`:@@featureAtlassianImportAdmin-colAuthentication:Authentication`,
      value: (c) => this.authTypeLabel(c.authType),
      priority: 2,
    },
    {
      id: 'account',
      label: $localize`:@@featureAtlassianImportAdmin-colAccount:Account`,
      value: (c) => (c.authType === 'app' ? c.oauthClientId : c.accountEmail),
      priority: 2,
    },
  ];

  readonly configColumns: FpcTableColumn<ExternalImportConfigDto>[] = [
    {
      id: 'state',
      label: $localize`:@@featureAtlassianImportAdmin-colState:State`,
      type: 'state',
      state: (cfg) =>
        cfg.lastError
          ? {
              label: $localize`:@@featureAtlassianImportAdmin-stateLastRunFailed:Last run failed`,
              tone: 'danger',
              icon: 'exclamation-octagon',
            }
          : cfg.enabled
            ? {
                label: $localize`:@@featureAtlassianImportAdmin-stateEnabled:Enabled`,
                tone: 'success',
                icon: 'check-circle',
              }
            : {
                label: $localize`:@@featureAtlassianImportAdmin-stateDisabled:Disabled`,
                tone: 'neutral',
                icon: 'pause-circle',
              },
    },
    {
      id: 'name',
      label: $localize`:@@featureAtlassianImportAdmin-colImport:Import`,
      value: (cfg) => this.configName(cfg),
      required: true,
      priority: 1,
    },
    {
      id: 'workspace',
      label: $localize`:@@featureAtlassianImportAdmin-colWorkspace:Workspace`,
      value: (cfg) => this.clientName(cfg.clientId),
      priority: 1,
    },
    {
      id: 'connection',
      label: $localize`:@@featureAtlassianImportAdmin-colConnection:Connection`,
      value: (cfg) => this.connectionNameForConfig(cfg),
      priority: 2,
    },
    {
      id: 'target',
      label: $localize`:@@featureAtlassianImportAdmin-colTarget:Ticket status`,
      value: (cfg) => (cfg.importKind === 'jira' ? this.jiraImportTargetLabel(cfg.importTargetTicketStatus) : ''),
      priority: 3,
      hidden: true,
    },
    {
      id: 'lastRun',
      label: $localize`:@@featureAtlassianImportAdmin-colLastRun:Last run`,
      value: (cfg) => cfg.lastRunAt ?? '',
      priority: 2,
    },
  ];

  readonly connectionRowMenu = (): FpcMenuItem[] => [
    { id: 'test', label: AG_DL_TEST, icon: 'lightning-charge' },
    { id: 'edit', label: AG_DL_EDIT, icon: 'pencil' },
    agCopyIdItem(),
    { id: 'delete', label: this.deleteLabel, icon: 'trash', danger: true, dividerBefore: true },
  ];

  readonly configRowMenu = (cfg: ExternalImportConfigDto): FpcMenuItem[] => [
    { id: 'run', label: AG_DL_RUN_NOW, icon: 'play-fill', disabled: !cfg.enabled },
    cfg.enabled
      ? { id: 'disable', label: this.disableLabel, icon: 'pause-circle' }
      : { id: 'enable', label: this.enableLabel, icon: 'play-circle' },
    { id: 'clear-markers', label: AG_DL_CLEAR_MARKERS, icon: 'arrow-counterclockwise' },
    { id: 'edit', label: AG_DL_EDIT, icon: 'pencil' },
    agCopyIdItem(),
    { id: 'delete', label: this.deleteLabel, icon: 'trash', danger: true, dividerBefore: true },
  ];
  readonly selectedLane = signal<AtlassianImportAdminLane>('connections');

  readonly jiraSwimlaneOptions: { value: TicketStatus; label: string }[] = [
    { value: 'draft', label: $localize`:@@featureAtlassianImportAdmin-swimlaneDraft:Draft` },
    { value: 'todo', label: $localize`:@@featureAtlassianImportAdmin-swimlaneTodo:To do` },
    { value: 'in_progress', label: $localize`:@@featureAtlassianImportAdmin-swimlaneInProgress:In progress` },
    { value: 'prototype', label: $localize`:@@featureAtlassianImportAdmin-swimlanePrototype:Prototype` },
    { value: 'done', label: $localize`:@@featureAtlassianImportAdmin-swimlaneDone:Done` },
    { value: 'closed', label: $localize`:@@featureAtlassianImportAdmin-swimlaneClosed:Closed` },
  ];

  newConnection: AtlassianConnectionFormModel = emptyAtlassianConnectionForm();
  /** Validation errors shown after a submit attempt of the create modal. */
  readonly newConnectionErrors = signal<AtlassianConnectionFormErrors>({});

  connectionToEdit: AtlassianSiteConnectionDto | null = null;
  editConnection: AtlassianConnectionFormModel = emptyAtlassianConnectionForm();
  readonly editConnectionErrors = signal<AtlassianConnectionFormErrors>({});

  newConfig: CreateExternalImportConfigDto = {
    provider: 'atlassian',
    importKind: 'jira',
    atlassianConnectionId: '',
    clientId: '',
    enabled: true,
    jiraBoardId: null,
    jql: DEFAULT_ATLASSIAN_JIRA_JQL,
    importTargetTicketStatus: 'draft',
    confluenceSpaceKey: null,
    confluenceRootPageId: null,
    cql: DEFAULT_ATLASSIAN_CONFLUENCE_CQL,
    agenstraParentTicketId: null,
    agenstraParentFolderId: null,
  };

  newConfigJiraBoardIdText = '';
  newParentTicketSearch = '';
  newParentFolderSearch = '';
  newParentTicketSuggestOpen = false;
  newParentFolderSuggestOpen = false;

  configToEdit: ExternalImportConfigDto | null = null;
  editConfig: UpdateExternalImportConfigDto = {};
  editConfigJiraBoardIdText = '';
  editParentTicketSearch = '';
  editParentFolderSearch = '';
  editParentTicketSuggestOpen = false;
  editParentFolderSuggestOpen = false;

  connectionPendingDelete: AtlassianSiteConnectionDto | null = null;
  configPendingDelete: ExternalImportConfigDto | null = null;
  configPendingClearMarkers: ExternalImportConfigDto | null = null;

  refresh(): void {
    this.facade.loadConnections();
    this.connectionsPage.reload();
    this.configsPage.reload();
  }

  connectionNameForConfig(cfg: ExternalImportConfigDto): string {
    const c = this.connections().find((x) => x.id === cfg.atlassianConnectionId);

    return c ? this.connectionLabel(c) : cfg.atlassianConnectionId;
  }

  jiraImportTargetLabel(status: TicketStatus | null | undefined): string {
    return this.jiraSwimlaneOptions.find((o) => o.value === status)?.label ?? status ?? '';
  }

  ngOnInit(): void {
    // The tables load their pages themselves (`connectionsPage` / `configsPage`); the full connection list feeds the
    // config editors' connection select and the config table's connection names.
    this.facade.loadConnections();
    this.clientsFacade.loadClients({ limit: 500, offset: 0 });

    this.actions$
      .pipe(
        ofType(
          createAtlassianConnectionSuccess,
          updateAtlassianConnectionSuccess,
          createExternalImportConfigSuccess,
          updateExternalImportConfigSuccess,
        ),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((action) => {
        if (
          action.type === createAtlassianConnectionSuccess.type ||
          action.type === updateAtlassianConnectionSuccess.type
        ) {
          this.connectionsPage.reload();
          this.notify.success($localize`:@@featureAtlassianImportAdmin-connectionSaved:Connection saved.`);
        } else {
          this.configsPage.reload();
          this.notify.success($localize`:@@featureAtlassianImportAdmin-configSaved:Import config saved.`);
        }

        this.createConnectionModalOpen.set(false);
        this.createConfigModalOpen.set(false);
        this.editConnectionModalOpen.set(false);
        this.editConfigModalOpen.set(false);
        this.resetNewConnection();
        this.resetNewConfig();
      });

    this.actions$
      .pipe(ofType(deleteAtlassianConnectionSuccess), takeUntilDestroyed(this.destroyRef))
      .subscribe(({ id }) => {
        this.connectionToEdit = null;
        this.notify.success($localize`:@@featureAtlassianImportAdmin-connectionDeleted:Connection deleted.`);
        // Deleting a connection also removes its import configs.
        this.connectionsPage.reload();
        this.configsPage.reload();

        if (this.connectionPendingDelete?.id === id) {
          this.deleteConnectionModalOpen.set(false);
          this.connectionPendingDelete = null;
        }
      });

    this.actions$
      .pipe(ofType(deleteExternalImportConfigSuccess), takeUntilDestroyed(this.destroyRef))
      .subscribe(({ id }) => {
        this.configToEdit = null;
        this.configsPage.reload();
        this.notify.success($localize`:@@featureAtlassianImportAdmin-configDeleted:Import config deleted.`);

        if (this.configPendingDelete?.id === id) {
          this.deleteConfigModalOpen.set(false);
          this.configPendingDelete = null;
        }
      });

    // The persisted test status / last run show up in the table rows.
    this.actions$
      .pipe(ofType(testAtlassianConnectionSuccess), takeUntilDestroyed(this.destroyRef))
      .subscribe(({ result }) => {
        this.connectionsPage.reload();
        this.notify.notify({
          severity: result.ok ? 'success' : 'warning',
          title: result.ok
            ? $localize`:@@featureAtlassianImportAdmin-connectionTestOkToast:Connection test succeeded.`
            : $localize`:@@featureAtlassianImportAdmin-connectionTestFailedToast:Connection test failed.`,
          message: result.message ?? '',
        });
        this.facade.clearTestResult();
      });

    this.actions$.pipe(ofType(runExternalImportConfigSuccess), takeUntilDestroyed(this.destroyRef)).subscribe(() => {
      this.configsPage.reload();
      this.notify.success($localize`:@@featureAtlassianImportAdmin-importStarted:Import started.`);
    });

    this.actions$
      .pipe(ofType(clearExternalImportMarkersSuccess), takeUntilDestroyed(this.destroyRef))
      .subscribe(({ id }) => {
        if (this.configPendingClearMarkers?.id === id) {
          this.clearMarkersModalOpen.set(false);
          this.configPendingClearMarkers = null;
        }

        this.notify.success($localize`:@@featureAtlassianImportAdmin-markersCleared:Sync markers cleared.`);
      });

    // Failures of a still open dialog stay inline there; row actions (test, run) and closed dialogs get a toast.
    this.actions$
      .pipe(
        ofType(
          createAtlassianConnectionFailure,
          updateAtlassianConnectionFailure,
          deleteAtlassianConnectionFailure,
          testAtlassianConnectionFailure,
          createExternalImportConfigFailure,
          updateExternalImportConfigFailure,
          deleteExternalImportConfigFailure,
          runExternalImportConfigFailure,
          clearExternalImportMarkersFailure,
        ),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe(({ error }) => {
        if (this.anyDialogOpen()) {
          this.dialogError.set(error);
        } else {
          this.notify.error(error);
        }
      });
  }

  /** A dialog that shows failures of its own mutation inline is open. */
  private anyDialogOpen(): boolean {
    return (
      this.createConnectionModalOpen() ||
      this.createConfigModalOpen() ||
      this.editConnectionModalOpen() ||
      this.editConfigModalOpen() ||
      this.deleteConnectionModalOpen() ||
      this.deleteConfigModalOpen() ||
      this.clearMarkersModalOpen()
    );
  }

  clientName(id: string): string {
    return resolveNamedDisplayLabel(this.clients().find((c) => c.id === id)?.name);
  }

  adminLaneLabel(lane: AtlassianImportAdminLane): string {
    switch (lane) {
      case 'connections':
        return $localize`:@@featureAtlassianImportAdmin-laneConnections:Connections`;
      case 'configs':
        return $localize`:@@featureAtlassianImportAdmin-laneConfigs:Import configs`;
    }
  }

  onSelectedLaneTabChange(lane: string | null): void {
    if (lane !== 'connections' && lane !== 'configs') {
      return;
    }

    this.selectedLane.set(lane);
  }

  unnamedConnectionLabel(): string {
    return $localize`:@@featureAtlassianImportAdmin-unnamedConnection:Unnamed connection`;
  }

  emptyFieldMarker(): string {
    return $localize`:@@featureAtlassianImportAdmin-emptyField:-`;
  }

  connectionLabel(c: AtlassianSiteConnectionDto): string {
    const label = c.label?.trim();

    if (label) {
      return label;
    }

    return this.hostnameFromBaseUrl(c.baseUrl);
  }

  connectionHostname(c: AtlassianSiteConnectionDto): string {
    return this.hostnameFromBaseUrl(c.baseUrl);
  }

  /** Effective CQL sent to Confluence (same composition as backend `buildConfluenceImportSearchCql`). */
  displayConfluenceSearchCql(cfg: ExternalImportConfigDto): string {
    if (cfg.importKind !== 'confluence') {
      return '';
    }

    const built = buildConfluenceImportSearchCql(cfg.cql ?? '', cfg.confluenceSpaceKey, cfg.confluenceRootPageId);

    return built.trim() ? built : this.emptyFieldMarker();
  }

  onClearError(): void {
    this.facade.clearError();
  }

  resetNewConnection(): void {
    this.newConnection = emptyAtlassianConnectionForm();
    this.newConnectionErrors.set({});
  }

  authTypeLabel(authType: AtlassianConnectionAuthType): string {
    return this.authTypeOptions.find((o) => o.value === authType)?.label ?? authType;
  }

  onNewConnectionAuthTypeSelect(value: string): void {
    if (value === 'app' || value === 'token') {
      this.newConnection.authType = value;
      this.newConnectionErrors.set({});
    }
  }

  onEditConnectionAuthTypeSelect(value: string): void {
    if (value === 'app' || value === 'token') {
      this.editConnection.authType = value;
      this.editConnectionErrors.set({});
    }
  }

  /** Whether the edit modal switches the auth type (then the new credentials are required). */
  editConnectionSwitchesAuthType(): boolean {
    return !!this.connectionToEdit && this.connectionToEdit.authType !== this.editConnection.authType;
  }

  connectionFieldError(errors: AtlassianConnectionFormErrors, field: AtlassianConnectionFormField): string | null {
    switch (errors[field]) {
      case 'required':
        return $localize`:@@featureAtlassianImportAdmin-fieldRequired:Required`;
      case 'url':
        return $localize`:@@featureAtlassianImportAdmin-fieldInvalidUrl:Enter an absolute http(s) URL`;
      case 'email':
        return $localize`:@@featureAtlassianImportAdmin-fieldInvalidEmail:Enter a valid email address`;
      default:
        return null;
    }
  }

  /** State column: last persisted connection test (label doubles as tooltip with time and message). */
  connectionStatusState(c: AtlassianSiteConnectionDto): FpcTableState {
    const details: string[] = [];

    if (c.lastTestedAt) {
      const when = fpcFormatDateTime(c.lastTestedAt, this.locale);

      details.push($localize`:@@featureAtlassianImportAdmin-connectionStatusTestedAt:Last tested ${when}:when:`);
    }

    if (c.lastTestMessage) {
      details.push(c.lastTestMessage);
    }

    const suffix = details.length ? ` · ${details.join(' · ')}` : '';

    switch (c.lastTestStatus) {
      case 'ok':
        return {
          label: $localize`:@@featureAtlassianImportAdmin-connectionStatusOk:Connection OK` + suffix,
          tone: 'success',
          icon: 'check-circle-fill',
        };
      case 'failed':
        return {
          label: $localize`:@@featureAtlassianImportAdmin-connectionStatusFailed:Connection test failed` + suffix,
          tone: 'danger',
          icon: 'x-circle-fill',
        };
      default:
        return {
          label: $localize`:@@featureAtlassianImportAdmin-connectionStatusUntested:Not tested yet` + suffix,
          tone: 'neutral',
          icon: 'dash-circle',
        };
    }
  }

  openCreateConnectionModal(): void {
    this.resetNewConnection();
    this.dialogError.set(null);
    this.createConnectionModalOpen.set(true);
  }

  onCreateConnectionModalHidden(): void {
    this.resetNewConnection();
  }

  openCreateConfigModal(): void {
    this.resetNewConfig();
    this.dialogError.set(null);
    this.createConfigModalOpen.set(true);
  }

  onCreateConfigModalHidden(): void {
    this.resetNewConfig();
  }

  submitNewConnection(): void {
    const errors = validateAtlassianConnectionForm(this.newConnection, null);

    this.newConnectionErrors.set(errors);

    if (hasAtlassianConnectionFormErrors(errors)) {
      return;
    }

    this.facade.createConnection(toCreateAtlassianConnectionDto(this.newConnection));
  }

  openEditConnection(c: AtlassianSiteConnectionDto): void {
    this.connectionToEdit = c;
    this.editConnection = {
      ...emptyAtlassianConnectionForm(c.authType),
      label: c.label ?? '',
      baseUrl: c.baseUrl,
      accountEmail: c.accountEmail ?? '',
      oauthClientId: c.oauthClientId ?? '',
    };
    this.editConnectionErrors.set({});
    this.dialogError.set(null);
    this.editConnectionModalOpen.set(true);
  }

  onEditConnectionModalHidden(): void {
    this.connectionToEdit = null;
    this.editConnection = emptyAtlassianConnectionForm();
    this.editConnectionErrors.set({});
  }

  submitEditConnection(): void {
    if (!this.connectionToEdit) return;

    const errors = validateAtlassianConnectionForm(this.editConnection, this.connectionToEdit.authType);

    this.editConnectionErrors.set(errors);

    if (hasAtlassianConnectionFormErrors(errors)) {
      return;
    }

    this.facade.updateConnection(this.connectionToEdit.id, toUpdateAtlassianConnectionDto(this.editConnection));
  }

  openDeleteConnectionConfirm(c: AtlassianSiteConnectionDto): void {
    this.connectionPendingDelete = c;
    this.dialogError.set(null);
    this.deleteConnectionModalOpen.set(true);
  }

  onDeleteConnectionModalHidden(): void {
    this.connectionPendingDelete = null;
  }

  executeDeleteConnection(): void {
    const c = this.connectionPendingDelete;

    if (!c) {
      return;
    }

    this.facade.deleteConnection(c.id);
  }

  openDeleteConfigConfirm(c: ExternalImportConfigDto): void {
    this.configPendingDelete = c;
    this.dialogError.set(null);
    this.deleteConfigModalOpen.set(true);
  }

  onDeleteConfigModalHidden(): void {
    this.configPendingDelete = null;
  }

  executeDeleteConfig(): void {
    const c = this.configPendingDelete;

    if (!c) {
      return;
    }

    this.facade.deleteConfig(c.id);
  }

  openClearMarkersConfirm(c: ExternalImportConfigDto): void {
    this.configPendingClearMarkers = c;
    this.dialogError.set(null);
    this.clearMarkersModalOpen.set(true);
  }

  onClearMarkersModalHidden(): void {
    this.configPendingClearMarkers = null;
  }

  executeClearMarkers(): void {
    const c = this.configPendingClearMarkers;

    if (!c) {
      return;
    }

    this.facade.clearMarkers(c.id);
  }

  testConnection(id: string): void {
    this.facade.clearTestResult();
    this.facade.testConnection(id);
  }

  onWorkspaceDataLoad(clientId: string): void {
    const id = clientId?.trim();

    if (!id) {
      return;
    }

    this.ticketsFacade.loadTickets({ clientId: id });
    this.knowledgeFacade.loadTree(id);
  }

  resetNewConfig(): void {
    this.newConfigJiraBoardIdText = '';
    this.newParentTicketSearch = '';
    this.newParentFolderSearch = '';
    this.newParentTicketSuggestOpen = false;
    this.newParentFolderSuggestOpen = false;
    this.newConfig = {
      provider: 'atlassian',
      importKind: 'jira',
      atlassianConnectionId: '',
      clientId: '',
      enabled: true,
      jiraBoardId: null,
      jql: DEFAULT_ATLASSIAN_JIRA_JQL,
      importTargetTicketStatus: 'draft',
      confluenceSpaceKey: null,
      confluenceRootPageId: null,
      cql: DEFAULT_ATLASSIAN_CONFLUENCE_CQL,
      agenstraParentTicketId: null,
      agenstraParentFolderId: null,
    };
  }

  onNewConfigKindChange(kind: ExternalImportKind): void {
    this.newConfig.importKind = kind;
    this.newConfig.jiraBoardId = null;
    this.newConfig.jql = kind === 'jira' ? DEFAULT_ATLASSIAN_JIRA_JQL : null;
    this.newConfig.importTargetTicketStatus = kind === 'jira' ? 'draft' : undefined;
    this.newConfig.confluenceSpaceKey = null;
    this.newConfig.confluenceRootPageId = null;
    this.newConfig.cql = kind === 'confluence' ? DEFAULT_ATLASSIAN_CONFLUENCE_CQL : null;
    this.newConfig.agenstraParentTicketId = null;
    this.newConfig.agenstraParentFolderId = null;
    this.newConfigJiraBoardIdText = '';
    this.newParentTicketSearch = '';
    this.newParentFolderSearch = '';
  }

  newKnowledgeFoldersFlat(): KnowledgeNodeDto[] {
    return flattenKnowledgeFolders(this.knowledgeTree());
  }

  editKnowledgeFoldersFlat(): KnowledgeNodeDto[] {
    return flattenKnowledgeFolders(this.knowledgeTree());
  }

  newParentTicketSuggestions(): TicketResponseDto[] {
    return filterTicketsForImportParentSuggest(this.tickets(), this.newConfig.clientId, this.newParentTicketSearch);
  }

  editParentTicketSuggestions(): TicketResponseDto[] {
    const clientId = this.editConfig.clientId ?? '';

    return filterTicketsForImportParentSuggest(this.tickets(), clientId, this.editParentTicketSearch);
  }

  newParentFolderSuggestions(): KnowledgeNodeDto[] {
    return filterKnowledgeFoldersForImportSuggest(this.newKnowledgeFoldersFlat(), this.newParentFolderSearch);
  }

  editParentFolderSuggestions(): KnowledgeNodeDto[] {
    return filterKnowledgeFoldersForImportSuggest(this.editKnowledgeFoldersFlat(), this.editParentFolderSearch);
  }

  formatTicketPick(t: TicketResponseDto): string {
    const short = t.shas?.short ?? t.id.slice(0, 8);

    return $localize`:@@featureAtlassianImportAdmin-ticketPick:${t.title}:title: (${short}:sha:)`;
  }

  formatFolderPick(n: KnowledgeNodeDto): string {
    return $localize`:@@featureAtlassianImportAdmin-folderPick:${n.title}:title: (${n.shas.short}:sha:)`;
  }

  onPickNewParentTicket(t: TicketResponseDto, event: Event): void {
    event.preventDefault();
    this.newConfig.agenstraParentTicketId = t.id;
    this.newParentTicketSearch = this.formatTicketPick(t);
    this.newParentTicketSuggestOpen = false;
  }

  onPickEditParentTicket(t: TicketResponseDto, event: Event): void {
    event.preventDefault();
    this.editConfig.agenstraParentTicketId = t.id;
    this.editParentTicketSearch = this.formatTicketPick(t);
    this.editParentTicketSuggestOpen = false;
  }

  onPickNewParentFolder(n: KnowledgeNodeDto, event: Event): void {
    event.preventDefault();
    this.newConfig.agenstraParentFolderId = n.id;
    this.newParentFolderSearch = this.formatFolderPick(n);
    this.newParentFolderSuggestOpen = false;
  }

  onPickEditParentFolder(n: KnowledgeNodeDto, event: Event): void {
    event.preventDefault();
    this.editConfig.agenstraParentFolderId = n.id;
    this.editParentFolderSearch = this.formatFolderPick(n);
    this.editParentFolderSuggestOpen = false;
  }

  clearNewParentTicket(): void {
    this.newConfig.agenstraParentTicketId = null;
    this.newParentTicketSearch = '';
  }

  clearEditParentTicket(): void {
    this.editConfig.agenstraParentTicketId = null;
    this.editParentTicketSearch = '';
  }

  clearNewParentFolder(): void {
    this.newConfig.agenstraParentFolderId = null;
    this.newParentFolderSearch = '';
  }

  clearEditParentFolder(): void {
    this.editConfig.agenstraParentFolderId = null;
    this.editParentFolderSearch = '';
  }

  onNewParentTicketInput(value: string): void {
    this.newParentTicketSearch = value;
    this.newParentTicketSuggestOpen = this.newParentTicketSuggestions().length > 0;
  }

  onEditParentTicketInput(value: string): void {
    this.editParentTicketSearch = value;
    this.editParentTicketSuggestOpen = this.editParentTicketSuggestions().length > 0;
  }

  onNewParentFolderInput(value: string): void {
    this.newParentFolderSearch = value;
    this.newParentFolderSuggestOpen = this.newParentFolderSuggestions().length > 0;
  }

  onEditParentFolderInput(value: string): void {
    this.editParentFolderSearch = value;
    this.editParentFolderSuggestOpen = this.editParentFolderSuggestions().length > 0;
  }

  onNewParentTicketSuggestOpenChange(open: boolean): void {
    this.newParentTicketSuggestOpen = open && this.newParentTicketSuggestions().length > 0;
  }

  onEditParentTicketSuggestOpenChange(open: boolean): void {
    this.editParentTicketSuggestOpen = open && this.editParentTicketSuggestions().length > 0;
  }

  onNewParentFolderSuggestOpenChange(open: boolean): void {
    this.newParentFolderSuggestOpen =
      open && (this.newParentFolderSearch.trim().length > 0 || this.newParentFolderSuggestions().length > 0);
  }

  onEditParentFolderSuggestOpenChange(open: boolean): void {
    this.editParentFolderSuggestOpen =
      open && (this.editParentFolderSearch.trim().length > 0 || this.editParentFolderSuggestions().length > 0);
  }

  private parseBoardId(text: string): number | null {
    const t = text.trim();

    if (!t) return null;

    const n = Number.parseInt(t, 10);

    return Number.isFinite(n) && n > 0 ? n : null;
  }

  submitNewConfig(): void {
    if (!this.newConfig.atlassianConnectionId || !this.newConfig.clientId) {
      return;
    }

    if (this.newConfig.importKind === 'jira' && !this.newConfig.jql?.trim()) {
      return;
    }

    if (this.newConfig.importKind === 'confluence' && !this.newConfig.cql?.trim()) {
      return;
    }

    const dto: CreateExternalImportConfigDto = {
      provider: 'atlassian',
      importKind: this.newConfig.importKind,
      atlassianConnectionId: this.newConfig.atlassianConnectionId,
      clientId: this.newConfig.clientId,
      enabled: this.newConfig.enabled !== false,
    };

    if (this.newConfig.importKind === 'jira') {
      dto.jiraBoardId = this.parseBoardId(this.newConfigJiraBoardIdText);
      dto.jql = this.newConfig.jql?.trim() || null;
      dto.importTargetTicketStatus = this.newConfig.importTargetTicketStatus ?? 'draft';
      dto.agenstraParentTicketId = this.newConfig.agenstraParentTicketId?.trim() || null;
    } else {
      dto.confluenceSpaceKey = this.newConfig.confluenceSpaceKey?.trim() || null;
      dto.confluenceRootPageId = this.newConfig.confluenceRootPageId?.trim() || null;
      dto.cql = this.newConfig.cql?.trim() || null;
      dto.agenstraParentFolderId = this.newConfig.agenstraParentFolderId?.trim() || null;
    }

    this.facade.createConfig(dto);
  }

  openEditConfig(c: ExternalImportConfigDto): void {
    this.configToEdit = c;
    this.editConfig = {
      atlassianConnectionId: c.atlassianConnectionId,
      clientId: c.clientId,
      enabled: c.enabled,
      jiraBoardId: c.jiraBoardId ?? null,
      jql: c.jql ?? null,
      importTargetTicketStatus: c.importTargetTicketStatus ?? 'draft',
      confluenceSpaceKey: c.confluenceSpaceKey ?? null,
      confluenceRootPageId: c.confluenceRootPageId ?? null,
      cql: c.cql ?? null,
      agenstraParentTicketId: c.agenstraParentTicketId ?? null,
      agenstraParentFolderId: c.agenstraParentFolderId ?? null,
    };
    this.editConfigJiraBoardIdText = c.jiraBoardId != null ? String(c.jiraBoardId) : '';
    this.editParentTicketSearch = this.describeTicketPick(c.clientId, c.agenstraParentTicketId);
    this.editParentFolderSearch = this.describeFolderPick(c.agenstraParentFolderId);
    this.onWorkspaceDataLoad(c.clientId);
    this.dialogError.set(null);
    this.editConfigModalOpen.set(true);
  }

  onEditConfigModalHidden(): void {
    this.configToEdit = null;
  }

  private describeTicketPick(clientId: string, ticketId: string | null | undefined): string {
    if (!ticketId) {
      return '';
    }

    const t = this.tickets().find((x) => x.id === ticketId && x.clientId === clientId);

    return t ? this.formatTicketPick(t) : ticketId;
  }

  private describeFolderPick(folderId: string | null | undefined): string {
    if (!folderId) {
      return '';
    }

    const hit = this.editKnowledgeFoldersFlat().find((f) => f.id === folderId);

    return hit ? this.formatFolderPick(hit) : folderId;
  }

  submitEditConfig(): void {
    if (!this.configToEdit) return;

    if (this.configToEdit.importKind === 'jira' && !this.editConfig.jql?.trim()) {
      return;
    }

    if (this.configToEdit.importKind === 'confluence' && !this.editConfig.cql?.trim()) {
      return;
    }

    const dto: UpdateExternalImportConfigDto = { ...this.editConfig };

    if (this.configToEdit.importKind === 'jira') {
      dto.jiraBoardId = this.parseBoardId(this.editConfigJiraBoardIdText);
      dto.jql = this.editConfig.jql?.trim() || null;
      dto.importTargetTicketStatus = this.editConfig.importTargetTicketStatus ?? 'draft';
      dto.agenstraParentTicketId = this.editConfig.agenstraParentTicketId?.trim() || null;
      dto.confluenceSpaceKey = undefined;
      dto.confluenceRootPageId = undefined;
      dto.cql = undefined;
      dto.agenstraParentFolderId = undefined;
    } else {
      dto.confluenceSpaceKey = this.editConfig.confluenceSpaceKey?.trim() || null;
      dto.confluenceRootPageId = this.editConfig.confluenceRootPageId?.trim() || null;
      dto.cql = this.editConfig.cql?.trim() || null;
      dto.agenstraParentFolderId = this.editConfig.agenstraParentFolderId?.trim() || null;
      dto.jiraBoardId = undefined;
      dto.jql = undefined;
      dto.importTargetTicketStatus = undefined;
      dto.agenstraParentTicketId = undefined;
    }

    this.facade.updateConfig(this.configToEdit.id, dto);
  }

  runConfig(id: string): void {
    this.facade.runConfig(id);
  }

  /** Readable name of an import config: product plus board / space (no internal ids). */
  configName(cfg: ExternalImportConfigDto): string {
    if (cfg.importKind === 'jira') {
      return cfg.jiraBoardId != null
        ? $localize`:@@featureAtlassianImportAdmin-jiraBoardName:Jira board ${cfg.jiraBoardId}:board:`
        : $localize`:@@featureAtlassianImportAdmin-kindJira:Jira`;
    }

    return cfg.confluenceSpaceKey?.trim()
      ? $localize`:@@featureAtlassianImportAdmin-confluenceSpaceName:Confluence space ${cfg.confluenceSpaceKey}:space:`
      : $localize`:@@featureAtlassianImportAdmin-kindConfluence:Confluence`;
  }

  configQueryLabel(cfg: ExternalImportConfigDto): string {
    return cfg.importKind === 'jira'
      ? $localize`:@@featureAtlassianImportAdmin-queryJql:JQL`
      : $localize`:@@featureAtlassianImportAdmin-queryCql:CQL`;
  }

  configQuery(cfg: ExternalImportConfigDto): string {
    if (cfg.importKind === 'jira') {
      return (cfg.jql ?? '').trim() ? (cfg.jql as string) : this.emptyFieldMarker();
    }

    return this.displayConfluenceSearchCql(cfg);
  }

  toggleConfigDetail(id: string): void {
    this.expandedConfigId.update((current) => (current === id ? null : id));
  }

  onConnectionAction(c: AtlassianSiteConnectionDto, action: string): void {
    switch (action) {
      case 'test':
        this.testConnection(c.id);
        break;
      case 'edit':
        this.openEditConnection(c);
        break;
      case 'copy-id':
        fpcCopyText(c.id);
        break;
      case 'delete':
        this.openDeleteConnectionConfirm(c);
        break;
    }
  }

  onConfigAction(cfg: ExternalImportConfigDto, action: string): void {
    switch (action) {
      case 'run':
        this.runConfig(cfg.id);
        break;
      case 'enable':
      case 'disable':
        this.facade.updateConfig(cfg.id, { enabled: action === 'enable' });
        break;
      case 'clear-markers':
        this.openClearMarkersConfirm(cfg);
        break;
      case 'edit':
        this.openEditConfig(cfg);
        break;
      case 'copy-id':
        fpcCopyText(cfg.id);
        break;
      case 'delete':
        this.openDeleteConfigConfirm(cfg);
        break;
    }
  }

  /**
   * Bulk Test: one test call per connection; a failed test counts as failed (with the provider message). The lists
   * reload afterwards so the persisted connection status shows up.
   */
  onBulkTestConnections(): void {
    void this.runBulk(
      this.selectedConnections(),
      async (c) => {
        const result = await firstValueFrom(this.adminService.testConnection(c.id));

        if (!result.ok) {
          throw new Error(result.message || this.connectionTestFailedLabel);
        }
      },
      (c) => this.connectionLabel(c),
      this.selectedConnectionIds,
    );
  }

  onConfirmBulkDeleteConnections(): void {
    this.bulkDeleteConnectionsOpen.set(false);
    void this.runBulk(
      this.selectedConnections(),
      (c) => firstValueFrom(this.adminService.deleteConnection(c.id)),
      (c) => this.connectionLabel(c),
      this.selectedConnectionIds,
    );
  }

  onBulkRunConfigs(): void {
    void this.runBulk(
      this.selectedEnabledConfigs(),
      (cfg) => firstValueFrom(this.adminService.runConfig(cfg.id)),
      (cfg) => this.configName(cfg),
      this.selectedConfigIds,
    );
  }

  onBulkSetConfigsEnabled(enabled: boolean): void {
    void this.runBulk(
      this.selectedConfigs().filter((cfg) => cfg.enabled !== enabled),
      (cfg) => firstValueFrom(this.adminService.updateConfig(cfg.id, { enabled })),
      (cfg) => this.configName(cfg),
      this.selectedConfigIds,
    );
  }

  onConfirmBulkDeleteConfigs(): void {
    this.bulkDeleteConfigsOpen.set(false);
    void this.runBulk(
      this.selectedConfigs(),
      (cfg) => firstValueFrom(this.adminService.deleteConfig(cfg.id)),
      (cfg) => this.configName(cfg),
      this.selectedConfigIds,
    );
  }

  /**
   * Bulk action as a client fan-out over the single-item endpoints (3.38 D8: the server checks every item); the
   * current table pages and the full connection list reload afterwards (unless `reload` is false), failed / denied
   * items stay selected.
   */
  private async runBulk<T extends { id: string }>(
    items: readonly T[],
    run: (item: T) => Promise<unknown>,
    name: (item: T) => string,
    selection: { set(ids: readonly string[]): void },
    reload = true,
  ): Promise<void> {
    if (items.length === 0) {
      return;
    }

    this.bulkBusy.set(true);

    try {
      const result = await fpcRunBulk(items, run);

      this.notify.result(agBulkSummary(result, name));
      selection.set(result.failed.concat(result.denied).map((item) => item.id));

      if (reload) {
        this.refresh();
      }
    } finally {
      this.bulkBusy.set(false);
    }
  }

  private hostnameFromBaseUrl(baseUrl: string): string {
    const trimmed = baseUrl.trim();

    if (!trimmed) {
      return '';
    }

    try {
      const withScheme = trimmed.includes('://') ? trimmed : `https://${trimmed}`;

      return new URL(withScheme).hostname;
    } catch {
      return trimmed;
    }
  }
}
