import { CommonModule } from '@angular/common';
import {
  Component,
  computed,
  DestroyRef,
  effect,
  inject,
  OnInit,
  signal,
  untracked,
  viewChild,
  ChangeDetectionStrategy,
} from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import {
  BackordersFacade,
  BillingDashboardSocketFacade,
  CustomerProfileFacade,
  getBillingServerLocationLabel,
  InvoicesFacade,
  isBillingServerOff,
  isBillingServerOnline,
  isBillingServerStartable,
  isBillingServerStatusTransitional,
  ProjectsFacade,
  resolveServiceDisplayLabel,
  SubscriptionItemsService,
  SubscriptionServerInfoFacade,
  SubscriptionsFacade,
  ShipmentsFacade,
  ShopFacade,
  type BackorderResponse,
  type InvoicesSummaryResponse,
  type ProjectListItem,
  type ServerInfoResponse,
  type SubscriptionResponse,
  type SubscriptionWithServerInfo,
  ContributorNavigationFacade,
} from '@forepath/decabill/frontend/data-access-billing-console';
import type { Environment } from '@forepath/decabill/frontend/util-configuration';
import { ENVIRONMENT, resolveApiWebsocketUrl } from '@forepath/decabill/frontend/util-configuration';
import { NotifyService } from '@forepath/shared/frontend/data-access-notification-center';
import {
  FpcTabGroupComponent,
  FpcTabComponent,
  FpcAlertComponent,
  FpcBadgeComponent,
  FpcButtonComponent,
  FpcConfirmDialogComponent,
  fpcCopyText,
  FpcDataTableComponent,
  FpcEmptyStateComponent,
  FpcFormControlComponent,
  FpcPageHeaderComponent,
  fpcRunBulk,
  FpcTableCellDirective,
  type FpcMenuItem,
  type FpcTableColumn,
  type FpcTableState,
  FpcSpinnerComponent,
  FpcSummaryBarComponent,
  FpcSummaryCardComponent,
  FpcSummaryCardValueDirective,
  FpcModalComponent,
  FpcModalFooterDirective,
  type FpcBadgeTone,
  FpcFormTextDirective,
} from '@forepath/shared/frontend/ui-components';
import { combineLatest, distinctUntilChanged, filter, finalize, firstValueFrom, map, pairwise, take } from 'rxjs';

import { hideBillingModal, showBillingModal } from '../billing-modal';
import { getProvisioningStatusBadgeTone, getProvisioningStatusLabel } from '../billing-status-labels';
import {
  collectContributorPages,
  contributorAreaRows,
  type ContributorAreaRow,
} from '../contributors/contributor-ui.registry';
import { FIRST_PARTY_CONTRIBUTOR_UI_MODULES } from '../contributors/first-party-contributor-ui.modules';
import {
  dbBulkSummary,
  dbCopyIdItem,
  dbOpenItem,
  DB_DL_START,
  DB_DL_STOP,
  DB_DL_RESTART,
  DB_DL_SSH_KEY,
  DB_DL_CONSOLE,
} from '../shared/data-list';
import { dbServerPaging } from '../shared/server-paging';
import { ServiceNameComponent } from '../shared/service-name/service-name.component';
import {
  canRenameService,
  renameServiceMenuItem,
  ServiceRenameComponent,
} from '../shared/service-rename/service-rename.component';
import { suspendedServiceMessage } from '../shared/service-suspension';
import { provisioningState, serverRunState, suspendedState } from '../shared/table-states';

import { DashboardHomeComponent } from './dashboard-home/dashboard-home.component';
import { ModuleGridComponent } from './module-grid/module-grid.component';

