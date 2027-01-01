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
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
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
  FpcFormCheckComponent,
  FpcFormControlComponent,
  FpcFormFieldComponent,
  FpcFormSwitchComponent,
  FpcItemCardComponent,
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
  FpcTableCellDirective,
  FpcTruncateTitleDirective,
  type FpcKeyValueItem,
  type FpcMenuItem,
  type FpcTableColumn,
} from '@forepath/shared/frontend/ui-components';

import { toastContributorFeedback } from '../../contributor-feedback';
import { NetworkBondModalComponent } from '../network-bond-modal/network-bond-modal.component';
import { NetworkIpsComponent, type NetworkIpsView } from '../network-ips/network-ips.component';
import type {
  NetworkAddress,
  NetworkBond,
  NetworkChange,
  NetworkChangeRequest,
  NetworkFamily,
  NetworkFirewallRule,
  NetworkInterface,
  NetworkListeningPort,
  NetworkManagerViewRef,
  NetworkMasquerade,
  NetworkPolicyRule,
  NetworkRoute,
  NetworkRowOwner,
  NetworkRuleAction,
  NetworkRuleProtocol,
  NetworkVlan,
} from '../network-manager.types';
import { ipsModeLabels, ipsStatusStates } from '../network-presets.labels';
import type { NetworkServiceRef } from '../network-presets.service';
import { NetworkServicePresetsComponent } from '../network-service-presets/network-service-presets.component';
import { NetworkVlanModalComponent } from '../network-vlan-modal/network-vlan-modal.component';
import { NetworkManagerFacade } from '../state/network-manager.facade';

import {
  buildEnablePortOptions,
  buildNetworkGroups,
  changeStatusTone,
  formatBytes,
  formatRuleInterfaces,
  isInterfaceUp,
  looksLikeAddress,
  looksLikePort,
  sameView,
  type EnablePortOption,
  type NetworkListLabels,
} from './network-manager-tab.utils';

/** Action waiting for confirmation (remove, disable, interface down). */
interface PendingConfirmation {
  title: string;
  message: string;
  confirmLabel: string;
  danger: boolean;
  run: () => void;
}

@Component({
  selector: 'framework-network-manager-tab',
  standalone: true,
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
    FpcFormCheckComponent,
    FpcFormControlComponent,
    FpcFormFieldComponent,
    FpcFormSwitchComponent,
    FpcItemCardComponent,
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
    FpcTableCellDirective,
    NetworkBondModalComponent,
    NetworkIpsComponent,
    NetworkServicePresetsComponent,
    NetworkVlanModalComponent,
    FpcTruncateTitleDirective,
  ],
  templateUrl: './network-manager-tab.component.html',
  changeDetection: ChangeDetectionStrategy.Eager,
  styleUrl: './network-manager-tab.component.scss',
})
export class NetworkManagerTabComponent implements OnInit, OnChanges {
  @Input({ required: true }) subscriptionId!: string;
  @Input({ required: true }) itemId!: string;
  @Input() adminMode = false;

  private readonly facade = inject(NetworkManagerFacade);
  private readonly destroyRef = inject(DestroyRef);
  private readonly notify = inject(NotifyService);
  private enteredKey = '';
  private readonly firewallPresets = viewChild(NetworkServicePresetsComponent);

  /** The service of the tab for the views that load on their own (IDS / IPS, presets). */
  readonly serviceRef = signal<NetworkServiceRef>({ subscriptionId: '', itemId: '', adminMode: false });

  readonly formatBytes = formatBytes;

  /** Mobile drawer; closed by default. Desktop always shows the list via CSS. */
  readonly sidebarOpen = signal(false);
  readonly searchQuery = signal('');
  readonly confirmation = signal<PendingConfirmation | null>(null);
  readonly confirmOpen = signal(false);

  readonly overview = toSignal(this.facade.overview$, { initialValue: null });
  readonly selected = toSignal(this.facade.selected$, { initialValue: null as NetworkManagerViewRef | null });
  readonly loading = toSignal(this.facade.loading$, { initialValue: false });
  readonly error = toSignal(this.facade.error$, { initialValue: null as string | null });
  readonly pendingChange = toSignal(this.facade.pendingChange$, { initialValue: null });
  readonly toolingRequested = toSignal(this.facade.toolingRequested$, { initialValue: false });
  readonly lastChange = toSignal(this.facade.lastChange$, { initialValue: null });
  readonly writable = toSignal(this.facade.writable$, { initialValue: false });

