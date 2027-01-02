import { CommonModule } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  DestroyRef,
  inject,
  input,
  signal,
  untracked,
} from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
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
  type FpcKeyValueItem,
  FpcKeyValueListComponent,
  type FpcMenuItem,
  FpcModalComponent,
  FpcModalFooterDirective,
  FpcPanelComponent,
  FpcPanelGridComponent,
  FpcTableCellDirective,
  type FpcTableColumn,
} from '@forepath/shared/frontend/ui-components';
import { NOTIFY, toastContributorFeedback } from '@forepath/shared/frontend/util-contributor-ui';

import { IDLE_LOOKUP } from '../../constants/interconnect-lookups.constants';
import {
  linkStatusBadge,
  memberStatusBadge,
  readinessBadge,
  syncStatusBadge,
  unencryptedBadge,
} from '../../labels/interconnect-badges.labels';
import { interconnectWarningText } from '../../labels/interconnect-warnings.labels';
import { roleLabels, transportLabels, underlayLabels } from '../../labels/interconnect.labels';
import { InterconnectFacade } from '../../state/interconnect/interconnect.facade';
import { InterconnectLookupsFacade } from '../../state/interconnect-lookups/interconnect-lookups.facade';
import type {
  InterconnectLink,
  InterconnectMemberRole,
  InterconnectNetwork,
  InterconnectServiceMembership,
} from '../../types/interconnect.types';
import { formatBytes } from '../../utils/interconnect-format.utils';
import { networksPageLink } from '../../utils/interconnect-links.utils';

/**
 * The "Interconnect" tab of a service: readiness of the Network Manager and the tooling, WireGuard availability, the
 * networks this server is a member of and its links with their health. Joining a network works from here too.
 */
