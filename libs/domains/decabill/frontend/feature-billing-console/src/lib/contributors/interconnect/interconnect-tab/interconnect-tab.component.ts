import { CommonModule } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  Input,
  OnChanges,
  OnInit,
  SimpleChanges,
  computed,
  inject,
  signal,
} from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { NotifyService } from '@forepath/shared/frontend/data-access-notification-center';
import {
  FpcAlertComponent,
  FpcBadgeComponent,
  FpcButtonComponent,
  FpcButtonGroupComponent,
  FpcConfirmDialogComponent,
  FpcDataTableComponent,
  FpcDatePipe,
  FpcEmptyStateComponent,
  FpcFormControlComponent,
  FpcFormFieldComponent,
  FpcItemCardComponent,
  FpcKeyValueDirective,
  FpcKeyValueListComponent,
  FpcModalComponent,
  FpcModalFooterDirective,
  FpcPanelComponent,
  FpcPanelGridComponent,
  FpcTableCellDirective,
  type FpcKeyValueItem,
  type FpcMenuItem,
  type FpcTableColumn,
} from '@forepath/shared/frontend/ui-components';

import { toastContributorFeedback } from '../../contributor-feedback';
import { contributorPageLink } from '../../contributor-ui.registry';
import { INTERCONNECT_NETWORKS_PAGE_ID } from '../interconnect.constants';
import { normalizeInterconnectError } from '../interconnect.errors';
import {
  linkStatusBadge,
  memberStatusBadge,
  readinessBadge,
  roleLabels,
  syncStatusBadge,
  transportLabels,
  underlayLabels,
  unencryptedBadge,
} from '../interconnect.labels';
import { InterconnectService } from '../interconnect.service';
import type {
  InterconnectLink,
  InterconnectMemberRole,
  InterconnectNetwork,
  InterconnectServiceMembership,
} from '../interconnect.types';
import { formatBytes } from '../interconnect.utils';
import { InterconnectWarningPipe } from '../interconnect.warnings';
import { InterconnectFacade } from '../state/interconnect.facade';

/**
 * The "Interconnect" tab of a service: readiness of the Network Manager and the tooling, WireGuard availability, the
 * networks this server is a member of and its links with their health. Joining a network works from here too.
 */
@Component({
  selector: 'framework-interconnect-tab',
  standalone: true,
  imports: [
    CommonModule,
    InterconnectWarningPipe,
    FormsModule,
    FpcAlertComponent,
    FpcBadgeComponent,
    FpcButtonComponent,
    FpcButtonGroupComponent,
    FpcConfirmDialogComponent,
    FpcDataTableComponent,
    FpcDatePipe,
    FpcEmptyStateComponent,
    FpcFormControlComponent,
    FpcFormFieldComponent,
    FpcItemCardComponent,
    FpcKeyValueDirective,
    FpcKeyValueListComponent,
    FpcModalComponent,
    FpcModalFooterDirective,
    FpcPanelComponent,
    FpcPanelGridComponent,
    FpcTableCellDirective,
  ],
  templateUrl: './interconnect-tab.component.html',
  changeDetection: ChangeDetectionStrategy.Eager,
})
export class InterconnectTabComponent implements OnInit, OnChanges {
  @Input({ required: true }) subscriptionId!: string;
  @Input({ required: true }) itemId!: string;
  @Input() adminMode = false;