  // ---- labels ----
  readonly listLabels: NetworkListLabels = {
    groups: {
      firewall: $localize`:@@featureNetworkManager-groupFirewall:Firewall`,
      ips: 'IDS / IPS',
      interfaces: $localize`:@@featureNetworkManager-groupInterfaces:Interfaces`,
      routes: $localize`:@@featureNetworkManager-groupRoutes:Routes`,
      forwarding: $localize`:@@featureNetworkManager-groupForwarding:Forwarding / NAT`,
      history: $localize`:@@featureNetworkManager-groupHistory:History`,
    },
    views: {
      firewall: $localize`:@@featureNetworkManager-viewFirewall:Firewall rules`,
      ports: $localize`:@@featureNetworkManager-viewPorts:Listening ports`,
      ips: $localize`:@@featureNetworkManager-viewIps:Attack detection`,
      'ips-blocked': $localize`:@@featureNetworkManager-ipsBlocked:Blocked addresses`,
      'ips-allowlist': $localize`:@@featureNetworkManager-ipsAllowlist:Allowed addresses`,
      links: $localize`:@@featureNetworkManager-viewLinks:Bonds and VLANs`,
      routes: $localize`:@@featureNetworkManager-viewRoutes:Routing table`,
      policy: $localize`:@@featureNetworkManager-viewPolicy:Policy rules`,
      forwarding: $localize`:@@featureNetworkManager-viewForwarding:Forwarding and NAT`,
      history: $localize`:@@featureNetworkManager-viewHistory:Recent changes`,
    },
    active: $localize`:@@featureNetworkManager-active:Active`,
    inactive: $localize`:@@featureNetworkManager-inactive:Inactive`,
    noFirewall: $localize`:@@featureNetworkManager-noFirewall:No firewall active`,
    primary: $localize`:@@featureNetworkManager-primary:Primary`,
    up: $localize`:@@featureNetworkManager-up:Up`,
    down: $localize`:@@featureNetworkManager-down:Down`,
    forwardingOn: $localize`:@@featureNetworkManager-forwardingOn:Forwarding on`,
    forwardingOff: $localize`:@@featureNetworkManager-forwardingOff:Forwarding off`,
    ipsModes: ipsModeLabels(),
    ipsStatuses: ipsStatusStates(),
    pendingRollback: $localize`:@@featureNetworkManager-pendingRollback:Rollback pending`,
    decabill: $localize`:@@featureNetworkManager-originDecabill:Decabill`,
  };
  readonly searchPlaceholder = $localize`:@@featureNetworkManager-search:Search`;
  readonly refreshLabel = $localize`:@@featureNetworkManager-refresh:Refresh`;
  readonly listTitle = $localize`:@@featureNetworkManager-listTitle:Network`;
  readonly showListLabel = $localize`:@@featureNetworkManager-showList:Network`;
  readonly toolingMissingText = $localize`:@@featureNetworkManager-toolingMissing:The network tooling is not installed on this server.`;
  readonly toolingBusyText = $localize`:@@featureNetworkManager-toolingBusy:Installing the tooling. This can take a few minutes; the view refreshes on its own.`;
  readonly addRuleLabel = $localize`:@@featureNetworkManager-addRule:Add rule`;
  readonly enableFirewallLabel = $localize`:@@featureNetworkManager-enableFirewall:Enable firewall`;
  readonly disableFirewallLabel = $localize`:@@featureNetworkManager-disableFirewall:Disable firewall`;
  readonly addAddressLabel = $localize`:@@featureNetworkManager-addAddress:Add address`;
  readonly addRouteLabel = $localize`:@@featureNetworkManager-addRoute:Add route`;
  readonly addNatLabel = $localize`:@@featureNetworkManager-addNat:Add NAT rule`;
  readonly bringUpLabel = $localize`:@@featureNetworkManager-bringUp:Bring up`;
  readonly bringDownLabel = $localize`:@@featureNetworkManager-bringDown:Bring down`;
  readonly removeLabel = $localize`:@@featureNetworkManager-remove:Remove`;
  readonly actionsLabel = $localize`:@@featureNetworkManager-actionsAria:Actions`;
  readonly protectedTitle = $localize`:@@featureNetworkManager-protectedTitle:Keeps SSH or the node agent reachable`;
  readonly missingTitle = $localize`:@@featureNetworkManager-missingTitle:Not found on the server any more`;
  readonly parentUnsupportedTitle = $localize`:@@featureNetworkManager-vlanParentUnsupported:The parent interface cannot carry VLANs (Layer 3)`;
  readonly nativeTitle = $localize`:@@featureNetworkManager-nativeTitle:Configured on the server (read-only here)`;
  readonly notInEffectTitle = $localize`:@@featureNetworkManager-notInEffectTitle:Takes effect when the firewall is enabled`;
  readonly yes = $localize`:@@featureNetworkManager-yes:Yes`;
  readonly no = $localize`:@@featureNetworkManager-no:No`;
  readonly anyLabel = $localize`:@@featureNetworkManager-any:Any`;
  readonly allPortsLabel = $localize`:@@featureNetworkManager-allPorts:All`;
  readonly anyInterfaceLabel = $localize`:@@featureNetworkManager-anyInterface:Any interface`;
  readonly forwardChainLabel = $localize`:@@featureNetworkManager-chainForward:Forward`;
  readonly inputChainLabel = $localize`:@@featureNetworkManager-chainInput:Incoming`;

  /** "Managed by <module>": rows and interfaces of another add-on (e.g. Interconnect), never editable here. */
  ownedTitle(owner: NetworkRowOwner): string {
    return $localize`:@@featureNetworkManager-ownedTitle:Managed by ${owner.label}:module:`;
  }

  /** Rules of a preset are switched or detached there. */
  presetTitle(name: string): string {
    return $localize`:@@featureNetworkManager-presetRuleTitle:From the preset ${name}:preset:`;
  }