@Component({
  selector: 'framework-billing-overview',
  standalone: true,
  imports: [
    FpcFormTextDirective,
    CommonModule,
    DashboardHomeComponent,
    FormsModule,
    RouterLink,
    FpcAlertComponent,
    FpcBadgeComponent,
    FpcButtonComponent,
    FpcConfirmDialogComponent,
    FpcDataTableComponent,
    FpcEmptyStateComponent,
    FpcFormControlComponent,
    FpcPageHeaderComponent,
    FpcTableCellDirective,
    FpcSpinnerComponent,
    FpcSummaryBarComponent,
    FpcSummaryCardComponent,
    FpcSummaryCardValueDirective,
    FpcTabComponent,
    FpcTabGroupComponent,
    FpcModalComponent,
    FpcModalFooterDirective,
    ModuleGridComponent,
    ServiceNameComponent,
    ServiceRenameComponent,
  ],
  templateUrl: './overview.component.html',
  changeDetection: ChangeDetectionStrategy.Eager,
  styleUrl: './overview.component.scss',
})
export class OverviewComponent implements OnInit {
  private readonly subscriptionsFacade = inject(SubscriptionsFacade);
  readonly serverInfoFacade = inject(SubscriptionServerInfoFacade);
  private readonly subscriptionItemsService = inject(SubscriptionItemsService);
  private readonly router = inject(Router);
  private readonly billingDashboardSocketFacade = inject(BillingDashboardSocketFacade);
  private readonly environment = inject<Environment>(ENVIRONMENT);
  private readonly destroyRef = inject(DestroyRef);
  private readonly notify = inject(NotifyService);
  private readonly backordersFacade = inject(BackordersFacade);
  private readonly projectsFacade = inject(ProjectsFacade);
  private readonly customerProfileFacade = inject(CustomerProfileFacade);
  private readonly invoicesFacade = inject(InvoicesFacade);

  readonly sshAccessConfirmModalOpen = signal(false);
  readonly sshAccessDisplayModalOpen = signal(false);

  sshRevealTarget: SubscriptionWithServerInfo | null = null;
  revealedSshPrivateKey: string | null = null;
  sshRevealLoading = false;
  sshRevealError: string | null = null;
  sshAccessKeyCopied = false;

  readonly subscriptions$ = this.subscriptionsFacade.getSubscriptions$();
  readonly subscriptionsSummary = toSignal(this.subscriptionsFacade.getSubscriptionsSummary$(), {
    initialValue: null,
  });
  readonly subscriptionsSummaryLoading$ = this.subscriptionsFacade.getSubscriptionsSummaryLoading$();
  readonly invoicesSummary$ = this.invoicesFacade.getInvoicesSummary$();
  readonly invoicesSummary = toSignal(this.invoicesFacade.getInvoicesSummary$(), {
    initialValue: null as InvoicesSummaryResponse | null,
  });
  readonly invoicesSummaryLoading$ = this.invoicesFacade.getInvoicesSummaryLoading$();
  readonly subscriptionsLoading$ = this.subscriptionsFacade.getSubscriptionsLoading$();
  readonly subscriptionsError$ = this.subscriptionsFacade.getSubscriptionsError$();
  readonly activeSubscriptions$ = this.subscriptionsFacade.getActiveSubscriptions$();
  readonly activeSubscriptions = toSignal(this.subscriptionsFacade.getActiveSubscriptions$(), {
    initialValue: [] as SubscriptionResponse[],
  });

  readonly subscriptionsWithServerInfo$ = this.serverInfoFacade.getSubscriptionsWithServerInfo$();
  readonly subscriptionsWithServerInfo = toSignal(this.serverInfoFacade.getSubscriptionsWithServerInfo$(), {
    initialValue: [] as SubscriptionWithServerInfo[],
  });
  readonly subscriptionsHasMore = toSignal(this.subscriptionsFacade.getHasMore$(), { initialValue: false });
  /**
   * X-12: the instances table pages over subscriptions (the rows are the page's live instances). A first page without
   * any instance shows the empty state only, no pager / size select; once instances show, more pages page as before.
   */
  readonly instancesHasNext = computed(
    () => this.subscriptionsHasMore() && (this.paging.page() > 1 || this.subscriptionsWithServerInfo().length > 0),
  );
  /** Search + page + page size → `GET /subscriptions?limit&offset&search` (replace-page; the API has no total). */
  readonly paging = dbServerPaging((query) => {
    // The list and the live states behind it are only asked for once the Services tab was opened.
    if (!this.servicesOpened) return;

    this.subscriptionsFacade.loadSubscriptions({
      search: query.search,
      limit: query.pageSize,
      offset: (query.page - 1) * query.pageSize,
    });
  });
  private servicesOpened = false;