@Component({
  selector: 'decabill-interconnect-tab',
  imports: [
    CommonModule,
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
export class InterconnectTabComponent {
  readonly subscriptionId = input.required<string>();
  readonly itemId = input.required<string>();
  readonly adminMode = input(false);

  private readonly facade = inject(InterconnectFacade);
  private readonly lookups = inject(InterconnectLookupsFacade);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);
  private readonly notify = inject(NOTIFY);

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

  readonly warningText = interconnectWarningText;

  readonly t = {
    title: $localize`:@@interconnect-tabTitle:Interconnect`,
    actions: $localize`:@@interconnect-actions:Actions`,
    refresh: $localize`:@@interconnect-refreshLive:Check links now`,
    retry: $localize`:@@interconnect-retry:Apply again`,
    join: $localize`:@@interconnect-joinNetwork:Join a network`,
    readOnly: $localize`:@@interconnect-readOnlyService:Private networks are read-only for this service.`,
    nmPending: $localize`:@@interconnect-nmPending:Waiting for the Network add-on: its tooling is being installed (this can take up to 20 minutes). The server joins its networks afterwards on its own.`,
    nmFailed: $localize`:@@interconnect-nmFailed:The Network add-on could not be installed on this server. Retry the installation in the Network tab.`,
    toolingBusy: $localize`:@@interconnect-toolingBusy:Installing the Interconnect tooling. The view refreshes on its own.`,
    toolingMissing: $localize`:@@interconnect-toolingMissing:The Interconnect tooling is not installed yet. It is installed when the server joins a network, or now with "Apply again".`,
    wireguardUnavailable: $localize`:@@interconnect-wireguardUnavailable:WireGuard is not available on this server (kernel module). WireGuard links stay down; use GRE or VXLAN links for this server.`,
    dockerDetected: $localize`:@@interconnect-dockerDetected:Docker is installed: container networks are not part of the mesh unless announced as a subnet.`,
    networks: $localize`:@@interconnect-networksTitle:Networks`,
    links: $localize`:@@interconnect-linksTitle:Links`,
    noMemberships: $localize`:@@interconnect-noMemberships:This server is not a member of a network yet.`,
    noLinks: $localize`:@@interconnect-noLinks:No links.`,
    readiness: $localize`:@@interconnect-factReadiness:Network`,
    tooling: $localize`:@@interconnect-factTooling:Interconnect tooling`,
    installed: $localize`:@@interconnect-installed:Installed`,
    notInstalled: $localize`:@@interconnect-notInstalled:Not installed`,
    installing: $localize`:@@interconnect-installing:Installing`,
    publicKey: $localize`:@@interconnect-factPublicKey:WireGuard public key`,
    wireguard: $localize`:@@interconnect-factWireguard:WireGuard`,
    available: $localize`:@@interconnect-available:Available`,
    unavailable: $localize`:@@interconnect-unavailable:Not available`,
    frr: $localize`:@@interconnect-factFrr:Dynamic routing (FRR)`,
    lastCollected: $localize`:@@interconnect-factLastCollected:Link state checked`,
    lastReconciled: $localize`:@@interconnect-factLastReconciled:Configuration applied`,
    never: $localize`:@@interconnect-never:Never`,
    colState: $localize`:@@interconnect-colState:State`,
    colNetwork: $localize`:@@interconnect-colNetwork:Network`,
    colRole: $localize`:@@interconnect-colRole:Role`,
    colAddress: $localize`:@@interconnect-colAddress:Overlay address`,
    colSync: $localize`:@@interconnect-colSync:Configuration`,
    colError: $localize`:@@interconnect-colError:Error`,
    colInterface: $localize`:@@interconnect-colInterface:Interface`,
    colTransport: $localize`:@@interconnect-colTransport:Transport`,
    colUnderlay: $localize`:@@interconnect-colUnderlay:Underlay`,
    colEndpoints: $localize`:@@interconnect-colEndpoints:Endpoints`,
    colHandshake: $localize`:@@interconnect-colHandshake:Last handshake`,
    colTraffic: $localize`:@@interconnect-colTraffic:Received / sent`,
    openNetwork: $localize`:@@interconnect-openNetwork:Open network`,
    leave: $localize`:@@interconnect-leaveNetwork:Leave network`,
    leaveText: $localize`:@@interconnect-leaveNetworkText:The server leaves the network: its links are removed and the other members are updated.`,
    joinNetworkLabel: $localize`:@@interconnect-joinNetworkField:Network`,
    joinRole: $localize`:@@interconnect-joinRole:Role`,
    joinName: $localize`:@@interconnect-joinName:Name in the network`,
    joinNameHint: $localize`:@@interconnect-joinNameHint:Empty for the service name.`,
    joinCard: $localize`:@@interconnect-joinCard:Membership`,
    joinNoNetworks: $localize`:@@interconnect-joinNoNetworks:You have no network yet. Create one under Networks first.`,
    joinSubmit: $localize`:@@interconnect-joinSubmit:Join`,
    joinHint: $localize`:@@interconnect-joinHint:The server joins in the background; members, links and firewall openings are set up on their own.`,
    joined: $localize`:@@interconnect-joined:The server joins the network.`,
    retried: $localize`:@@interconnect-retried:The configuration is applied again in the background.`,
    left: $localize`:@@interconnect-left:The server leaves the network.`,
  };

  readonly roleOptions: { value: InterconnectMemberRole; label: string }[] = (
    ['member', 'hub', 'gateway'] as const
  ).map((value) => ({ value, label: this.roleLabels[value] }));

  readonly readOnly = computed(() => !this.adminMode() && (this.overview()?.readOnly ?? false));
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

  readonly joinOpen = signal(false);
  readonly joinNetworks = signal<InterconnectNetwork[]>([]);
  private readonly networksLookup = toSignal(this.lookups.networks$, { initialValue: IDLE_LOOKUP });
  readonly joinLoading = computed(() => this.networksLookup().loading);
  joinNetworkId = '';
  joinRoleValue: InterconnectMemberRole = 'member';
  joinNameValue = '';

  readonly confirmOpen = signal(false);
  private leaveTarget: InterconnectServiceMembership | null = null;

  constructor() {
    effect(() => {
      const [subscriptionId, itemId, adminMode] = [this.subscriptionId(), this.itemId(), this.adminMode()];

      if (subscriptionId && itemId) untracked(() => this.facade.enterService(subscriptionId, itemId, adminMode));
    });
    this.destroyRef.onDestroy(() => {
      this.facade.leaveService();
      this.lookups.clear('networks');
    });
    this.lookups.networks$
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(({ data, error }) => (error ? this.cancelJoin(error) : data && this.offerNetworks(data.items)));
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

  readonly membershipRowId = (row: InterconnectServiceMembership): string => row.member.id;
  readonly membershipMenu = (): FpcMenuItem[] => [
    { id: 'open', label: this.t.openNetwork, icon: 'box-arrow-up-right' },
    ...(this.readOnly() ? [] : [{ id: 'leave', label: this.t.leave, icon: 'box-arrow-right', danger: true }]),
  ];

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
    return [...networksPageLink(this.adminMode()), networkId];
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
    this.joinNetworkId = '';
    this.joinRoleValue = 'member';
    this.joinNameValue = '';
    this.joinNetworks.set([]);
    this.joinOpen.set(true);
    this.lookups.load({ kind: 'networks' });
  }

  submitJoin(): void {
    if (!this.joinNetworkId) return;

    this.facade.mutate(
      {
        type: 'addServerMember',
        networkId: this.joinNetworkId,
        subscriptionId: this.subscriptionId(),
        itemId: this.itemId(),
        role: this.joinRoleValue,
        ...(this.joinNameValue.trim() ? { name: this.joinNameValue.trim() } : {}),
      },
      'service',
    );
    this.joinOpen.set(false);
  }

  private offerNetworks(all: readonly InterconnectNetwork[]): void {
    const joined = new Set((this.overview()?.memberships ?? []).map((membership) => membership.network.id));
    const networks = all.filter((network) => !joined.has(network.id));

    this.joinNetworks.set(networks);
    this.joinNetworkId = networks[0]?.id ?? '';
  }

  private cancelJoin(error: string): void {
    this.joinOpen.set(false);
    this.notify.error(error);
    this.lookups.clear('networks');
  }
}