  readonly actionLabels: Record<string, string> = {
    allow: $localize`:@@featureNetworkManager-actionAllow:Allow`,
    deny: $localize`:@@featureNetworkManager-actionDeny:Deny`,
    reject: $localize`:@@featureNetworkManager-actionReject:Reject`,
    limit: $localize`:@@featureNetworkManager-actionLimit:Limit`,
  };
  readonly familyLabels: Record<string, string> = {
    ipv4: 'IPv4',
    ipv6: 'IPv6',
    both: $localize`:@@featureNetworkManager-familyBoth:IPv4 and IPv6`,
  };
  readonly statusLabels: Record<string, string> = {
    pending: $localize`:@@featureNetworkManager-statusPending:Applying`,
    applied: $localize`:@@featureNetworkManager-statusApplied:Applied`,
    rollback_pending: $localize`:@@featureNetworkManager-statusRollbackPending:Not confirmed`,
    rolled_back: $localize`:@@featureNetworkManager-statusRolledBack:Rolled back`,
    failed: $localize`:@@featureNetworkManager-statusFailed:Failed`,
  };
  readonly kindLabels: Record<string, string> = {
    'firewall.enable': $localize`:@@featureNetworkManager-kindFirewallEnable:Firewall enabled`,
    'firewall.disable': $localize`:@@featureNetworkManager-kindFirewallDisable:Firewall disabled`,
    'firewall_rule.create': $localize`:@@featureNetworkManager-kindRuleCreate:Rule added`,
    'firewall_rule.delete': $localize`:@@featureNetworkManager-kindRuleDelete:Rule removed`,
    'firewall_preset.apply': $localize`:@@featureNetworkManager-kindPresetApply:Preset applied`,
    'ips.update': $localize`:@@featureNetworkManager-kindIpsUpdate:IDS / IPS settings changed`,
    'ips.repair': $localize`:@@featureNetworkManager-kindIpsRepair:IDS / IPS restored`,
    'address.add': $localize`:@@featureNetworkManager-kindAddressAdd:Address added`,
    'address.remove': $localize`:@@featureNetworkManager-kindAddressRemove:Address removed`,
    'route.add': $localize`:@@featureNetworkManager-kindRouteAdd:Route added`,
    'route.remove': $localize`:@@featureNetworkManager-kindRouteRemove:Route removed`,
    'forwarding.set': $localize`:@@featureNetworkManager-kindForwarding:Forwarding changed`,
    'masquerade.add': $localize`:@@featureNetworkManager-kindNatAdd:NAT rule added`,
    'masquerade.remove': $localize`:@@featureNetworkManager-kindNatRemove:NAT rule removed`,
    'link.set': $localize`:@@featureNetworkManager-kindLink:Interface state changed`,
    'bond.create': $localize`:@@featureNetworkManager-kindBondCreate:Bond created`,
    'bond.update': $localize`:@@featureNetworkManager-kindBondUpdate:Bond changed`,
    'bond.delete': $localize`:@@featureNetworkManager-kindBondDelete:Bond removed`,
    'vlan.create': $localize`:@@featureNetworkManager-kindVlanCreate:VLAN created`,
    'vlan.update': $localize`:@@featureNetworkManager-kindVlanUpdate:VLAN changed`,
    'vlan.delete': $localize`:@@featureNetworkManager-kindVlanDelete:VLAN removed`,
  };
  readonly interfaceKindLabels: Record<string, string> = {
    physical: $localize`:@@featureNetworkManager-kindPhysical:Physical`,
    bond: $localize`:@@featureNetworkManager-kindBond:Bond`,
    vlan: 'VLAN',
    bridge: $localize`:@@featureNetworkManager-kindBridge:Bridge`,
    dummy: $localize`:@@featureNetworkManager-kindDummy:Dummy`,
    loopback: 'Loopback',
    wireguard: 'WireGuard',
    vxlan: 'VXLAN',
    gretap: 'GRETAP',
    ip6gretap: 'IP6GRETAP',
    gre: 'GRE',
    ip6gre: 'IP6GRE',
    ipip: 'IPIP',
    sit: 'SIT',
    tun: 'TUN',
    tap: 'TAP',
    veth: 'veth',
    macvlan: 'macvlan',
  };
  readonly systemLabel = $localize`:@@featureNetworkManager-originSystem:System`;
  readonly waitingParentTitle = $localize`:@@featureNetworkManager-waitingParent:Waiting for the parent interface`;
  readonly createBondLabel = $localize`:@@featureNetworkManager-createBond:Create bond`;
  readonly createVlanLabel = $localize`:@@featureNetworkManager-createVlan:Create VLAN`;
  readonly editLabel = $localize`:@@featureNetworkManager-edit:Edit`;

  interfaceKindLabel(kind: string | null | undefined): string {
    return kind ? (this.interfaceKindLabels[kind] ?? kind) : '-';
  }

  // ---- derived ----
  readonly groups = computed(() => buildNetworkGroups(this.overview(), this.searchQuery(), this.listLabels));
  readonly toolingMissing = computed(() => {
    const overview = this.overview();

    return !!overview && (!overview.toolingInstalled || overview.toolingBusy);
  });
  /** Open IDS / IPS view; null while another entry is open. */
  readonly ipsView = computed<NetworkIpsView | null>(() => {
    const type = this.selected()?.type;

    return type === 'ips' || type === 'ips-blocked' || type === 'ips-allowlist' ? type : null;
  });
  readonly readOnly = computed(() => this.overview()?.readOnly ?? false);
  readonly busy = computed(() => this.pendingChange() !== null);
  readonly selectedInterface = computed<NetworkInterface | null>(() => {
    const selected = this.selected();

    return selected?.type === 'interface'
      ? (this.overview()?.interfaces.find((iface) => iface.name === selected.id) ?? null)
      : null;
  });
  /** Interfaces that can carry addresses, routes and NAT (not loopback). */
  readonly interfaceNames = computed(() =>
    (this.overview()?.interfaces ?? []).filter((iface) => !iface.loopback).map((iface) => iface.name),
  );
  /** Interfaces customer rules, routes and addresses can use: detected, not loopback, not managed by another add-on. */
  readonly unownedInterfaceNames = computed(() =>
    (this.overview()?.interfaces ?? []).filter((iface) => !iface.loopback && !iface.owner).map((iface) => iface.name),
  );
  /** firewalld cannot filter by interface: the field is offered for ufw and nftables only. */
  readonly ruleInterfaceSupported = computed(() => this.overview()?.firewall.rulesBackend !== 'firewalld');
  /** Owner of the forwarding of a family (cannot be switched off here). */
  forwardingOwner(family: NetworkFamily): NetworkRowOwner | null {
    return this.overview()?.forwardingOwners?.[family] ?? null;
  }