  readonly cloudInstancesLabel = $localize`:@@featureOverview-cloudInstances:Services`;
  readonly sshGrantedLabel = $localize`:@@featureOverview-sshAccessGrantedBadge:SSH access granted`;
  readonly startLabel = $localize`:@@featureOverview-serverStartButtonTitle:Start server`;
  readonly stopLabel = $localize`:@@featureOverview-serverStopButtonTitle:Stop server`;
  readonly stopConfirmLabel = DB_DL_STOP;
  readonly restartLabel = $localize`:@@featureOverview-serverRestartButtonTitle:Restart server`;
  readonly bulkStopTitle = $localize`:@@featureOverview-bulkStopTitle:Stop servers?`;

  readonly instanceRowId = (item: SubscriptionWithServerInfo): string => `${item.subscription.id}:${item.itemId}`;
  readonly instanceLink = (item: SubscriptionWithServerInfo): string | null =>
    item.itemId && (this.isInstanceReady(item) || (item.service === 'domain' && item.provisioningStatus === 'active'))
      ? `/subscriptions/${encodeURIComponent(item.subscription.id)}/services/${encodeURIComponent(item.itemId)}?from=dashboard`
      : null;

  /** Services: state, service, plan service, server type / location, hostname, IPs. */
  readonly instanceColumns: FpcTableColumn<SubscriptionWithServerInfo>[] = [
    {
      id: 'state',
      label: $localize`:@@featureOverview-colState:State`,
      type: 'state',
      state: (item) => this.instanceState(item),
    },
    {
      id: 'name',
      label: $localize`:@@featureOverview-colInstance:Service`,
      value: (item) => this.instanceDisplayTitle(item),
      required: true,
      priority: 1,
    },
    {
      id: 'service',
      label: $localize`:@@featureOverview-colService:Service`,
      value: (item) => this.serviceTypeLabel(item),
      priority: 1,
    },
    {
      id: 'server',
      label: $localize`:@@featureOverview-colServer:Server`,
      value: (item) =>
        item.service === 'domain'
          ? ''
          : [item.serviceTypeName, item.serverInfo ? this.serverLocationLabel(item.serverInfo.metadata) : null]
              .filter((part): part is string => !!part)
              .join(', '),
      priority: 2,
    },
    {
      id: 'hostname',
      label: $localize`:@@featureOverview-colHostname:Hostname`,
      value: (item) => item.serverInfo?.hostnameFqdn ?? '',
      priority: 2,
    },
    {
      id: 'publicIp',
      label: $localize`:@@featureOverview-colPublicIp:Public IP`,
      value: (item) => item.serverInfo?.publicIp ?? '',
      mono: true,
      priority: 3,
    },
    {
      id: 'privateIp',
      label: $localize`:@@featureOverview-colPrivateIp:Private IP`,
      value: (item) => item.serverInfo?.privateIp ?? '',
      mono: true,
      priority: 3,
      hidden: true,
    },
  ];

  private readonly serviceRename = viewChild(ServiceRenameComponent);
  readonly selected = signal<readonly string[]>([]);
  readonly confirmBulkStop = signal(false);
  private readonly selectedInstances = computed(() => {
    const ids = new Set(this.selected());

    return this.subscriptionsWithServerInfo().filter((item) => ids.has(this.instanceRowId(item)));
  });
  readonly bulkStopMessage = computed(
    () =>
      $localize`:@@featureOverview-bulkStopMessage:${this.bulkTargets('stop').length}:count: selected servers will be stopped. Servers you may not stop are reported and left as they are.`,
  );

