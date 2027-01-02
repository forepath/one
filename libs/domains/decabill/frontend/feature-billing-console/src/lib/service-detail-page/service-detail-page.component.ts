import { CommonModule, DatePipe } from '@angular/common';
import {
  afterNextRender,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  inject,
  Injector,
  OnInit,
  signal,
  viewChild,
  ChangeDetectionStrategy,
} from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, NavigationEnd, Router, RouterModule } from '@angular/router';
import {
  AdminBillingService,
  BillingDashboardSocketFacade,
  getBillingServerLocationLabel,
  osImageLabelFromServerMetadata,
  isBillingServerOff,
  isBillingServerOnline,
  isBillingServerStartable,
  isBillingServerStatusTransitional,
  isSubscriptionItemDetailEligible,
  providerLocationCatalogFromList,
  resolveServerInfoProvider,
  ServiceDetailFacade,
  ServiceTypesFacade,
  ServiceTypesService,
  SubscriptionItemsService,
  SubscriptionServerInfoFacade,
  type AdminScriptDelivery,
  type ProviderDetail,
  type ProviderLocationCatalog,
  type ServerInfoResponse,
  type ServiceDetailTabDto,
  type SubscriptionItemDetailResponse,
  resolveServiceAlias,
  resolveServiceSecondaryLabel,
} from '@forepath/decabill/frontend/data-access-billing-console';
import { DB_DL_SUSPEND, DB_DL_UNSUSPEND } from '@forepath/decabill/frontend/ui-texts';
import { type Environment, ENVIRONMENT, resolveApiWebsocketUrl } from '@forepath/decabill/frontend/util-configuration';
import { NotifyService } from '@forepath/shared/frontend/data-access-notification-center';
import { watchMutationFeedback } from '@forepath/shared/frontend/data-access-notification-center';
import {
  FpcAlertComponent,
  FpcBadgeComponent,
  FpcButtonComponent,
  FpcButtonGroupComponent,
  FpcFormControlComponent,
  FpcFormFieldComponent,
  FpcModalComponent,
  FpcModalFooterDirective,
  FpcPageHeaderComponent,
  FpcPanelComponent,
  FpcSpinnerComponent,
  FpcTabComponent,
  FpcTabGroupComponent,
  type FpcBadgeTone,
  FpcBoardLaneComponent,
  FpcEmptyStateComponent,
  FpcFormTextDirective,
  FpcItemCardComponent,
} from '@forepath/shared/frontend/ui-components';
import { hideModal, showModal } from '@forepath/shared/frontend/util-modal-flow';
import {
  catchError,
  distinctUntilChanged,
  filter,
  finalize,
  map,
  type Observable,
  of,
  startWith,
  switchMap,
  take,
  withLatestFrom,
} from 'rxjs';

import { getProvisioningStatusBadgeTone, getProvisioningStatusLabel } from '../billing-status-labels';
import { collectContributorTabLabels } from '../contributors/contributor-ui.registry';
import { CONTRIBUTOR_UI_MODULES } from '../contributors/contributor-ui.tokens';
import { canSuspendManually } from '../plan-order-configurator/customer-cloud-order.util';
import { suspendedServiceMessage } from '../shared/service-suspension';

import { ContributorTabComponent } from './contributor-tab/contributor-tab.component';
import { NodeAgentSectionComponent } from './node-agent-section/node-agent-section.component';
import { injectServiceTabs } from './service-detail-addon-tab.registry';
import {
  DETAILS_TAB_ID,
  isDetailsTab,
  parseServiceDetailTabId,
  resolveServiceDetailTabLabel,
  sortServiceDetailTabs,
  withBuiltInServiceTabs,
  NODE_AGENT_TAB_ID,
} from './service-detail-tabs';
import { ServiceMetricsSectionComponent } from './service-metrics-section/service-metrics-section.component';
import { UsageMetersSectionComponent } from './usage-meters-section/usage-meters-section.component';

type ServiceViewMode = 'admin' | 'customer';
type ServiceDetailBackTarget = 'subscriptions' | 'dashboard';