  // ---- tables ----
  readonly ruleColumns: FpcTableColumn<NetworkFirewallRule>[] = [
    {
      id: 'state',
      label: $localize`:@@featureNetworkManager-colState:State`,
      type: 'state',
      state: (rule) =>
        rule.missing
          ? { label: this.missingTitle, tone: 'warning', icon: 'exclamation-triangle' }
          : !rule.inEffect
            ? { label: this.notInEffectTitle, tone: 'neutral', icon: 'pause-circle' }
            : rule.owner
              ? { label: this.ownedTitle(rule.owner), tone: 'info', icon: 'lock' }
              : rule.preset
                ? { label: this.presetTitle(rule.preset.name), tone: 'info', icon: 'lock' }
                : rule.protected
                  ? { label: this.protectedTitle, tone: 'info', icon: 'lock' }
                  : rule.managed
                    ? {
                        label: $localize`:@@featureNetworkManager-managedTitle:Added through Decabill`,
                        tone: 'success',
                        icon: 'check2',
                      }
                    : { label: this.nativeTitle, tone: 'neutral', icon: 'hdd-network' },
    },
    {
      id: 'action',
      label: $localize`:@@featureNetworkManager-colAction:Action`,
      value: (rule) => this.actionLabels[rule.action] ?? rule.action,
      required: true,
    },
    {
      id: 'port',
      label: $localize`:@@featureNetworkManager-colPort:Port`,
      value: (rule) =>
        rule.port
          ? `${rule.port}${rule.protocol !== 'any' ? `/${rule.protocol}` : ''}`
          : rule.protocol === 'any'
            ? this.allPortsLabel
            : rule.protocol,
      mono: true,
    },
    {
      id: 'source',
      label: $localize`:@@featureNetworkManager-colSource:Source`,
      value: (rule) => rule.source ?? this.anyLabel,
      mono: true,
    },
    {
      id: 'interface',
      label: $localize`:@@featureNetworkManager-colInterface:Interface`,
      value: (rule) => formatRuleInterfaces(rule, this.anyLabel),
      mono: true,
      priority: 2,
    },
    {
      id: 'owner',
      label: $localize`:@@featureNetworkManager-colManagedBy:Managed by`,
      value: (rule) => rule.owner?.label ?? rule.preset?.name ?? '',
      priority: 2,
    },
    {
      id: 'destination',
      label: $localize`:@@featureNetworkManager-colDestinationNetwork:Destination network`,
      value: (rule) => rule.destination ?? this.anyLabel,
      mono: true,
      hidden: true,
    },
    {
      id: 'chain',
      label: $localize`:@@featureNetworkManager-colChain:Chain`,
      value: (rule) => (rule.chain === 'forward' ? this.forwardChainLabel : this.inputChainLabel),
      hidden: true,
    },
    {
      id: 'family',
      label: $localize`:@@featureNetworkManager-colFamily:Family`,
      value: (rule) => this.familyLabels[rule.family] ?? rule.family,
      priority: 2,
    },
    {
      id: 'comment',
      label: $localize`:@@featureNetworkManager-colComment:Comment`,
      value: (rule) => rule.comment ?? '',
      priority: 3,
    },
    {
      id: 'raw',
      label: $localize`:@@featureNetworkManager-colRaw:Native rule`,
      value: (rule) => rule.raw,
      mono: true,
      hidden: true,
    },
  ];
  readonly presetSwitchesLabel = $localize`:@@featureNetworkManager-presetSwitches:Rules on this server`;
  readonly ruleMenu = (rule: NetworkFirewallRule): FpcMenuItem[] =>
    rule.preset
      ? [{ id: 'preset', label: this.presetSwitchesLabel, icon: 'toggles' }]
      : this.writable() && rule.managed && !rule.protected && !rule.owner
        ? [{ id: 'delete', label: this.removeLabel, icon: 'trash', danger: true }]
        : [];

  readonly portColumns: FpcTableColumn<NetworkListeningPort>[] = [
    {
      id: 'port',
      label: $localize`:@@featureNetworkManager-colPort:Port`,
      value: (port) => port.port,
      required: true,
      mono: true,
    },
    { id: 'protocol', label: $localize`:@@featureNetworkManager-colProtocol:Protocol`, value: (port) => port.protocol },
    {
      id: 'address',
      label: $localize`:@@featureNetworkManager-colAddress:Address`,
      value: (port) => port.address,
      mono: true,
    },
    {
      id: 'process',
      label: $localize`:@@featureNetworkManager-colProcess:Process`,
      value: (port) => port.process ?? '-',
    },
    {
      id: 'public',
      label: $localize`:@@featureNetworkManager-colPublic:Reachable from outside`,
      value: (port) => (port.public ? this.yes : this.no),
    },
  ];
  readonly portRowId = (port: NetworkListeningPort) => `${port.protocol}/${port.address}/${port.port}`;

  readonly addressColumns: FpcTableColumn<NetworkAddress>[] = [
    {
      id: 'address',
      label: $localize`:@@featureNetworkManager-colAddress:Address`,
      value: (address) => `${address.address}/${address.prefixLength}`,
      required: true,
      mono: true,
    },
    {
      id: 'family',
      label: $localize`:@@featureNetworkManager-colFamily:Family`,
      value: (address) => this.familyLabels[address.family],
    },
    { id: 'scope', label: $localize`:@@featureNetworkManager-colScope:Scope`, value: (address) => address.scope },
    {
      id: 'origin',
      label: $localize`:@@featureNetworkManager-colOrigin:Origin`,
      value: (address) =>
        address.owner
          ? address.owner.label
          : address.managed
            ? $localize`:@@featureNetworkManager-originDecabill:Decabill`
            : address.dynamic
              ? $localize`:@@featureNetworkManager-originDhcp:DHCP / SLAAC`
              : $localize`:@@featureNetworkManager-originServer:Server`,
    },
  ];
  readonly addressRowId = (address: NetworkAddress) => `${address.address}/${address.prefixLength}`;
  readonly addressMenu = (address: NetworkAddress): FpcMenuItem[] =>
    this.writable() && address.managed && address.entryId && !address.owner
      ? [{ id: 'delete', label: this.removeLabel, icon: 'trash', danger: true }]
      : [];

  readonly routeColumns: FpcTableColumn<NetworkRoute>[] = [
    {
      id: 'destination',
      label: $localize`:@@featureNetworkManager-colDestination:Destination`,
      value: (route) => route.destination,
      required: true,
      mono: true,
    },
    {
      id: 'gateway',
      label: $localize`:@@featureNetworkManager-colGateway:Gateway`,
      value: (route) => route.gateway ?? '-',
      mono: true,
    },
    {
      id: 'device',
      label: $localize`:@@featureNetworkManager-colInterface:Interface`,
      value: (route) => route.device ?? '-',
    },
    {
      id: 'metric',
      label: $localize`:@@featureNetworkManager-colMetric:Metric`,
      value: (route) => route.metric ?? '-',
    },
    {
      id: 'family',
      label: $localize`:@@featureNetworkManager-colFamily:Family`,
      value: (route) => this.familyLabels[route.family],
      priority: 2,
    },
    {
      id: 'origin',
      label: $localize`:@@featureNetworkManager-colOrigin:Origin`,
      value: (route) => this.routeOrigin(route),
      priority: 2,
    },
  ];
  routeOrigin(route: NetworkRoute): string {
    if (route.owner) return route.owner.label;

    return route.managed ? $localize`:@@featureNetworkManager-originDecabill:Decabill` : (route.protocol ?? '-');
  }