  readonly instanceMenu = (item: SubscriptionWithServerInfo): FpcMenuItem[] => {
    const menu: FpcMenuItem[] = [];

    if (this.instanceLink(item)) menu.push(dbOpenItem());

    if (canRenameService({ ...item, hasProviderReference: true }, item.subscription.status)) {
      menu.push(renameServiceMenuItem(item.suspended ? suspendedServiceMessage(item.suspensionCause) : null));
    }

    if (this.canRunServerAction(item, 'start')) menu.push({ id: 'start', label: DB_DL_START, icon: 'play-fill' });

    if (this.canRunServerAction(item, 'stop')) menu.push({ id: 'stop', label: DB_DL_STOP, icon: 'stop-fill' });

    if (this.canRunServerAction(item, 'restart')) {
      menu.push({ id: 'restart', label: DB_DL_RESTART, icon: 'arrow-clockwise' });
    }

    if (this.isInstanceReady(item)) {
      menu.push({
        id: 'ssh',
        label: DB_DL_SSH_KEY,
        icon: 'key',
        title: item.suspended
          ? suspendedServiceMessage(item.suspensionCause)
          : item.sshAccessGranted
            ? this.sshAccessGrantedButtonTitle
            : this.sshAccessButtonTitle,
        disabled: item.sshAccessGranted || item.suspended === true,
        dividerBefore: true,
      });

      if (item.consoleLink) {
        menu.push({
          id: 'console',
          label: DB_DL_CONSOLE,
          icon: 'box-arrow-up-right',
          disabled: !this.isServerOnline(item.serverInfo!),
        });
      }
    }

    menu.push(dbCopyIdItem());

    return menu;
  };
  readonly overviewServerInfoLoading$ = combineLatest([
    this.serverInfoFacade.getOverviewServerInfoLoading$(),
    this.billingDashboardSocketFacade.getStreamPending$(),
  ]).pipe(
    map(([restLoading, socketPending]) =>
      resolveApiWebsocketUrl(this.environment.billing.urls.websocket, 'default') ? socketPending : restLoading,
    ),
    takeUntilDestroyed(this.destroyRef),
  );
  readonly overviewServerInfoError$ = this.serverInfoFacade.getOverviewServerInfoError$();
  readonly serverActionInProgressMap$ = this.serverInfoFacade.getServerActionInProgressMap$();

  readonly backorders$ = this.backordersFacade.getBackorders$();
  readonly pendingBackorders$ = this.backordersFacade.getPendingBackorders$();
  readonly pendingBackorders = toSignal(this.backordersFacade.getPendingBackorders$(), {
    initialValue: [] as BackorderResponse[],
  });
  readonly backordersLoading$ = this.backordersFacade.getBackordersLoading$();
  readonly backordersError$ = this.backordersFacade.getBackordersError$();

  readonly projects = toSignal(this.projectsFacade.projects$, {
    initialValue: [] as ProjectListItem[],
  });
  readonly projectsCatalogSummary = toSignal(this.projectsFacade.catalogSummary$, { initialValue: null });
  readonly projectsCatalogSummaryLoading$ = this.projectsFacade.catalogSummaryLoading$;
  readonly projectsLoading$ = this.projectsFacade.loading$;
  readonly projectsError$ = this.projectsFacade.error$;

  readonly customerProfile$ = this.customerProfileFacade.getCustomerProfile$();
  readonly customerProfileLoading$ = this.customerProfileFacade.getCustomerProfileLoading$();
  readonly isCustomerProfileComplete$ = this.customerProfileFacade.isCustomerProfileComplete$();
  readonly isCustomerProfileComplete = toSignal(this.customerProfileFacade.isCustomerProfileComplete$(), {
    initialValue: false,
  });
  private readonly shopFacade = inject(ShopFacade);
  private readonly shipmentsFacade = inject(ShipmentsFacade);
  /** Deliveries still to arrive (goods orders not dispatched yet plus shipments on the way). */
  readonly shipmentsSummary = toSignal(this.shipmentsFacade.summary$, { initialValue: null });
  readonly shipmentsSummaryFailed = toSignal(this.shipmentsFacade.summaryFailed$, { initialValue: false });
  readonly awaitingDeliveryLabel = $localize`:@@featureOverview-awaitingDelivery:Awaiting delivery`;