  private readonly facade = inject(InterconnectFacade);
  private readonly api = inject(InterconnectService);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);
  private readonly notify = inject(NotifyService);
  private enteredKey = '';

  readonly formatBytes = formatBytes;
  readonly transportLabels: Record<string, string> = transportLabels();
  readonly underlayLabels: Record<string, string> = underlayLabels();
  readonly roleLabels: Record<string, string> = roleLabels();
  readonly unencrypted = unencryptedBadge();
  readonly memberStatusBadge = memberStatusBadge;
  readonly syncStatusBadge = syncStatusBadge;
  readonly linkStatusBadge = linkStatusBadge;
  readonly readinessBadge = readinessBadge;

  readonly overview = toSignal(this.facade.serviceOverview$, { initialValue: null });
  readonly loading = toSignal(this.facade.serviceLoading$, { initialValue: false });
  readonly error = toSignal(this.facade.serviceError$, { initialValue: null as string | null });
  readonly pending = toSignal(this.facade.pending$, { initialValue: null });

  readonly t = {
    title: $localize`:@@featureInterconnect-tabTitle:Interconnect`,
    actions: $localize`:@@featureInterconnect-actions:Actions`,
    refresh: $localize`:@@featureInterconnect-refreshLive:Check links now`,
    retry: $localize`:@@featureInterconnect-retry:Apply again`,
    join: $localize`:@@featureInterconnect-joinNetwork:Join a network`,
    readOnly: $localize`:@@featureInterconnect-readOnlyService:Private networks are read-only for this service.`,
    nmPending: $localize`:@@featureInterconnect-nmPending:Waiting for the Network Manager: its tooling is being installed (this can take up to 20 minutes). The server joins its networks afterwards on its own.`,
    nmFailed: $localize`:@@featureInterconnect-nmFailed:The Network Manager could not be installed on this server. Retry the installation in the Network Manager tab.`,
    toolingBusy: $localize`:@@featureInterconnect-toolingBusy:Installing the Interconnect tooling. The view refreshes on its own.`,
    toolingMissing: $localize`:@@featureInterconnect-toolingMissing:The Interconnect tooling is not installed yet. It is installed when the server joins a network, or now with "Apply again".`,
    wireguardUnavailable: $localize`:@@featureInterconnect-wireguardUnavailable:WireGuard is not available on this server (kernel module). WireGuard links stay down; use GRE or VXLAN links for this server.`,
    dockerDetected: $localize`:@@featureInterconnect-dockerDetected:Docker is installed: container networks are not part of the mesh unless announced as a subnet.`,
    networks: $localize`:@@featureInterconnect-networksTitle:Networks`,
    links: $localize`:@@featureInterconnect-linksTitle:Links`,
    noMemberships: $localize`:@@featureInterconnect-noMemberships:This server is not a member of a network yet.`,
    noLinks: $localize`:@@featureInterconnect-noLinks:No links.`,
    readiness: $localize`:@@featureInterconnect-factReadiness:Network Manager`,
    tooling: $localize`:@@featureInterconnect-factTooling:Interconnect tooling`,
    installed: $localize`:@@featureInterconnect-installed:Installed`,
    notInstalled: $localize`:@@featureInterconnect-notInstalled:Not installed`,
    installing: $localize`:@@featureInterconnect-installing:Installing`,
    publicKey: $localize`:@@featureInterconnect-factPublicKey:WireGuard public key`,
    wireguard: $localize`:@@featureInterconnect-factWireguard:WireGuard`,
    available: $localize`:@@featureInterconnect-available:Available`,
    unavailable: $localize`:@@featureInterconnect-unavailable:Not available`,
    frr: $localize`:@@featureInterconnect-factFrr:Dynamic routing (FRR)`,
    lastCollected: $localize`:@@featureInterconnect-factLastCollected:Link state checked`,
    lastReconciled: $localize`:@@featureInterconnect-factLastReconciled:Configuration applied`,
    never: $localize`:@@featureInterconnect-never:Never`,
    colState: $localize`:@@featureInterconnect-colState:State`,
    colNetwork: $localize`:@@featureInterconnect-colNetwork:Network`,
    colRole: $localize`:@@featureInterconnect-colRole:Role`,
    colAddress: $localize`:@@featureInterconnect-colAddress:Overlay address`,
    colSync: $localize`:@@featureInterconnect-colSync:Configuration`,
    colError: $localize`:@@featureInterconnect-colError:Error`,
    colInterface: $localize`:@@featureInterconnect-colInterface:Interface`,
    colTransport: $localize`:@@featureInterconnect-colTransport:Transport`,
    colUnderlay: $localize`:@@featureInterconnect-colUnderlay:Underlay`,
    colEndpoints: $localize`:@@featureInterconnect-colEndpoints:Endpoints`,
    colHandshake: $localize`:@@featureInterconnect-colHandshake:Last handshake`,
    colTraffic: $localize`:@@featureInterconnect-colTraffic:Received / sent`,
    openNetwork: $localize`:@@featureInterconnect-openNetwork:Open network`,
    leave: $localize`:@@featureInterconnect-leaveNetwork:Leave network`,
    leaveText: $localize`:@@featureInterconnect-leaveNetworkText:The server leaves the network: its links are removed and the other members are updated.`,
    joinNetworkLabel: $localize`:@@featureInterconnect-joinNetworkField:Network`,
    joinRole: $localize`:@@featureInterconnect-joinRole:Role`,
    joinName: $localize`:@@featureInterconnect-joinName:Name in the network`,
    joinNameHint: $localize`:@@featureInterconnect-joinNameHint:Empty for the service name.`,
    joinCard: $localize`:@@featureInterconnect-joinCard:Membership`,
    joinNoNetworks: $localize`:@@featureInterconnect-joinNoNetworks:You have no network yet. Create one under Networks first.`,
    joinSubmit: $localize`:@@featureInterconnect-joinSubmit:Join`,
    joinHint: $localize`:@@featureInterconnect-joinHint:The server joins in the background; members, links and firewall openings are set up on their own.`,
    joined: $localize`:@@featureInterconnect-joined:The server joins the network.`,
    retried: $localize`:@@featureInterconnect-retried:The configuration is applied again in the background.`,
    left: $localize`:@@featureInterconnect-left:The server leaves the network.`,
  };

  readonly roleOptions: { value: InterconnectMemberRole; label: string }[] = (
    ['member', 'hub', 'gateway'] as const
  ).map((value) => ({ value, label: this.roleLabels[value] }));

  readonly readOnly = computed(() => !this.adminMode && (this.overview()?.readOnly ?? false));
  readonly busy = computed(() => this.pending() !== null);

  readonly membershipColumns: FpcTableColumn<InterconnectServiceMembership>[] = [
    {
      id: 'state',
      label: this.t.colState,
      type: 'state',
      state: (row) => memberStatusBadge(row.member.status),
    },
    { id: 'network', label: this.t.colNetwork, value: (row) => row.network.name, required: true },
    { id: 'role', label: this.t.colRole, value: (row) => this.roleLabels[row.member.role] ?? row.member.role },
    {
      id: 'address',
      label: this.t.colAddress,
      value: (row) => [row.member.ipv4Address, row.member.ipv6Address].filter(Boolean).join(', '),
      mono: true,
    },
    { id: 'sync', label: this.t.colSync, value: (row) => syncStatusBadge(row.member.syncStatus).label },
    { id: 'error', label: this.t.colError, value: (row) => row.member.error ?? '', priority: 3 },
  ];
  readonly membershipRowId = (row: InterconnectServiceMembership) => row.member.id;
  readonly membershipMenu = (): FpcMenuItem[] => [
    { id: 'open', label: this.t.openNetwork, icon: 'box-arrow-up-right' },
    ...(this.readOnly() ? [] : [{ id: 'leave', label: this.t.leave, icon: 'box-arrow-right', danger: true }]),
  ];

  readonly linkColumns: FpcTableColumn<InterconnectLink>[] = [
    { id: 'state', label: this.t.colState, type: 'state', state: (link) => linkStatusBadge(link.status) },
    { id: 'interface', label: this.t.colInterface, value: (link) => link.interfaceName, required: true, mono: true },
    { id: 'transport', label: this.t.colTransport, value: (link) => this.transportLabels[link.transport] },
    { id: 'underlay', label: this.t.colUnderlay, value: (link) => this.underlayLabels[link.underlay] },
    {
      id: 'endpoints',
      label: this.t.colEndpoints,
      value: (link) => `${link.endpointA ?? '-'}, ${link.endpointB ?? '-'}`,
      mono: true,
      hidden: true,
    },
    { id: 'handshake', label: this.t.colHandshake, value: (link) => link.lastHandshakeAt ?? '' },
    {
      id: 'traffic',
      label: this.t.colTraffic,
      value: (link) => `${formatBytes(link.rxBytes)} / ${formatBytes(link.txBytes)}`,
      priority: 2,
    },
  ];

  // ---- join / leave ----
  readonly joinOpen = signal(false);
  readonly joinNetworks = signal<InterconnectNetwork[]>([]);
  readonly joinLoading = signal(false);
  joinNetworkId = '';
  joinRoleValue: InterconnectMemberRole = 'member';
  joinNameValue = '';

  readonly confirmOpen = signal(false);
  private leaveTarget: InterconnectServiceMembership | null = null;

  constructor() {
    this.destroyRef.onDestroy(() => this.facade.leaveService());
    toastContributorFeedback({
      notify: this.notify,
      destroyRef: this.destroyRef,
      error$: this.facade.actionError$,
      clear: () => this.facade.dismissFeedback(),
    });
    this.facade.lastResult$.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((last) => {
      const type = last?.mutation.type;
      const text =
        type === 'addServerMember'
          ? this.t.joined
          : type === 'serviceRetry'
            ? this.t.retried
            : type === 'removeMember'
              ? this.t.left
              : null;

      if (text) {
        this.notify.success(text);
        this.facade.dismissFeedback();
      } else if (type === 'serviceRefresh') {
        this.facade.dismissFeedback();
      }
    });
  }

  ngOnInit(): void {
    this.enterIfNeeded();
  }

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['subscriptionId'] || changes['itemId'] || changes['adminMode']) {
      this.enterIfNeeded();
    }
  }

  private enterIfNeeded(): void {
    if (!this.subscriptionId || !this.itemId) return;

    const key = `${this.subscriptionId}:${this.itemId}:${this.adminMode}`;

    if (key === this.enteredKey) return;

    this.enteredKey = key;
    this.facade.enterService(this.subscriptionId, this.itemId, this.adminMode);
  }

  facts(): FpcKeyValueItem[] {
    const overview = this.overview();

    if (!overview) return [];

    return [
      { key: 'readiness', label: this.t.readiness },
      {
        key: 'tooling',
        label: this.t.tooling,
        value: overview.toolingBusy
          ? this.t.installing
          : overview.toolingInstalled
            ? this.t.installed
            : this.t.notInstalled,
      },
      {
        key: 'wireguard',
        label: this.t.wireguard,
        value: overview.wireguardAvailable ? this.t.available : this.t.unavailable,
      },
      { key: 'frr', label: this.t.frr, value: overview.frrInstalled ? this.t.installed : this.t.notInstalled },
      { key: 'publicKey', label: this.t.publicKey, value: overview.publicKey ?? '-', mono: true },
      { key: 'lastCollected', label: this.t.lastCollected },
      { key: 'lastReconciled', label: this.t.lastReconciled },
    ];
  }

  refresh(): void {
    this.facade.mutate({ type: 'serviceRefresh' }, 'service');
  }

  reload(): void {
    this.facade.reloadService();
  }

  retry(): void {
    this.facade.mutate({ type: 'serviceRetry' }, 'service');
  }

  networkLink(networkId: string): string[] {
    return [...contributorPageLink(this.adminMode ? 'admin' : 'customer', INTERCONNECT_NETWORKS_PAGE_ID), networkId];
  }

  onMembershipAction(row: InterconnectServiceMembership, action: string): void {
    if (action === 'open') {
      void this.router.navigate(this.networkLink(row.network.id));

      return;
    }

    if (action === 'leave') {
      this.leaveTarget = row;
      this.confirmOpen.set(true);
    }
  }

  confirmLeave(): void {
    const target = this.leaveTarget;

    this.confirmOpen.set(false);
    this.leaveTarget = null;

    if (target) {
      this.facade.mutate({ type: 'removeMember', networkId: target.network.id, memberId: target.member.id }, 'service');
    }
  }

  cancelLeave(): void {
    this.confirmOpen.set(false);
    this.leaveTarget = null;
  }

  openJoin(): void {
    const joined = new Set((this.overview()?.memberships ?? []).map((membership) => membership.network.id));

    this.joinNetworkId = '';
    this.joinRoleValue = 'member';
    this.joinNameValue = '';
    this.joinNetworks.set([]);
    this.joinLoading.set(true);
    this.joinOpen.set(true);
    this.api
      .listNetworks(false)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (list) => {
          const networks = list.items.filter((network) => !joined.has(network.id));

          this.joinNetworks.set(networks);
          this.joinNetworkId = networks[0]?.id ?? '';
          this.joinLoading.set(false);
        },
        error: (error) => {
          this.joinLoading.set(false);
          this.joinOpen.set(false);
          this.notify.error(normalizeInterconnectError(error));
        },
      });
  }

  submitJoin(): void {
    if (!this.joinNetworkId) return;

    this.facade.mutate(
      {
        type: 'addServerMember',
        networkId: this.joinNetworkId,
        subscriptionId: this.subscriptionId,
        itemId: this.itemId,
        role: this.joinRoleValue,
        ...(this.joinNameValue.trim() ? { name: this.joinNameValue.trim() } : {}),
      },
      'service',
    );
    this.joinOpen.set(false);
  }
}