  readonly routeRowId = (route: NetworkRoute) =>
    `${route.family}/${route.destination}/${route.gateway}/${route.device}/${route.metric}`;
  readonly routeMenu = (route: NetworkRoute): FpcMenuItem[] =>
    this.writable() && route.managed && route.entryId && !route.owner
      ? [{ id: 'delete', label: this.removeLabel, icon: 'trash', danger: true }]
      : [];

  readonly policyColumns: FpcTableColumn<NetworkPolicyRule>[] = [
    {
      id: 'priority',
      label: $localize`:@@featureNetworkManager-colPriority:Priority`,
      value: (rule) => rule.priority ?? '-',
      required: true,
    },
    {
      id: 'selector',
      label: $localize`:@@featureNetworkManager-colSelector:Selector`,
      value: (rule) => rule.selector,
      mono: true,
    },
    { id: 'table', label: $localize`:@@featureNetworkManager-colTable:Table`, value: (rule) => rule.table },
    {
      id: 'family',
      label: $localize`:@@featureNetworkManager-colFamily:Family`,
      value: (rule) => this.familyLabels[rule.family],
    },
  ];
  readonly policyRowId = (rule: NetworkPolicyRule) => `${rule.family}/${rule.priority}/${rule.selector}/${rule.table}`;

  readonly natColumns: FpcTableColumn<NetworkMasquerade>[] = [
    {
      id: 'source',
      label: $localize`:@@featureNetworkManager-colSourceNetwork:Source network`,
      value: (nat) => nat.source,
      required: true,
      mono: true,
    },
    {
      id: 'interface',
      label: $localize`:@@featureNetworkManager-colEgress:Outgoing interface`,
      value: (nat) => nat.interface,
    },
    {
      id: 'family',
      label: $localize`:@@featureNetworkManager-colFamily:Family`,
      value: (nat) => this.familyLabels[nat.family],
    },
    {
      id: 'owner',
      label: $localize`:@@featureNetworkManager-colManagedBy:Managed by`,
      value: (nat) => nat.owner?.label ?? '',
      priority: 2,
    },
  ];
  readonly natMenu = (nat: NetworkMasquerade): FpcMenuItem[] =>
    this.writable() && !nat.owner ? [{ id: 'delete', label: this.removeLabel, icon: 'trash', danger: true }] : [];

  readonly bondColumns: FpcTableColumn<NetworkBond>[] = [
    {
      id: 'state',
      label: $localize`:@@featureNetworkManager-colState:State`,
      type: 'state',
      state: (bond) =>
        bond.status === 'missing'
          ? { label: this.missingTitle, tone: 'warning', icon: 'exclamation-triangle' }
          : bond.origin === 'decabill'
            ? { label: this.listLabels.decabill, tone: 'success', icon: 'check2' }
            : { label: this.systemLabel, tone: 'neutral', icon: 'lock' },
    },
    {
      id: 'name',
      label: $localize`:@@featureNetworkManager-colName:Name`,
      value: (bond) => bond.name,
      required: true,
      mono: true,
    },
    { id: 'mode', label: $localize`:@@featureNetworkManager-colMode:Mode`, value: (bond) => bond.mode ?? '-' },
    {
      id: 'members',
      label: $localize`:@@featureNetworkManager-bondMembers:Members`,
      value: (bond) => bond.members.join(', ') || '-',
      mono: true,
    },
    {
      id: 'origin',
      label: $localize`:@@featureNetworkManager-colOrigin:Origin`,
      value: (bond) => (bond.origin === 'decabill' ? this.listLabels.decabill : this.systemLabel),
      priority: 2,
    },
    { id: 'mtu', label: 'MTU', value: (bond) => bond.mtu ?? '-', priority: 3 },
  ];
  readonly bondRowId = (bond: NetworkBond) => bond.name;
  readonly bondMenu = (bond: NetworkBond): FpcMenuItem[] =>
    this.writable() && bond.origin === 'decabill' && bond.entryId
      ? [
          { id: 'edit', label: this.editLabel, icon: 'pencil' },
          { id: 'delete', label: this.removeLabel, icon: 'trash', danger: true },
        ]
      : [];

  readonly vlanColumns: FpcTableColumn<NetworkVlan>[] = [
    {
      id: 'state',
      label: $localize`:@@featureNetworkManager-colState:State`,
      type: 'state',
      state: (vlan) =>
        vlan.status === 'waiting_parent'
          ? { label: this.waitingParentTitle, tone: 'info', icon: 'hourglass-split' }
          : vlan.status === 'parent_unsupported'
            ? { label: this.parentUnsupportedTitle, tone: 'warning', icon: 'exclamation-triangle' }
            : vlan.status === 'missing'
              ? { label: this.missingTitle, tone: 'warning', icon: 'exclamation-triangle' }
              : vlan.origin === 'decabill'
                ? { label: this.listLabels.decabill, tone: 'success', icon: 'check2' }
                : { label: this.systemLabel, tone: 'neutral', icon: 'lock' },
    },
    {
      id: 'name',
      label: $localize`:@@featureNetworkManager-colName:Name`,
      value: (vlan) => vlan.name,
      required: true,
      mono: true,
    },
    {
      id: 'parent',
      label: $localize`:@@featureNetworkManager-colParent:Parent interface`,
      value: (vlan) => vlan.parent ?? '-',
      mono: true,
    },
    {
      id: 'vlanId',
      label: $localize`:@@featureNetworkManager-colVlanId:VLAN ID`,
      value: (vlan) => vlan.vlanId ?? '-',
    },
    {
      id: 'origin',
      label: $localize`:@@featureNetworkManager-colOrigin:Origin`,
      value: (vlan) => (vlan.origin === 'decabill' ? this.listLabels.decabill : this.systemLabel),
      priority: 2,
    },
    { id: 'mtu', label: 'MTU', value: (vlan) => vlan.mtu ?? '-', priority: 3 },
  ];
  readonly vlanRowId = (vlan: NetworkVlan) => vlan.name;
  readonly vlanMenu = (vlan: NetworkVlan): FpcMenuItem[] =>
    this.writable() && vlan.origin === 'decabill' && vlan.entryId
      ? [
          { id: 'edit', label: this.editLabel, icon: 'pencil' },
          { id: 'delete', label: this.removeLabel, icon: 'trash', danger: true },
        ]
      : [];