  readonly isServerOnline = isBillingServerOnline;
  readonly isServerOff = isBillingServerOff;
  readonly isServerStartable = isBillingServerStartable;
  readonly isServerStatusTransitional = isBillingServerStatusTransitional;
  readonly serverLocationLabel = getBillingServerLocationLabel;
  readonly pageTitle = $localize`:@@featureOverview-title:Dashboard`;

  // --- Tabs: services and the add-on areas with their own page (e.g. Interconnect's networks) ---------------------
  private readonly route = inject(ActivatedRoute);
  private readonly contributorNavigationFacade = inject(ContributorNavigationFacade);
  private readonly contributorPages = collectContributorPages(FIRST_PARTY_CONTRIBUTOR_UI_MODULES).customer;

  /** Add-on areas the backend lists for the user that have a console page. */
  readonly addonAreas = toSignal(
    this.contributorNavigationFacade.customerEntries$.pipe(
      map((entries) => contributorAreaRows(entries, this.contributorPages, 'customer')),
    ),
    { initialValue: [] as ContributorAreaRow[] },
  );
  private readonly requestedTab = toSignal(this.route.queryParamMap.pipe(map((params) => params.get('tab'))), {
    initialValue: null,
  });
  /** The first tab without a (valid) `?tab=`; `modules` only while there is an add-on area. */
  readonly activeTab = computed<'home' | 'services' | 'modules'>(() => {
    const requested = this.requestedTab();

    if (requested === 'services') return 'services';

    return requested === 'modules' && this.addonAreas().length > 0 ? 'modules' : 'home';
  });
  readonly homeTabLabel = $localize`:@@featureOverview-tabHome:Overview`;
  readonly servicesTabLabel = $localize`:@@featureOverview-tabServices:Services`;
  readonly modulesTabLabel = $localize`:@@featureOverview-tabAddons:Modules`;

  /** Public status page of the operator; without one there is no button. */
  readonly statusUrl = this.environment.cookieConsent?.urls?.status ?? null;
  readonly statusLabel = $localize`:@@featureOverview-statusPage:Service status`;

  constructor() {
    effect(() => {
      if (this.activeTab() === 'services') untracked(() => this.openServices());
    });
  }

  onTabChange(id: string | null): void {
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { tab: id === 'services' || id === 'modules' ? id : null },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
  }
  readonly searchInstancesPlaceholder = $localize`:@@featureOverview-searchInstances:Search services`;
  readonly activePlansLabel = $localize`:@@featureOverview-activePlans:Active plans`;
  readonly activeProjectsLabel = $localize`:@@featureOverview-projects:Active projects`;
  readonly backordersLabel = $localize`:@@featureOverview-backorders:Backorders`;
  readonly openOverdueInvoicesLabel = $localize`:@@featureOverview-openOverdueCount:Open and overdue invoices`;
  readonly sshAccessButtonTitle = $localize`:@@featureOverview-sshAccessButtonTitle:Show SSH access key`;
  readonly sshAccessGrantedButtonTitle = $localize`:@@featureOverview-sshAccessGrantedButtonTitle:SSH access key already revealed`;

  provisioningStatusLabel(status: SubscriptionWithServerInfo['provisioningStatus']): string {
    return getProvisioningStatusLabel(status);
  }

  provisioningStatusBadgeTone(status: SubscriptionWithServerInfo['provisioningStatus']): FpcBadgeTone {
    return getProvisioningStatusBadgeTone(status);
  }

  isProvisioningPending(item: SubscriptionWithServerInfo): boolean {
    return item.provisioningStatus === 'pending';
  }

  isProvisioningFailed(item: SubscriptionWithServerInfo): boolean {
    return item.provisioningStatus === 'failed';
  }

  isInstanceReady(item: SubscriptionWithServerInfo): boolean {
    return item.provisioningStatus === 'active' && item.serverInfo != null;
  }