function isSubscriptionsListUrl(url: string | null | undefined): boolean {
  if (!url?.trim()) {
    return false;
  }

  try {
    const path = (url.includes('://') ? new URL(url).pathname : (url.split('?')[0] ?? url)).replace(/\/+$/, '') || '/';

    return path === '/subscriptions' || path.endsWith('/subscriptions');
  } catch {
    return false;
  }
}

function isDashboardUrl(url: string | null | undefined): boolean {
  if (!url?.trim()) {
    return false;
  }

  try {
    const path = (url.includes('://') ? new URL(url).pathname : (url.split('?')[0] ?? url)).replace(/\/+$/, '') || '/';

    return path === '/dashboard' || path.endsWith('/dashboard');
  } catch {
    return false;
  }
}

@Component({
  selector: 'framework-service-detail-page',
  standalone: true,
  imports: [
    ContributorTabComponent,
    ServiceMetricsSectionComponent,
    UsageMetersSectionComponent,
    NodeAgentSectionComponent,
    FpcFormTextDirective,
    FpcBoardLaneComponent,
    FpcEmptyStateComponent,
    CommonModule,
    FormsModule,
    RouterModule,
    FpcAlertComponent,
    FpcBadgeComponent,
    FpcButtonComponent,
    FpcButtonGroupComponent,
    FpcFormControlComponent,
    FpcFormFieldComponent,
    FpcItemCardComponent,
    FpcModalComponent,
    FpcModalFooterDirective,
    FpcPageHeaderComponent,
    FpcPanelComponent,
    FpcSpinnerComponent,
    FpcTabComponent,
    FpcTabGroupComponent,
  ],
  providers: [DatePipe],
  templateUrl: './service-detail-page.component.html',
  changeDetection: ChangeDetectionStrategy.Eager,
  styleUrl: './service-detail-page.component.scss',
})
export class ServiceDetailPageComponent implements OnInit {
  private readonly titleInputRef = viewChild<ElementRef<HTMLInputElement>>('titleInput');

  readonly sshAccessConfirmModalOpen = signal(false);
  readonly sshAccessDisplayModalOpen = signal(false);

  readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly facade = inject(ServiceDetailFacade);
  readonly serverInfoFacade = inject(SubscriptionServerInfoFacade);
  private readonly subscriptionItemsService = inject(SubscriptionItemsService);
  private readonly adminBillingService = inject(AdminBillingService);
  private readonly serviceTypesService = inject(ServiceTypesService);
  private readonly serviceTypesFacade = inject(ServiceTypesFacade);
  private readonly socketFacade = inject(BillingDashboardSocketFacade);
  private readonly environment = inject<Environment>(ENVIRONMENT);
  private readonly datePipe = inject(DatePipe);
  private readonly destroyRef = inject(DestroyRef);
  private readonly injector = inject(Injector);
  private readonly notify = inject(NotifyService);

  readonly isAdminView = signal(false);
  readonly backTarget = signal<ServiceDetailBackTarget>('dashboard');
  readonly activeTabId = signal(DETAILS_TAB_ID);
  readonly titleEditing = signal(false);
  readonly titleDraft = signal('');
  readonly sshRevealLoading = signal(false);
  readonly sshRevealError = signal<string | null>(null);
  readonly revealedSshPrivateKey = signal<string | null>(null);
  readonly sshAccessKeyCopied = signal(false);
  readonly locationCatalog = signal<ProviderLocationCatalog>(new Map());
  readonly providerDetails = toSignal(this.serviceTypesFacade.getProviderDetails$(), {
    initialValue: [] as ProviderDetail[],
  });

  readonly detail$ = this.facade.detail$;
  readonly history$ = this.facade.history$;
  readonly loadingDetail$ = this.facade.loadingDetail$;
  readonly renaming$ = this.facade.renaming$;
  readonly error$ = this.facade.error$;
  readonly mutationError$ = this.facade.mutationError$;
  readonly displayLabel$ = this.facade.displayLabel$;
  /** Plan (or domain) below the alias. */
  readonly secondaryLabel = computed(() => {
    const detail = this.detail();

    return detail ? resolveServiceSecondaryLabel(detail) : null;
  });
  readonly serverActionInProgressMap$ = this.serverInfoFacade.getServerActionInProgressMap$();