  readonly changeColumns: FpcTableColumn<NetworkChange>[] = [
    {
      id: 'state',
      label: $localize`:@@featureNetworkManager-colState:State`,
      type: 'state',
      state: (change) => ({
        label: this.statusLabels[change.status] ?? change.status,
        tone: changeStatusTone(change.status),
      }),
    },
    {
      id: 'kind',
      label: $localize`:@@featureNetworkManager-colChange:Change`,
      value: (change) => this.kindLabels[change.kind] ?? change.kind,
      required: true,
    },
    {
      id: 'status',
      label: $localize`:@@featureNetworkManager-colStatus:Status`,
      value: (change) => this.statusLabels[change.status] ?? change.status,
    },
    { id: 'createdAt', label: $localize`:@@featureNetworkManager-colDate:Date`, value: (change) => change.createdAt },
    {
      id: 'error',
      label: $localize`:@@featureNetworkManager-colError:Error`,
      value: (change) => change.error ?? '',
      priority: 2,
    },
  ];

  // ---- modals ----
  readonly ruleOpen = signal(false);
  ruleAction: NetworkRuleAction = 'allow';
  ruleProtocol: NetworkRuleProtocol = 'tcp';
  rulePort = '';
  ruleSource = '';
  ruleFamily: NetworkFamily | 'both' = 'both';
  ruleComment = '';
  ruleInterface = '';
  ruleDestination = '';

  readonly enableOpen = signal(false);
  readonly enableOptions = signal<EnablePortOption[]>([]);

  readonly addressOpen = signal(false);
  addressInterface = '';
  addressValue = '';

  readonly routeOpen = signal(false);
  routeDestination = '';
  routeGateway = '';
  routeInterface = '';
  routeMetric = '';

  readonly bondOpen = signal(false);
  readonly bondEditing = signal<NetworkBond | null>(null);
  readonly vlanOpen = signal(false);
  readonly vlanEditing = signal<NetworkVlan | null>(null);

  readonly natOpen = signal(false);
  natInterface = '';
  natSource = '';

  readonly actionOptions = [
    { value: 'allow', label: this.actionLabels['allow'] },
    { value: 'deny', label: this.actionLabels['deny'] },
    { value: 'reject', label: this.actionLabels['reject'] },
  ];
  readonly protocolOptions = [
    { value: 'tcp', label: 'TCP' },
    { value: 'udp', label: 'UDP' },
    { value: 'icmp', label: 'ICMP' },
    { value: 'gre', label: 'GRE' },
    { value: 'esp', label: 'ESP (IPsec)' },
    { value: 'any', label: $localize`:@@featureNetworkManager-protocolAny:Any protocol` },
  ];
  readonly familyOptions = [
    { value: 'both', label: this.familyLabels['both'] },
    { value: 'ipv4', label: 'IPv4' },
    { value: 'ipv6', label: 'IPv6' },
  ];

