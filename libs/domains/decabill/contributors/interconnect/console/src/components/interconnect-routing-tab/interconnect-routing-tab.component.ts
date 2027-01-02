import { CommonModule } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import {
  FpcAlertComponent,
  FpcButtonComponent,
  FpcButtonGroupComponent,
  FpcConfirmDialogComponent,
  FpcDataTableComponent,
  FpcEmptyStateComponent,
  FpcFormControlComponent,
  FpcFormFieldComponent,
  FpcFormSwitchComponent,
  FpcItemCardComponent,
  type FpcKeyValueItem,
  FpcKeyValueListComponent,
  type FpcMenuItem,
  FpcModalComponent,
  FpcModalFooterDirective,
  FpcPanelComponent,
  FpcPanelGridComponent,
  type FpcTableColumn,
} from '@forepath/shared/frontend/ui-components';

import {
  INTERCONNECT_MAX_BGP_PASSWORD_LENGTH,
  OSPF_AREA_PATTERN,
  PEER_ASN_MAX,
  TEXT_PATTERN,
} from '../../constants/interconnect-limits.constants';
import { modeLabels } from '../../labels/interconnect.labels';
import { InterconnectFacade } from '../../state/interconnect/interconnect.facade';
import type {
  InterconnectBgpPeer,
  InterconnectNetworkDetail,
  InterconnectNetworkMode,
} from '../../types/interconnect.types';
import { looksLikeAddress } from '../../utils/interconnect-inputs.utils';
import { gatewayMembers, memberNames } from '../../utils/interconnect-members.utils';

/** Routing of a network: static routes, or OSPF between the members plus BGP to external neighbors of gateways. */
@Component({
  // Flex child of the tab body: the table fills the tab, so its empty state centres vertically.
  host: { class: 'd-flex flex-column flex-grow-1 min-h-0' },
  selector: 'decabill-interconnect-routing-tab',
  imports: [
    CommonModule,
    FormsModule,
    FpcAlertComponent,
    FpcButtonComponent,
    FpcButtonGroupComponent,
    FpcConfirmDialogComponent,
    FpcDataTableComponent,
    FpcEmptyStateComponent,
    FpcFormControlComponent,
    FpcFormFieldComponent,
    FpcFormSwitchComponent,
    FpcItemCardComponent,
    FpcKeyValueListComponent,
    FpcModalComponent,
    FpcModalFooterDirective,
    FpcPanelComponent,
    FpcPanelGridComponent,
  ],
  templateUrl: './interconnect-routing-tab.component.html',
  changeDetection: ChangeDetectionStrategy.Eager,
})
export class InterconnectRoutingTabComponent {
  private readonly facade = inject(InterconnectFacade);

  readonly detail = input.required<InterconnectNetworkDetail>();
  readonly writable = input(false);

  readonly sections = toSignal(this.facade.sections$, { initialValue: null });
  readonly sectionLoading = toSignal(this.facade.sectionLoading$, { initialValue: null });
  readonly sectionErrors = toSignal(this.facade.sectionErrors$, { initialValue: {} });
  readonly pending = toSignal(this.facade.pending$, { initialValue: null });
  readonly modeLabels = modeLabels();
  readonly maxPassword = INTERCONNECT_MAX_BGP_PASSWORD_LENGTH;