  instanceDisplayTitle(item: SubscriptionWithServerInfo): string {
    return resolveServiceDisplayLabel({
      displayName: item.displayName,
      defaultName: item.defaultName,
      serviceTypeName: item.serviceTypeName,
      service: item.service,
    });
  }

  /** Kind of the service: the integrated stack's name, a custom application or a plain server. */
  serviceTypeLabel(item: Pick<SubscriptionWithServerInfo, 'service' | 'serviceLabel'>): string {
    if (item.service === 'custom') {
      return $localize`:@@featureOverview-customService:Custom application`;
    }

    if (item.service === 'none') {
      return $localize`:@@featureOverview-bareServerService:Server`;
    }

    if (item.service === 'domain') {
      return $localize`:@@featureDomains-colDomain:Domain`;
    }

    return item.serviceLabel?.trim() || item.service;
  }

  serverStatusLabel(serverInfo: ServerInfoResponse): string {
    return serverRunState(serverInfo).label;
  }

  serverStatusBadgeTone(serverInfo: ServerInfoResponse): FpcBadgeTone {
    return serverRunState(serverInfo).tone;
  }

  ngOnInit(): void {
    this.subscriptionsFacade.loadSubscriptionsSummary();
    this.backordersFacade.loadBackorders();
    this.projectsFacade.loadProjects();
    this.projectsFacade.loadCatalogSummary();
    this.customerProfileFacade.loadCustomerProfile();
    this.shopFacade.loadDeliveryAddresses();
    this.shipmentsFacade.loadSummary();
    this.invoicesFacade.loadInvoicesSummary();

    // Server info for the loaded page: after every subscriptions page load (replace-page paging).
    this.subscriptionsLoading$
      .pipe(
        distinctUntilChanged(),
        pairwise(),
        filter(([before, now]) => before && !now),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe(() => this.serverInfoFacade.loadOverviewServerInfo());
  }

  private openServices(): void {
    if (this.servicesOpened) return;

    this.servicesOpened = true;
    this.paging.reload();

    if (resolveApiWebsocketUrl(this.environment.billing.urls.websocket, 'default')) {
      this.billingDashboardSocketFacade.connect();
      this.destroyRef.onDestroy(() => this.billingDashboardSocketFacade.disconnect());
    }
  }

  openStatusPage(): void {
    if (this.statusUrl) globalThis.open?.(this.statusUrl, '_blank', 'noopener');
  }

  instanceSshGranted(item: SubscriptionWithServerInfo): boolean {
    return item.sshAccessGranted;
  }

  onInstanceAction(item: SubscriptionWithServerInfo, action: string): void {
    if (action === 'open') {
      const link = this.instanceLink(item);

      if (link) void this.router.navigateByUrl(link);
    } else if (item.suspended && action !== 'copy-id' && action !== 'console') {
      return;
    } else if (action === 'rename') {
      this.serviceRename()?.open({
        subscriptionId: item.subscription.id,
        itemId: item.itemId,
        displayName: item.displayName,
        defaultName: item.defaultName,
      });
    } else if (action === 'start') this.serverInfoFacade.startServer(item.subscription.id, item.itemId);
    else if (action === 'stop') this.serverInfoFacade.stopServer(item.subscription.id, item.itemId);
    else if (action === 'restart') this.serverInfoFacade.restartServer(item.subscription.id, item.itemId);
    else if (action === 'ssh') this.openSshAccessConfirm(item);
    else if (action === 'console' && item.serverInfo) {
      globalThis.open?.(`https://${item.serverInfo.hostnameFqdn || item.serverInfo.publicIp}`, '_blank', 'noopener');
    } else if (action === 'copy-id') fpcCopyText(item.subscription.id);
  }

  /** Selected instances on which a server action is allowed (ready, not transitional, matching power state). */
  bulkTargets(action: 'start' | 'stop' | 'restart'): SubscriptionWithServerInfo[] {
    return this.selectedInstances().filter((item) => this.canRunServerAction(item, action));
  }

  /** Bulk start / stop / restart: one call per server (`POST …/items/:id/server/<action>`), per-item result. */
  async runServerBulk(action: 'start' | 'stop' | 'restart'): Promise<void> {
    const targets = this.bulkTargets(action);

    if (targets.length === 0) return;

    const call = (item: SubscriptionWithServerInfo) =>
      action === 'start'
        ? this.subscriptionItemsService.startServer(item.subscription.id, item.itemId)
        : action === 'stop'
          ? this.subscriptionItemsService.stopServer(item.subscription.id, item.itemId)
          : this.subscriptionItemsService.restartServer(item.subscription.id, item.itemId);
    const result = await fpcRunBulk(targets, (item) => firstValueFrom(call(item)));

    this.notify.result(dbBulkSummary(result, (item) => this.instanceDisplayTitle(item)));
    this.selected.set([]);
    this.serverInfoFacade.loadOverviewServerInfo();
  }

  private canRunServerAction(item: SubscriptionWithServerInfo, action: 'start' | 'stop' | 'restart'): boolean {
    const info = item.serverInfo;

    if (!item.itemId || !this.isInstanceReady(item) || !info || this.isServerStatusTransitional(info)) return false;

    // Suspended services reject every customer action.
    if (item.suspended) return false;

    return action === 'start' ? this.isServerStartable(info) : this.isServerOnline(info);
  }

  private instanceState(item: SubscriptionWithServerInfo): FpcTableState {
    if (item.suspended) return { ...suspendedState(), label: suspendedServiceMessage(item.suspensionCause) };

    if (this.isProvisioningPending(item) || this.isProvisioningFailed(item) || !item.serverInfo) {
      return provisioningState(item.provisioningStatus);
    }

    return serverRunState(item.serverInfo);
  }

  openSshAccessConfirm(item: SubscriptionWithServerInfo): void {
    if (item.sshAccessGranted) {
      return;
    }

    this.sshRevealTarget = item;
    this.sshRevealError = null;
    this.sshRevealLoading = false;
    this.revealedSshPrivateKey = null;
    showBillingModal(this.sshAccessConfirmModalOpen);
  }

  confirmSshAccessReveal(): void {
    const target = this.sshRevealTarget;

    if (!target || this.sshRevealLoading) {
      return;
    }

    this.sshRevealLoading = true;
    this.sshRevealError = null;

    this.subscriptionItemsService
      .getSshAccessKey(target.subscription.id, target.itemId)
      .pipe(
        take(1),
        finalize(() => {
          this.sshRevealLoading = false;
        }),
      )
      .subscribe({
        next: (response) => {
          this.serverInfoFacade.markSshAccessGranted(target.subscription.id);
          this.revealedSshPrivateKey = response.privateKey;
          this.sshAccessKeyCopied = false;
          hideBillingModal(this.sshAccessConfirmModalOpen);
          showBillingModal(this.sshAccessDisplayModalOpen);
        },
        error: (error: unknown) => {
          const status =
            error && typeof error === 'object' && 'status' in error ? Number((error as { status: unknown }).status) : 0;

          this.sshRevealError =
            status === 409
              ? $localize`:@@featureOverview-sshAccessAlreadyRevealed:The SSH access key has already been revealed for this service.`
              : $localize`:@@featureOverview-sshAccessRevealFailed:Could not retrieve the SSH access key. Please try again or contact support.`;

          if (status === 409) {
            this.serverInfoFacade.markSshAccessGranted(target.subscription.id);
          }
        },
      });
  }

  closeSshAccessDisplay(): void {
    this.revealedSshPrivateKey = null;
    this.sshRevealTarget = null;
    this.sshAccessKeyCopied = false;
    hideBillingModal(this.sshAccessDisplayModalOpen);
  }

  async copySshPrivateKey(): Promise<void> {
    const key = this.revealedSshPrivateKey;

    if (!key || !navigator.clipboard?.writeText) {
      return;
    }

    try {
      await navigator.clipboard.writeText(key);
      this.sshAccessKeyCopied = true;
    } catch {
      this.sshAccessKeyCopied = false;
    }
  }
}