  constructor() {
    this.destroyRef.onDestroy(() => this.facade.clear());
    // Failed changes / tooling requests and finished changes are toasts; a pending rollback stays inline (state).
    toastContributorFeedback({
      notify: this.notify,
      destroyRef: this.destroyRef,
      error$: this.facade.actionError$,
      clear: () => this.facade.dismissNotice(),
    });
    this.facade.lastChange$.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((change) => {
      if (change?.status === 'applied') {
        this.notify.success($localize`:@@featureNetworkManager-changeApplied:The change was applied.`);
        this.facade.dismissNotice();
      } else if (change?.status === 'rolled_back') {
        this.notify.error(
          $localize`:@@featureNetworkManager-noticeRolledBack:The server could not be reached after the change, so it restored the previous state.`,
        );
        this.facade.dismissNotice();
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
    this.serviceRef.set({
      subscriptionId: this.subscriptionId,
      itemId: this.itemId,
      adminMode: this.adminMode,
    });
    this.facade.enter(this.subscriptionId, this.itemId, this.adminMode);
  }

  // ---- list ----

  isActive(ref: NetworkManagerViewRef): boolean {
    return sameView(this.selected(), ref);
  }

  open(ref: NetworkManagerViewRef): void {
    this.facade.select(ref);
    this.sidebarOpen.set(false);
  }

  toggleSidebar(): void {
    this.sidebarOpen.update((open) => !open);
  }

  closeSidebar(): void {
    this.sidebarOpen.set(false);
  }

  refresh(): void {
    this.facade.refresh();
  }

  dismissNotice(): void {
    this.facade.dismissNotice();
  }

  installTooling(): void {
    this.facade.installTooling();
  }

  // ---- facts ----

  firewallFacts(): FpcKeyValueItem[] {
    const overview = this.overview();

    if (!overview) return [];

    return [
      {
        key: 'activeFirewall',
        label: $localize`:@@featureNetworkManager-factActiveFirewall:Active firewall`,
        value: overview.firewall.active ?? this.listLabels.noFirewall,
      },
      {
        key: 'defaultPolicy',
        label: $localize`:@@featureNetworkManager-factDefaultPolicy:Incoming default`,
        value: overview.firewall.defaultIncomingPolicy ?? '-',
      },
      {
        key: 'installed',
        label: $localize`:@@featureNetworkManager-factInstalled:Installed firewalls`,
        value:
          overview.firewall.backends
            .map((backend) => (backend.detail ? `${backend.name} (${backend.detail})` : backend.name))
            .join(', ') || '-',
      },
      {
        key: 'protectedPorts',
        label: $localize`:@@featureNetworkManager-factProtectedPorts:Protected ports`,
        value: overview.protectedPorts.join(', '),
      },
      {
        key: 'networkStack',
        label: $localize`:@@featureNetworkManager-factNetworkStack:Network configuration`,
        value: overview.networkStack.join(', ') || '-',
      },
      { key: 'os', label: $localize`:@@featureNetworkManager-factOs:Operating system`, value: overview.os ?? '-' },
    ];
  }

  interfaceFacts(iface: NetworkInterface): FpcKeyValueItem[] {
    return [
      {
        key: 'kind',
        label: $localize`:@@featureNetworkManager-factKind:Type`,
        value: iface.vlanId
          ? `${this.interfaceKindLabel(iface.kind)} ${iface.vlanId} (${iface.parent ?? '-'})`
          : this.interfaceKindLabel(iface.kind),
      },
      {
        key: 'origin',
        label: $localize`:@@featureNetworkManager-colOrigin:Origin`,
        value: iface.owner
          ? iface.owner.label
          : iface.origin === 'decabill'
            ? this.listLabels.decabill
            : this.systemLabel,
      },
      ...(iface.master
        ? [{ key: 'master', label: $localize`:@@featureNetworkManager-factMaster:Member of`, value: iface.master }]
        : []),
      {
        key: 'state',
        label: $localize`:@@featureNetworkManager-factState:State`,
        value: isInterfaceUp(iface) ? this.listLabels.up : this.listLabels.down,
      },
      {
        key: 'mac',
        label: $localize`:@@featureNetworkManager-factMac:MAC address`,
        value: iface.mac ?? '-',
        mono: true,
      },
      { key: 'mtu', label: 'MTU', value: iface.mtu !== null ? String(iface.mtu) : '-' },
      {
        key: 'primary',
        label: $localize`:@@featureNetworkManager-factPrimary:Primary interface`,
        value: iface.primary ? this.yes : this.no,
      },
      {
        key: 'received',
        label: $localize`:@@featureNetworkManager-factReceived:Received`,
        value: `${formatBytes(iface.rxBytes)} (${iface.rxPackets ?? 0})`,
      },
      {
        key: 'sent',
        label: $localize`:@@featureNetworkManager-factSent:Sent`,
        value: `${formatBytes(iface.txBytes)} (${iface.txPackets ?? 0})`,
      },
    ];
  }

  // ---- firewall ----

  openAddRule(): void {
    this.ruleAction = 'allow';
    this.ruleProtocol = 'tcp';
    this.rulePort = '';
    this.ruleSource = '';
    this.ruleFamily = 'both';
    this.ruleComment = '';
    this.ruleInterface = '';
    this.ruleDestination = '';
    this.ruleOpen.set(true);
  }

  ruleValid(): boolean {
    const portAllowed = this.ruleProtocol === 'tcp' || this.ruleProtocol === 'udp';

    return (
      looksLikePort(this.rulePort) &&
      (portAllowed || !this.rulePort.trim()) &&
      (!this.ruleSource.trim() || looksLikeAddress(this.ruleSource)) &&
      (!this.ruleDestination.trim() || looksLikeAddress(this.ruleDestination)) &&
      (!this.ruleInterface || this.unownedInterfaceNames().includes(this.ruleInterface)) &&
      this.ruleComment.length <= 64
    );
  }

  submitRule(): void {
    if (!this.ruleValid()) return;

    const portAllowed = this.ruleProtocol === 'tcp' || this.ruleProtocol === 'udp';

    this.apply({
      type: 'createRule',
      rule: {
        action: this.ruleAction,
        protocol: this.ruleProtocol,
        ...(portAllowed && this.rulePort.trim() ? { port: this.rulePort.trim() } : {}),
        ...(this.ruleSource.trim() || this.ruleDestination.trim() ? {} : { family: this.ruleFamily }),
        ...(this.ruleSource.trim() ? { source: this.ruleSource.trim() } : {}),
        ...(this.ruleDestination.trim() ? { destination: this.ruleDestination.trim() } : {}),
        ...(this.ruleInterface && this.ruleInterfaceSupported() ? { inInterface: this.ruleInterface } : {}),
        ...(this.ruleComment.trim() ? { comment: this.ruleComment.trim() } : {}),
      },
    });
    this.ruleOpen.set(false);
  }

  onRuleAction(rule: NetworkFirewallRule, action: string): void {
    if (action === 'preset' && rule.preset) this.firewallPresets()?.openSwitches(rule.preset.assignmentId);

    if (action !== 'delete') return;

    this.ask({
      title: $localize`:@@featureNetworkManager-removeRuleTitle:Remove firewall rule`,
      message: $localize`:@@featureNetworkManager-removeRuleText:The rule is removed from the server. The change is rolled back automatically if the server cannot be reached afterwards.`,
      confirmLabel: this.removeLabel,
      danger: true,
      run: () => this.apply({ type: 'deleteRule', ruleId: rule.id }),
    });
  }

  openEnableFirewall(): void {
    const overview = this.overview();

    if (!overview) return;

    this.enableOptions.set(buildEnablePortOptions(overview));
    this.enableOpen.set(true);
  }

  toggleEnableOption(option: EnablePortOption, checked: boolean): void {
    if (option.locked) return;

    this.enableOptions.update((options) =>
      options.map((candidate) => (candidate === option ? { ...candidate, checked } : candidate)),
    );
  }

  submitEnableFirewall(): void {
    this.apply({
      type: 'enableFirewall',
      ports: this.enableOptions()
        .filter((option) => option.checked && !option.locked)
        .map((option) => ({ port: option.port, protocol: option.protocol })),
    });
    this.enableOpen.set(false);
  }

  disableFirewall(): void {
    this.ask({
      title: this.disableFirewallLabel,
      message: $localize`:@@featureNetworkManager-disableFirewallText:Incoming traffic is no longer filtered. The rules stay and apply again when the firewall is enabled.`,
      confirmLabel: this.disableFirewallLabel,
      danger: true,
      run: () => this.apply({ type: 'disableFirewall' }),
    });
  }

  // ---- interfaces ----

  openAddAddress(iface: NetworkInterface): void {
    this.addressInterface = iface.name;
    this.addressValue = '';
    this.addressOpen.set(true);
  }

  submitAddress(): void {
    if (!looksLikeAddress(this.addressValue)) return;

    this.apply({ type: 'addAddress', interface: this.addressInterface, address: this.addressValue.trim() });
    this.addressOpen.set(false);
  }

  onAddressAction(address: NetworkAddress, action: string): void {
    if (action !== 'delete' || !address.entryId) return;

    const entryId = address.entryId;

    this.ask({
      title: $localize`:@@featureNetworkManager-removeAddressTitle:Remove address`,
      message: $localize`:@@featureNetworkManager-removeAddressText:The address is removed from the interface and is not restored after a reboot.`,
      confirmLabel: this.removeLabel,
      danger: true,
      run: () => this.apply({ type: 'removeAddress', entryId }),
    });
  }

  setLinkState(iface: NetworkInterface, state: 'up' | 'down'): void {
    if (state === 'up') {
      this.apply({ type: 'setLinkState', interface: iface.name, state });

      return;
    }

    this.ask({
      title: this.bringDownLabel,
      message: $localize`:@@featureNetworkManager-bringDownText:Traffic over this interface stops until it is brought up again or the server restarts.`,
      confirmLabel: this.bringDownLabel,
      danger: true,
      run: () => this.apply({ type: 'setLinkState', interface: iface.name, state }),
    });
  }

  // ---- bonds and VLANs ----

  openCreateBond(): void {
    this.bondEditing.set(null);
    this.bondOpen.set(true);
  }

  onBondAction(bond: NetworkBond, action: string): void {
    if (!bond.entryId || bond.origin !== 'decabill') return;

    const entryId = bond.entryId;

    if (action === 'edit') {
      this.bondEditing.set(bond);
      this.bondOpen.set(true);

      return;
    }

    if (action !== 'delete') return;

    this.ask({
      title: $localize`:@@featureNetworkManager-removeBondTitle:Remove bond`,
      message: $localize`:@@featureNetworkManager-removeBondText:The bond is removed and its members are released. Addresses, routes and VLANs on the bond must be removed first.`,
      confirmLabel: this.removeLabel,
      danger: true,
      run: () => this.apply({ type: 'deleteBond', entryId }),
    });
  }

  openCreateVlan(): void {
    this.vlanEditing.set(null);
    this.vlanOpen.set(true);
  }

  onVlanAction(vlan: NetworkVlan, action: string): void {
    if (!vlan.entryId || vlan.origin !== 'decabill') return;

    const entryId = vlan.entryId;

    if (action === 'edit') {
      this.vlanEditing.set(vlan);
      this.vlanOpen.set(true);

      return;
    }

    if (action !== 'delete') return;

    this.ask({
      title: $localize`:@@featureNetworkManager-removeVlanTitle:Remove VLAN`,
      message: $localize`:@@featureNetworkManager-removeVlanText:The VLAN is removed from its parent interface. Addresses and routes on the VLAN must be removed first.`,
      confirmLabel: this.removeLabel,
      danger: true,
      run: () => this.apply({ type: 'deleteVlan', entryId }),
    });
  }

  submitLinkChange(change: NetworkChangeRequest): void {
    this.apply(change);
  }

  // ---- routes ----

  openAddRoute(): void {
    this.routeDestination = '';
    this.routeGateway = '';
    this.routeInterface = '';
    this.routeMetric = '';
    this.routeOpen.set(true);
  }

  routeValid(): boolean {
    return (
      looksLikeAddress(this.routeDestination) &&
      (!!this.routeGateway.trim() || !!this.routeInterface) &&
      (!this.routeGateway.trim() || looksLikeAddress(this.routeGateway)) &&
      (!this.routeMetric.trim() || /^\d{1,10}$/.test(this.routeMetric.trim()))
    );
  }

  submitRoute(): void {
    if (!this.routeValid()) return;

    this.apply({
      type: 'addRoute',
      route: {
        destination: this.routeDestination.trim(),
        ...(this.routeGateway.trim() ? { gateway: this.routeGateway.trim() } : {}),
        ...(this.routeInterface ? { interface: this.routeInterface } : {}),
        ...(this.routeMetric.trim() ? { metric: Number(this.routeMetric.trim()) } : {}),
      },
    });
    this.routeOpen.set(false);
  }

  onRouteAction(route: NetworkRoute, action: string): void {
    if (action !== 'delete' || !route.entryId) return;

    const entryId = route.entryId;

    this.ask({
      title: $localize`:@@featureNetworkManager-removeRouteTitle:Remove route`,
      message: $localize`:@@featureNetworkManager-removeRouteText:The route is removed from the routing table and is not restored after a reboot.`,
      confirmLabel: this.removeLabel,
      danger: true,
      run: () => this.apply({ type: 'removeRoute', entryId }),
    });
  }

  // ---- forwarding / NAT ----

  setForwarding(family: NetworkFamily, enabled: boolean): void {
    this.apply({ type: 'setForwarding', family, enabled });
  }

  openAddNat(): void {
    this.natInterface = this.overview()?.primaryInterface ?? this.interfaceNames()[0] ?? '';
    this.natSource = '';
    this.natOpen.set(true);
  }

  submitNat(): void {
    if (!this.natInterface || !looksLikeAddress(this.natSource)) return;

    this.apply({ type: 'addMasquerade', interface: this.natInterface, source: this.natSource.trim() });
    this.natOpen.set(false);
  }

  onNatAction(nat: NetworkMasquerade, action: string): void {
    if (action !== 'delete') return;

    this.ask({
      title: $localize`:@@featureNetworkManager-removeNatTitle:Remove NAT rule`,
      message: $localize`:@@featureNetworkManager-removeNatText:Hosts of this network can no longer reach other networks through this server.`,
      confirmLabel: this.removeLabel,
      danger: true,
      run: () => this.apply({ type: 'removeMasquerade', entryId: nat.id }),
    });
  }

  // ---- confirmations ----

  confirm(): void {
    const pending = this.confirmation();

    this.confirmOpen.set(false);
    this.confirmation.set(null);
    pending?.run();
  }

  cancelConfirmation(): void {
    this.confirmOpen.set(false);
    this.confirmation.set(null);
  }

  private ask(confirmation: PendingConfirmation): void {
    this.confirmation.set(confirmation);
    this.confirmOpen.set(true);
  }

  private apply(change: NetworkChangeRequest): void {
    this.facade.apply(change);
  }
}