  readonly t = {
    title: $localize`:@@interconnect-tabRouting:Routing`,
    actions: $localize`:@@interconnect-actions:Actions`,
    edit: $localize`:@@interconnect-editRouting:Change routing`,
    mode: $localize`:@@interconnect-colMode:Routing`,
    asn: $localize`:@@interconnect-asn:AS number`,
    ospfArea: $localize`:@@interconnect-ospfArea:OSPF area`,
    ospfAreaHint: $localize`:@@interconnect-ospfAreaHint:A number or dotted notation (0.0.0.0 is the backbone).`,
    bfd: $localize`:@@interconnect-bfd:BFD (fast failure detection)`,
    on: $localize`:@@interconnect-on:On`,
    off: $localize`:@@interconnect-off:Off`,
    assigned: $localize`:@@interconnect-asnAssigned:Assigned with dynamic routing`,
    dynamicDisabled: $localize`:@@interconnect-dynamicDisabled:Dynamic routing is not available on this platform.`,
    dynamicHint: $localize`:@@interconnect-dynamicHint:Dynamic routing installs FRR on the members (OSPF between them, BGP to neighbors of gateways). Servers with their own FRR configuration refuse it.`,
    routingCard: $localize`:@@interconnect-routingCard:Routing`,
    peers: $localize`:@@interconnect-bgpPeers:BGP neighbors`,
    peersStatic: $localize`:@@interconnect-bgpPeersStatic:BGP neighbors need dynamic routing.`,
    noPeers: $localize`:@@interconnect-noBgpPeers:No BGP neighbors.`,
    addPeer: $localize`:@@interconnect-addBgpPeer:Add BGP neighbor`,
    editPeer: $localize`:@@interconnect-editBgpPeer:Edit BGP neighbor`,
    removePeer: $localize`:@@interconnect-removeBgpPeer:Remove BGP neighbor`,
    removePeerText: $localize`:@@interconnect-removeBgpPeerText:The gateway ends the BGP session with this neighbor.`,
    colGateway: $localize`:@@interconnect-colGateway:Gateway`,
    colPeerAddress: $localize`:@@interconnect-peerAddress:Neighbor address`,
    colPeerAsn: $localize`:@@interconnect-peerAsn:Neighbor AS`,
    colPassword: $localize`:@@interconnect-colPassword:Password`,
    colDescription: $localize`:@@interconnect-description:Description`,
    passwordSet: $localize`:@@interconnect-passwordSet:Set`,
    passwordNone: $localize`:@@interconnect-passwordNone:None`,
    password: $localize`:@@interconnect-bgpPassword:Password (optional)`,
    passwordHint: $localize`:@@interconnect-bgpPasswordHint:Sent once to the gateway, not stored by Decabill. Empty keeps the current one.`,
    clearPassword: $localize`:@@interconnect-clearBgpPassword:Remove the password`,
    peerCard: $localize`:@@interconnect-bgpPeerCard:Neighbor`,
    noGateway: $localize`:@@interconnect-noGatewayBgp:BGP neighbors connect to gateways: give a server the role gateway first.`,
    save: $localize`:@@interconnect-save:Save`,
    add: $localize`:@@interconnect-add:Add`,
  };

  readonly routing = computed(() => this.sections()?.routing ?? null);
  readonly loading = computed(() => !!this.sectionLoading()?.routing && !this.routing());
  readonly error = computed(() => (this.sectionErrors() as Record<string, string | undefined>)['routing'] ?? null);
  readonly busy = computed(() => this.pending() !== null);
  readonly gateways = computed(() => gatewayMembers(this.detail().members));
  readonly names = computed(() => memberNames(this.detail().members));

  readonly facts = computed<FpcKeyValueItem[]>(() => {
    const routing = this.routing();

    if (!routing) return [];

    return [
      { key: 'mode', label: this.t.mode, value: this.modeLabels[routing.mode] },
      {
        key: 'asn',
        label: this.t.asn,
        value: routing.asn !== null ? String(routing.asn) : this.t.assigned,
        mono: true,
      },
      { key: 'ospfArea', label: this.t.ospfArea, value: routing.ospfArea, mono: true },
      { key: 'bfd', label: this.t.bfd, value: routing.bfd ? this.t.on : this.t.off },
    ];
  });

  readonly peerColumns: FpcTableColumn<InterconnectBgpPeer>[] = [
    { id: 'address', label: this.t.colPeerAddress, value: (peer) => peer.peerAddress, required: true, mono: true },
    { id: 'asn', label: this.t.colPeerAsn, value: (peer) => peer.peerAsn, mono: true },
    { id: 'gateway', label: this.t.colGateway, value: (peer) => this.names().get(peer.memberId) ?? '-' },
    { id: 'bfd', label: 'BFD', value: (peer) => (peer.bfd ? this.t.on : this.t.off), priority: 2 },
    {
      id: 'password',
      label: this.t.colPassword,
      value: (peer) => (peer.passwordSet ? this.t.passwordSet : this.t.passwordNone),
      priority: 2,
    },
    { id: 'description', label: this.t.colDescription, value: (peer) => peer.description, priority: 3 },
  ];