  readonly history = toSignal(this.facade.history$, { initialValue: null });
  readonly detail = toSignal(this.facade.detail$, { initialValue: null as SubscriptionItemDetailResponse | null });
  /** Contributor tabs plus the built-in Node agent tab when the service has an agent. */
  readonly allTabs = computed(() =>
    withBuiltInServiceTabs(this.detail()?.tabs, !!this.detail()?.nodeAgent, this.detail()?.serviceKind),
  );
  readonly sortedTabs = computed(() => sortServiceDetailTabs(this.allTabs()));
  readonly isNodeAgentTabActive = computed(() => this.activeTabId() === NODE_AGENT_TAB_ID);
  readonly showServiceTabs = computed(() => this.sortedTabs().length > 1);
  readonly isDetailsTabActive = computed(() => isDetailsTab(this.activeTabId()));
  readonly tabsAriaLabel = $localize`:@@featureServiceDetail-tabsAria:Service detail tabs`;
  readonly addonTabComponent = computed(() => {
    const tabId = this.activeTabId();

    if (isDetailsTab(tabId)) {
      return null;
    }

    return this.serviceTabs.components[tabId] ?? null;
  });
  private readonly serviceTabs = injectServiceTabs();
  /** Tab of a contributor library, loaded when it is opened. */
  readonly lazyTab = computed(() => this.serviceTabs.lazy[this.activeTabId() ?? ''] ?? null);
  readonly addonTabInputs = computed(() => ({
    subscriptionId: this.subscriptionId,
    itemId: this.itemId,
    adminMode: this.isAdminView(),
  }));

  /** Monitoring has its final height; sections below it wait for that. */
  readonly monitoringSettled = signal(false);
  /** Only with at least one attached meter (a reload keeps the last history, so the section stays in place). */
  readonly meterHistory = computed(() => {
    const history = this.history();

    return history?.meters.length ? history : null;
  });

  readonly renameTitleAriaLabel = $localize`:@@featureServiceDetail-renameTitleAria:Rename service`;
  readonly clearNameAriaLabel = $localize`:@@featureServiceDetail-clearNameAria:Clear display name draft`;
  readonly sshAccessButtonTitle = $localize`:@@featureOverview-sshAccessButtonTitle:Show SSH access key`;
  readonly sshAccessGrantedButtonTitle = $localize`:@@featureOverview-sshAccessGrantedButtonTitle:SSH access key already revealed`;
  readonly suspendLabel = DB_DL_SUSPEND;
  readonly unsuspendLabel = DB_DL_UNSUSPEND;

  /** Suspended services reject every customer action (admins keep everything). */
  readonly leftInCustomerCloudMessage = $localize`:@@featureServiceDetail-customerCloudLeftMessage:The server could not be deleted in your cloud account and was left there. Delete it with your provider to avoid further costs.`;

  /** Admin view: the manual Suspend action (never for services in a customer cloud account). */
  readonly canSuspendManually = canSuspendManually;

  readonly customerLocked = computed(() => !this.isAdminView() && !!this.detail()?.suspended);
  /** Suspension alert: customers get the generic text by cause; admins the source (heading) and the internal reason. */
  readonly suspensionMessage = computed(() => {
    const detail = this.detail();

    if (!detail?.suspended) return '';

    if (this.isAdminView()) {
      return detail.suspension?.suspensionSource === 'dunning'
        ? $localize`:@@featureServiceDetail-suspendedByDunning:Suspended because of overdue invoices; lifted automatically after payment.`
        : $localize`:@@featureServiceDetail-suspendedByAdmin:Suspended by an admin.`;
    }

    return suspendedServiceMessage(detail.suspensionCause);
  });
  /** Admin view: the internal reason, shown as the alert message under the source heading. */
  readonly suspensionReason = computed(() =>
    this.isAdminView() && this.detail()?.suspended ? this.detail()?.suspension?.suspensionReason?.trim() || null : null,
  );
  /** Admin view: the provider cannot power the service off (only customer actions are blocked). */
  readonly suspensionNotPoweredOff = computed(() => {
    const detail = this.detail();

    return this.isAdminView() && !!detail?.suspended && detail.suspension?.suspensionSupported === false;
  });
  readonly notPoweredOffTitle = $localize`:@@featureServiceDetail-notPoweredOffTitle:The provider cannot power this service off; only customer actions are blocked.`;
  readonly suspendedActionTitle = computed(() => suspendedServiceMessage(this.detail()?.suspensionCause));
  readonly suspendModalOpen = signal(false);
  readonly suspendBusy = signal(false);
  /** Failure of Suspend, shown inside the open suspend dialog (Lift suspension failures are toasts). */
  readonly suspendError = signal<string | null>(null);
  suspendReason = '';