  readonly routingOpen = signal(false);
  editMode: InterconnectNetworkMode = 'static';
  editArea = '';
  editBfd = false;

  readonly peerOpen = signal(false);
  readonly peerEdit = signal<InterconnectBgpPeer | null>(null);
  peerMemberId = '';
  peerAddress = '';
  peerAsn = '';
  peerBfd = false;
  peerDescription = '';
  peerPassword = '';
  peerClearPassword = false;

  readonly confirmOpen = signal(false);
  private removeTarget: InterconnectBgpPeer | null = null;

  readonly peerMenu = (): FpcMenuItem[] =>
    this.writable()
      ? [
          { id: 'edit', label: this.t.editPeer, icon: 'pencil' },
          { id: 'remove', label: this.t.removePeer, icon: 'trash', danger: true, dividerBefore: true },
        ]
      : [];

  openRouting(): void {
    const routing = this.routing();

    if (!routing) return;

    this.editMode = routing.mode;
    this.editArea = routing.ospfArea;
    this.editBfd = routing.bfd;
    this.routingOpen.set(true);
  }

  routingValid(): boolean {
    return OSPF_AREA_PATTERN.test(this.editArea.trim());
  }

  submitRouting(): void {
    if (!this.routingValid()) return;

    this.facade.mutate({
      type: 'updateRouting',
      networkId: this.detail().id,
      mode: this.editMode,
      ospfArea: this.editArea.trim(),
      bfd: this.editBfd,
    });
    this.routingOpen.set(false);
  }

  openPeer(peer: InterconnectBgpPeer | null): void {
    this.peerEdit.set(peer);
    this.peerMemberId = peer?.memberId ?? this.gateways()[0]?.id ?? '';
    this.peerAddress = peer?.peerAddress ?? '';
    this.peerAsn = peer ? String(peer.peerAsn) : '';
    this.peerBfd = peer?.bfd ?? false;
    this.peerDescription = peer?.description ?? '';
    this.peerPassword = '';
    this.peerClearPassword = false;
    this.peerOpen.set(true);
  }

  peerValid(): boolean {
    const asn = this.peerAsn.trim();
    const description = this.peerDescription.trim();

    return (
      (!!this.peerEdit() ||
        (!!this.peerMemberId &&
          looksLikeAddress(this.peerAddress) &&
          /^\d{1,10}$/.test(asn) &&
          Number(asn) >= 1 &&
          Number(asn) <= PEER_ASN_MAX)) &&
      description.length <= 64 &&
      TEXT_PATTERN.test(description) &&
      this.peerPassword.length <= INTERCONNECT_MAX_BGP_PASSWORD_LENGTH
    );
  }

  submitPeer(): void {
    if (!this.peerValid()) return;

    const peer = this.peerEdit();
    const networkId = this.detail().id;

    if (peer) {
      this.facade.mutate({
        type: 'updateBgpPeer',
        networkId,
        peerId: peer.id,
        bfd: this.peerBfd,
        description: this.peerDescription.trim(),
        ...(this.peerClearPassword ? { password: '' } : this.peerPassword ? { password: this.peerPassword } : {}),
      });
    } else {
      this.facade.mutate({
        type: 'addBgpPeer',
        networkId,
        input: {
          memberId: this.peerMemberId,
          peerAddress: this.peerAddress.trim(),
          peerAsn: Number(this.peerAsn.trim()),
          bfd: this.peerBfd,
          ...(this.peerDescription.trim() ? { description: this.peerDescription.trim() } : {}),
          ...(this.peerPassword ? { password: this.peerPassword } : {}),
        },
      });
    }

    this.peerPassword = '';
    this.peerOpen.set(false);
  }

  onPeerAction(peer: InterconnectBgpPeer, action: string): void {
    if (action === 'edit') {
      this.openPeer(peer);
    } else if (action === 'remove') {
      this.removeTarget = peer;
      this.confirmOpen.set(true);
    }
  }

  confirmRemove(): void {
    const target = this.removeTarget;

    this.confirmOpen.set(false);
    this.removeTarget = null;

    if (target) this.facade.mutate({ type: 'removeBgpPeer', networkId: this.detail().id, peerId: target.id });
  }

  cancelRemove(): void {
    this.confirmOpen.set(false);
    this.removeTarget = null;
  }
}