  readonly isServerOnline = isBillingServerOnline;
  readonly isServerOff = isBillingServerOff;
  readonly isServerStartable = isBillingServerStartable;
  readonly isServerStatusTransitional = isBillingServerStatusTransitional;

  /** Fixed for the life of this page. */
  subscriptionId = '';
  itemId = '';
  private redirected = false;
  private socketEnabled = false;

  ngOnInit(): void {
    // A failed rename (inline title edit) becomes an error toast; the page-top alert is for load errors only.
    watchMutationFeedback({
      loading$: this.renaming$,
      error$: this.mutationError$,
      notify: this.notify,
      destroyRef: this.destroyRef,
    });

    const context = this.readServiceContext();
    const { subscriptionId, itemId, viewMode } = context;

    this.subscriptionId = subscriptionId;
    this.itemId = itemId;
    this.isAdminView.set(viewMode === 'admin');
    this.backTarget.set(this.resolveBackTarget(viewMode));
    this.activeTabId.set(context.tabId);

    if (!subscriptionId || !itemId) {
      void this.router.navigateByUrl(this.backPath());

      return;
    }

    this.facade.enter(subscriptionId, itemId, viewMode === 'admin');
    this.serviceTypesFacade.loadProviderDetails();

    this.socketEnabled = !!resolveApiWebsocketUrl(this.environment.billing.urls.websocket, 'default');

    if (this.socketEnabled) {
      this.socketFacade.connect();
      this.socketFacade.subscribeSubscriptionMeters(subscriptionId);
    }

    this.destroyRef.onDestroy(() => {
      if (this.socketEnabled && subscriptionId) {
        this.socketFacade.unsubscribeSubscriptionMeters(subscriptionId);
        this.socketFacade.disconnect();
      }

      this.facade.clear();
    });

    this.router.events
      .pipe(
        filter((event): event is NavigationEnd => event instanceof NavigationEnd),
        map(() => this.readServiceContext()),
        startWith(this.readServiceContext()),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((routeContext) => {
        // Another service gets its own page (ServiceDetailRouteComponent): this one never acts on foreign ids.
        if (routeContext.subscriptionId !== subscriptionId || routeContext.itemId !== itemId) return;

        this.isAdminView.set(routeContext.viewMode === 'admin');
        this.activeTabId.set(routeContext.tabId);

        if (
          routeContext.subscriptionId &&
          routeContext.rawTab &&
          routeContext.rawTab !== routeContext.tabId &&
          // Only once the API tabs are known: before that `allTabs` holds the built-in Details tab alone, and a deep
          // link to a contributor tab (e.g. `/network-manager`) would be rewritten to `/details`.
          !!this.detail()?.tabs?.length
        ) {
          void this.router.navigate(
            this.serviceTabLink(
              routeContext.subscriptionId,
              routeContext.itemId,
              routeContext.viewMode,
              routeContext.tabId,
            ),
            { replaceUrl: true },
          );
        }
      });

    this.facade.detail$
      .pipe(
        filter((detail): detail is SubscriptionItemDetailResponse => !!detail),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((detail) => {
        const rawTab = this.readServiceContext().rawTab;
        const parsed = parseServiceDetailTabId(
          rawTab,
          withBuiltInServiceTabs(detail.tabs, !!detail.nodeAgent, detail.serviceKind),
        );

        if (rawTab && rawTab !== parsed) {
          void this.router.navigate(
            this.serviceTabLink(this.subscriptionId, this.itemId, this.isAdminView() ? 'admin' : 'customer', parsed),
            { replaceUrl: true },
          );

          return;
        }

        this.activeTabId.set(parsed);
      });

    this.facade.loadingDetail$
      .pipe(
        withLatestFrom(this.facade.subscriptionId$, this.facade.detail$, this.facade.error$),
        filter(([loading, activeSubscriptionId]) => !loading && activeSubscriptionId === subscriptionId),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe(([, , detail, error]) => {
        if (this.redirected) {
          return;
        }

        if (error || !detail || !isSubscriptionItemDetailEligible(detail)) {
          this.redirected = true;
          void this.router.navigateByUrl(this.backPath());
        }
      });

    this.facade.detail$
      .pipe(
        map((detail) => {
          const provider = resolveServerInfoProvider(detail?.serverInfo?.metadata);
          const serviceTypeId = detail?.serviceTypeId?.trim() || undefined;

          return provider ? `${provider}::${serviceTypeId ?? ''}` : '';
        }),
        distinctUntilChanged(),
        switchMap((providerKey) => {
          if (!providerKey) {
            this.locationCatalog.set(new Map());

            return of([] as { id: string; name: string }[]);
          }

          const [provider, serviceTypeId] = providerKey.split('::');

          return this.serviceTypesService
            .getProviderLocations(provider, serviceTypeId || undefined)
            .pipe(catchError(() => of([] as { id: string; name: string }[])));
        }),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((locations) => {
        this.locationCatalog.set(providerLocationCatalogFromList(locations));
      });
  }

  setTab(tabId: string): void {
    if (!this.subscriptionId || !this.itemId || tabId === this.activeTabId()) {
      return;
    }

    void this.router.navigate(
      this.serviceTabLink(this.subscriptionId, this.itemId, this.isAdminView() ? 'admin' : 'customer', tabId),
    );
  }

  onServiceTabChange(tabId: string | null): void {
    if (!tabId) {
      return;
    }

    this.setTab(tabId);
  }

  private readonly contributorTabLabels = collectContributorTabLabels(inject(CONTRIBUTOR_UI_MODULES));

  tabLabel(tab: ServiceDetailTabDto): string {
    return resolveServiceDetailTabLabel(
      tab,
      $localize`:@@featureServiceDetail-tabDetails:Details`,
      $localize`:@@featureServiceDetail-tabNodeAgent:Node agent`,
      this.contributorTabLabels,
    );
  }

  backPath(): string {
    if (this.isAdminView()) {
      return '/administration/subscriptions';
    }

    return this.backTarget() === 'subscriptions' ? '/orders/subscriptions' : '/dashboard?tab=services';
  }

  backLink(): string[] {
    if (this.isAdminView()) {
      return ['/administration/subscriptions'];
    }

    return this.backTarget() === 'subscriptions' ? ['/orders/subscriptions'] : ['/dashboard'];
  }

  /** The dashboard opens on its service list, where the user came from. */
  backQueryParams(): Record<string, string> | null {
    return this.isAdminView() || this.backTarget() === 'subscriptions' ? null : { tab: 'services' };
  }

  private resolveBackTarget(viewMode: ServiceViewMode): ServiceDetailBackTarget {
    if (viewMode === 'admin') {
      return 'subscriptions';
    }

    const fromQuery = this.route.snapshot.queryParamMap.get('from')?.trim().toLowerCase();

    if (fromQuery === 'subscriptions') {
      return 'subscriptions';
    }

    if (fromQuery === 'dashboard') {
      return 'dashboard';
    }

    const previousUrl = this.router.lastSuccessfulNavigation()?.previousNavigation?.finalUrl?.toString() ?? null;

    if (isSubscriptionsListUrl(previousUrl)) {
      return 'subscriptions';
    }

    if (isDashboardUrl(previousUrl) || !previousUrl) {
      return 'dashboard';
    }

    const referrer = typeof document !== 'undefined' ? document.referrer : '';

    if (isSubscriptionsListUrl(referrer)) {
      return 'subscriptions';
    }

    return 'dashboard';
  }

  provisioningStatusLabel(status: string | null | undefined): string {
    return getProvisioningStatusLabel(status);
  }

  provisioningStatusBadgeTone(status: string | null | undefined): FpcBadgeTone {
    return getProvisioningStatusBadgeTone(status);
  }

  serverStatusLabel(serverInfo: ServerInfoResponse): string {
    if (isBillingServerOnline(serverInfo)) {
      return $localize`:@@featureServiceDetail-serverStatusOnline:Online`;
    }

    if (isBillingServerOff(serverInfo)) {
      return $localize`:@@featureServiceDetail-serverStatusOff:Stopped`;
    }

    return $localize`:@@featureServiceDetail-serverStatusUpdating:Updating`;
  }

  scriptDeliveryModeLabel(delivery: AdminScriptDelivery): string {
    if (delivery.mode === 'agent') {
      return delivery.installerMode === 'remote'
        ? $localize`:@@featureServiceDetail-scriptDeliveryAgentRemote:Node agent (installer remote)`
        : $localize`:@@featureServiceDetail-scriptDeliveryAgentInline:Node agent (installer inline)`;
    }

    return delivery.mode === 'remote'
      ? $localize`:@@featureServiceDetail-scriptDeliveryRemote:Remote`
      : $localize`:@@featureServiceDetail-scriptDeliveryInline:Inline`;
  }

  scriptDeliveryStateLabel(delivery: AdminScriptDelivery): string | null {
    switch (delivery.state) {
      case 'awaiting_fetch':
        return $localize`:@@featureServiceDetail-scriptDeliveryAwaitingFetch:Awaiting fetch`;
      case 'fetched':
        return $localize`:@@featureServiceDetail-scriptDeliveryFetched:Fetched`;
      case 'acknowledged':
        return $localize`:@@featureServiceDetail-scriptDeliveryAcknowledged:Acknowledged`;
      case 'expired':
        return $localize`:@@featureServiceDetail-scriptDeliveryExpired:Expired`;
      default:
        return null;
    }
  }

  scriptDeliveryStateTone(delivery: AdminScriptDelivery): FpcBadgeTone {
    switch (delivery.state) {
      case 'acknowledged':
        return 'success';
      case 'expired':
        return 'danger';
      default:
        return 'info';
    }
  }

  formatDeliveryTimestamp(value: string | null): string | null {
    return value ? this.datePipe.transform(value, 'medium') : null;
  }

  serverStatusBadgeTone(serverInfo: ServerInfoResponse): FpcBadgeTone {
    if (isBillingServerOnline(serverInfo)) {
      return 'success';
    }

    if (isBillingServerOff(serverInfo)) {
      return 'danger';
    }

    return 'info';
  }

  serverStatusIconClass(serverInfo: ServerInfoResponse): string {
    if (isBillingServerOnline(serverInfo)) {
      return 'bi-play-fill';
    }

    if (isBillingServerOff(serverInfo)) {
      return 'bi-stop-fill';
    }

    return 'bi-hourglass-split';
  }

  serverLocationLabel(
    metadata: Record<string, unknown> | undefined,
    catalog?: ProviderLocationCatalog,
  ): string | undefined {
    return getBillingServerLocationLabel(metadata, catalog);
  }

  serverOsImageLabel(metadata: Record<string, unknown> | undefined): string | undefined {
    return osImageLabelFromServerMetadata(metadata);
  }

  productServiceLabel(detail: SubscriptionItemDetailResponse): string {
    if (detail.serviceKind === 'domain') {
      return $localize`:@@featureDomains-colDomain:Domain`;
    }

    const service = detail.service;

    if (service === 'custom') {
      return $localize`:@@featureServiceDetail-customService:Custom application`;
    }

    if (service === 'none') {
      return $localize`:@@featureServiceDetail-bareServerService:Server`;
    }

    // The integrated stack's name (its integrated script); the raw key for stacks that are no longer loaded.
    return detail.serviceLabel?.trim() || service || $localize`:@@featureServiceDetail-bareServerService:Server`;
  }

  providerLabel(detail: SubscriptionItemDetailResponse): string | undefined {
    const providerId = resolveServerInfoProvider(detail.serverInfo?.metadata);

    if (!providerId) {
      return undefined;
    }

    const fromCatalog = this.providerDetails()
      ?.find((provider) => provider.id === providerId)
      ?.displayName?.trim();

    if (fromCatalog) {
      return fromCatalog;
    }

    const fallbackNames: Record<typeof providerId, string> = {
      hetzner: 'Hetzner',
      'digital-ocean': 'DigitalOcean',
      vultr: 'Vultr',
      linode: 'Akamai (Linode)',
      aws: 'AWS',
      azure: 'Azure',
      dataforest: 'dataforest',
    };

    return fallbackNames[providerId];
  }

  showConsoleLink(detail: SubscriptionItemDetailResponse): boolean {
    return (
      detail.serviceCapabilities?.consoleLink === true &&
      detail.serverInfo != null &&
      isBillingServerOnline(detail.serverInfo)
    );
  }

  consoleHref(serverInfo: ServerInfoResponse): string {
    return `https://${serverInfo.hostnameFqdn || serverInfo.publicIp}`;
  }

  openSuspend(): void {
    this.suspendReason = '';
    this.suspendError.set(null);
    showModal(this.suspendModalOpen);
  }

  confirmSuspend(): void {
    const reason = this.suspendReason.trim();

    this.runSuspension(
      this.adminBillingService.suspendAdminSubscriptionItem(this.subscriptionId, this.itemId, reason ? { reason } : {}),
      $localize`:@@featureServiceDetail-suspendedToast:Service suspended.`,
    );
  }

  unsuspend(): void {
    this.runSuspension(
      this.adminBillingService.unsuspendAdminSubscriptionItem(this.subscriptionId, this.itemId),
      $localize`:@@featureServiceDetail-unsuspendedToast:Suspension lifted.`,
    );
  }

  private runSuspension(request: Observable<unknown>, successMessage: string): void {
    if (!this.isAdminView() || !this.subscriptionId || !this.itemId) return;

    this.suspendBusy.set(true);
    this.suspendError.set(null);
    request
      .pipe(
        finalize(() => this.suspendBusy.set(false)),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: () => {
          this.suspendModalOpen.set(false);
          this.notify.success(successMessage);
          this.facade.enter(this.subscriptionId, this.itemId, true);
        },
        error: (error: { error?: { message?: string }; message?: string }) => {
          const message = error.error?.message ?? error.message ?? 'Request failed';

          // Suspend runs from its dialog (error stays inline there); Lift suspension is a page button (toast).
          if (this.suspendModalOpen()) {
            this.suspendError.set(message);
          } else {
            this.notify.error(message);
          }
        },
      });
  }

  openSshAccessConfirm(detail: SubscriptionItemDetailResponse): void {
    if (this.customerLocked()) return;

    if (detail.sshAccessGranted) {
      return;
    }

    this.sshRevealError.set(null);
    this.sshRevealLoading.set(false);
    this.revealedSshPrivateKey.set(null);
    showModal(this.sshAccessConfirmModalOpen);
  }

  confirmSshAccessReveal(): void {
    if (this.sshRevealLoading() || !this.subscriptionId || !this.itemId) {
      return;
    }

    this.sshRevealLoading.set(true);
    this.sshRevealError.set(null);

    const request$ = this.isAdminView()
      ? this.adminBillingService.getAdminSubscriptionItemSshAccessKey(this.subscriptionId, this.itemId)
      : this.subscriptionItemsService.getSshAccessKey(this.subscriptionId, this.itemId);

    request$
      .pipe(
        take(1),
        finalize(() => {
          this.sshRevealLoading.set(false);
        }),
      )
      .subscribe({
        next: (response) => {
          this.facade.markSshAccessGranted();
          this.serverInfoFacade.markSshAccessGranted(this.subscriptionId);
          this.revealedSshPrivateKey.set(response.privateKey);
          this.sshAccessKeyCopied.set(false);
          hideModal(this.sshAccessConfirmModalOpen);
          showModal(this.sshAccessDisplayModalOpen);
        },
        error: (error: unknown) => {
          const status =
            error && typeof error === 'object' && 'status' in error ? Number((error as { status: unknown }).status) : 0;

          this.sshRevealError.set(
            status === 409
              ? $localize`:@@featureOverview-sshAccessAlreadyRevealed:The SSH access key has already been revealed for this service.`
              : $localize`:@@featureOverview-sshAccessRevealFailed:Could not retrieve the SSH access key. Please try again or contact support.`,
          );

          if (status === 409) {
            this.facade.markSshAccessGranted();
            this.serverInfoFacade.markSshAccessGranted(this.subscriptionId);
          }
        },
      });
  }

  closeSshAccessDisplay(): void {
    this.revealedSshPrivateKey.set(null);
    this.sshAccessKeyCopied.set(false);
    hideModal(this.sshAccessDisplayModalOpen);
  }

  async copySshPrivateKey(): Promise<void> {
    const key = this.revealedSshPrivateKey();

    if (!key || !navigator.clipboard?.writeText) {
      return;
    }

    try {
      await navigator.clipboard.writeText(key);
      this.sshAccessKeyCopied.set(true);
    } catch {
      this.sshAccessKeyCopied.set(false);
    }
  }

  onTitleClick(detail: SubscriptionItemDetailResponse): void {
    if (this.customerLocked()) return;

    this.titleDraft.set(resolveServiceAlias(detail) ?? resolveDisplayLabelFallback(detail));
    this.titleEditing.set(true);
    afterNextRender(
      () => {
        this.titleInputRef()?.nativeElement?.querySelector('input')?.focus() ??
          this.titleInputRef()?.nativeElement?.focus();
      },
      { injector: this.injector },
    );
  }

  /** Removes the alias at once; the default name (plan or domain) is shown again. */
  onTitleClear(detail: SubscriptionItemDetailResponse): void {
    // Closed first: removing the focused input fires a blur, which must not save the old draft.
    this.titleEditing.set(false);

    if (resolveServiceAlias(detail)) {
      this.facade.renameDisplayName(this.subscriptionId, this.itemId, null, this.isAdminView());
    }
  }

  onTitleBlur(detail: SubscriptionItemDetailResponse): void {
    if (!this.titleEditing()) {
      return;
    }

    const trimmed = this.titleDraft().trim();
    const currentDisplayName = resolveServiceAlias(detail) ?? '';
    const fallbackLabel = resolveDisplayLabelFallback(detail);

    if (trimmed === currentDisplayName) {
      this.titleEditing.set(false);

      return;
    }

    // Opening edit without a custom name seeds the draft from the fallback label; ignore no-op blur.
    if (!currentDisplayName && trimmed === fallbackLabel) {
      this.titleEditing.set(false);

      return;
    }

    if (!trimmed.length) {
      this.facade.renameDisplayName(this.subscriptionId, this.itemId, null, this.isAdminView());
      this.titleEditing.set(false);

      return;
    }

    this.facade.renameDisplayName(this.subscriptionId, this.itemId, trimmed, this.isAdminView());
    this.titleEditing.set(false);
  }

  private readServiceContext(): {
    subscriptionId: string;
    itemId: string;
    viewMode: ServiceViewMode;
    tabId: string;
    rawTab: string | null;
  } {
    let subscriptionId = '';
    let itemId = '';
    let viewMode: ServiceViewMode = 'customer';
    let rawTab: string | null = null;

    for (const route of this.route.pathFromRoot) {
      const routeSubscriptionId = route.snapshot.paramMap.get('subscriptionId');

      if (routeSubscriptionId) {
        subscriptionId = routeSubscriptionId.trim();
      }

      const routeItemId = route.snapshot.paramMap.get('itemId');

      if (routeItemId) {
        itemId = routeItemId.trim();
      }

      const routeTab = route.snapshot.paramMap.get('tab');

      if (routeTab) {
        rawTab = routeTab.trim();
      }

      const routeViewMode = route.snapshot.data['serviceViewMode'];

      if (routeViewMode === 'admin' || routeViewMode === 'customer') {
        viewMode = routeViewMode;
      }
    }

    if (viewMode === 'customer' && this.router.url.includes('/administration/subscriptions/')) {
      viewMode = 'admin';
    }

    return {
      subscriptionId,
      itemId,
      viewMode,
      tabId: parseServiceDetailTabId(rawTab, this.allTabs()),
      rawTab,
    };
  }

  private serviceTabLink(subscriptionId: string, itemId: string, viewMode: ServiceViewMode, tabId: string): string[] {
    const prefix = viewMode === 'admin' ? '/administration/subscriptions' : '/subscriptions';

    return [prefix, subscriptionId, 'services', itemId, tabId];
  }
}

function resolveDisplayLabelFallback(detail: SubscriptionItemDetailResponse): string {
  return detail.defaultName?.trim() || detail.serviceTypeName?.trim() || detail.service?.trim() || '';
}
