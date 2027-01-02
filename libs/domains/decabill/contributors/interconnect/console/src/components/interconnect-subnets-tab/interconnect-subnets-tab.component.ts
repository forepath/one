import { CommonModule } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, DestroyRef, inject, input, signal } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import {
  FpcAlertComponent,
  FpcBadgeComponent,
  FpcButtonComponent,
  FpcConfirmDialogComponent,
  FpcDataTableComponent,
  FpcEmptyStateComponent,
  FpcFormControlComponent,
  FpcFormFieldComponent,
  FpcItemCardComponent,
  type FpcMenuItem,
  FpcModalComponent,
  FpcModalFooterDirective,
  FpcTableCellDirective,
  type FpcTableColumn,
} from '@forepath/shared/frontend/ui-components';

import { INTERCONNECT_MAX_METRIC } from '../../constants/interconnect-limits.constants';
import { IDLE_LOOKUP } from '../../constants/interconnect-lookups.constants';
import { InterconnectFacade } from '../../state/interconnect/interconnect.facade';
import { InterconnectLookupsFacade } from '../../state/interconnect-lookups/interconnect-lookups.facade';
import type { InterconnectSubnetRow } from '../../types/interconnect-views.types';
import type { InterconnectNetworkDetail, InterconnectSubnetCandidate } from '../../types/interconnect.types';
import { looksLikeCidr } from '../../utils/interconnect-inputs.utils';
import { subnetMembers } from '../../utils/interconnect-members.utils';
import { buildSubnetRows } from '../../utils/interconnect-rows.utils';

/** Manual entry instead of a detected network of the server. */
const MANUAL = '__manual__';

/** Subnets announced into the network: networks behind gateways and external devices. */
@Component({
  // Flex child of the tab body: the table fills the tab, so its empty state centres vertically.
  host: { class: 'd-flex flex-column flex-grow-1 min-h-0' },
  selector: 'decabill-interconnect-subnets-tab',
  imports: [
    CommonModule,
    FormsModule,
    FpcAlertComponent,
    FpcBadgeComponent,
    FpcButtonComponent,
    FpcConfirmDialogComponent,
    FpcDataTableComponent,
    FpcEmptyStateComponent,
    FpcFormControlComponent,
    FpcFormFieldComponent,
    FpcItemCardComponent,
    FpcModalComponent,
    FpcModalFooterDirective,
    FpcTableCellDirective,
  ],
  templateUrl: './interconnect-subnets-tab.component.html',
  changeDetection: ChangeDetectionStrategy.Eager,
})
export class InterconnectSubnetsTabComponent {
  private readonly facade = inject(InterconnectFacade);
  private readonly lookups = inject(InterconnectLookupsFacade);
  private readonly destroyRef = inject(DestroyRef);

  readonly detail = input.required<InterconnectNetworkDetail>();
  readonly writable = input(false);
  readonly adminMode = input(false);

  readonly pending = toSignal(this.facade.pending$, { initialValue: null });
  readonly manual = MANUAL;

  readonly t = {
    title: $localize`:@@interconnect-tabSubnets:Subnets`,
    empty: $localize`:@@interconnect-noSubnets:No subnets announced. Gateways and external devices can announce networks behind them (e.g. a private network).`,
    add: $localize`:@@interconnect-announceSubnet:Announce subnet`,
    noMember: $localize`:@@interconnect-noGateway:Only gateways and external devices announce subnets: give a server the role gateway or add a device first.`,
    colSubnet: $localize`:@@interconnect-colSubnet:Subnet`,
    colMember: $localize`:@@interconnect-colSubnetMember:Announced by`,
    colMetric: $localize`:@@interconnect-colMetric:Metric`,
    colSource: $localize`:@@interconnect-colSource:Source`,
    detected: $localize`:@@interconnect-sourceDetected:Detected on the server`,
    manualSource: $localize`:@@interconnect-sourceManual:Entered`,
    editMetric: $localize`:@@interconnect-editMetric:Change metric`,
    remove: $localize`:@@interconnect-removeSubnet:Remove subnet`,
    removeText: $localize`:@@interconnect-removeSubnetText:The other members no longer reach this subnet through the network.`,
    subnetCard: $localize`:@@interconnect-subnetCard:Subnet`,
    member: $localize`:@@interconnect-colSubnetMember:Announced by`,
    network: $localize`:@@interconnect-detectedNetwork:Network`,
    manualOption: $localize`:@@interconnect-manualSubnet:Enter a network`,
    cidr: $localize`:@@interconnect-colSubnet:Subnet`,
    cidrHint: $localize`:@@interconnect-cidrHint:A network in CIDR notation (10.0.0.0/16). The default route cannot be announced.`,
    metric: $localize`:@@interconnect-colMetric:Metric`,
    metricHint: $localize`:@@interconnect-metricHint:Lower wins when several members announce the same subnet.`,
    loadingCandidates: $localize`:@@interconnect-loadingCandidates:Looking for networks on the server...`,
    save: $localize`:@@interconnect-save:Save`,
    announce: $localize`:@@interconnect-announce:Announce`,
    deviceHint: $localize`:@@interconnect-subnetDeviceHint:The servers get the route automatically. The device has to forward the traffic (IP forwarding), and the hosts in the subnet need a route back to it. Other external devices need their configuration again.`,
    device: $localize`:@@interconnect-kindExternal:External device`,
    providerMatch: $localize`:@@interconnect-providerMatch:Provider network`,
  };

  readonly rows = computed(() => buildSubnetRows(this.detail().subnets, this.detail().members));
  readonly announcers = computed(() => subnetMembers(this.detail().members));
  readonly busy = computed(() => this.pending() !== null);

  readonly columns: FpcTableColumn<InterconnectSubnetRow>[] = [
    { id: 'cidr', label: this.t.colSubnet, value: (row) => row.cidr, required: true, mono: true },
    { id: 'member', label: this.t.colMember, value: (row) => row.memberName },
    { id: 'metric', label: this.t.colMetric, value: (row) => row.metric, align: 'end' },
    {
      id: 'source',
      label: this.t.colSource,
      value: (row) => (row.source === 'detected' ? this.t.detected : this.t.manualSource),
      priority: 2,
    },
  ];

  readonly addOpen = signal(false);
  readonly candidates = signal<InterconnectSubnetCandidate[]>([]);
  private readonly subnetsLookup = toSignal(this.lookups.subnets$, { initialValue: IDLE_LOOKUP });
  readonly candidatesLoading = computed(() => this.subnetsLookup().loading);
  addMemberId = '';
  addChoice = MANUAL;
  addCidr = '';
  addMetric = '100';

  readonly metricOpen = signal(false);
  readonly metricRow = signal<InterconnectSubnetRow | null>(null);
  metricValue = '';

  readonly confirmOpen = signal(false);
  private removeTarget: InterconnectSubnetRow | null = null;

  constructor() {
    this.destroyRef.onDestroy(() => this.lookups.clear('subnets'));
    // A server whose networks cannot be read still takes a typed one.
    this.lookups.subnets$
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(({ data }) => data && this.offerSubnets(data));
  }

  readonly rowMenu = (): FpcMenuItem[] =>
    this.writable()
      ? [
          { id: 'metric', label: this.t.editMetric, icon: 'sort-numeric-down' },
          { id: 'remove', label: this.t.remove, icon: 'trash', danger: true, dividerBefore: true },
        ]
      : [];

  openAdd(): void {
    this.addMemberId = this.announcers()[0]?.id ?? '';
    this.addChoice = MANUAL;
    this.addCidr = '';
    this.addMetric = '100';
    this.addOpen.set(true);
    this.loadCandidates();
  }

  loadCandidates(): void {
    this.candidates.set([]);
    this.addChoice = MANUAL;

    // Networks are only detected on servers.
    if (!this.addMemberId || this.isDevice(this.addMemberId)) {
      this.lookups.clear('subnets');

      return;
    }

    this.lookups.load({
      kind: 'subnets',
      networkId: this.detail().id,
      memberId: this.addMemberId,
      adminMode: this.adminMode(),
    });
  }

  isDevice(memberId: string): boolean {
    return this.detail().members.some((member) => member.id === memberId && member.kind === 'external');
  }

  candidateLabel(candidate: InterconnectSubnetCandidate): string {
    return `${candidate.cidr} (${candidate.interface}${candidate.providerMatch ? `, ${this.t.providerMatch}` : ''})`;
  }

  metricValid(value: string): boolean {
    const text = value.trim();

    return /^\d{1,5}$/.test(text) && Number(text) <= INTERCONNECT_MAX_METRIC;
  }

  addValid(): boolean {
    return (
      !!this.addMemberId &&
      this.metricValid(this.addMetric) &&
      (this.addChoice !== MANUAL || looksLikeCidr(this.addCidr))
    );
  }

  submitAdd(): void {
    if (!this.addValid()) return;

    const detected = this.addChoice !== MANUAL;

    this.facade.mutate({
      type: 'addSubnet',
      networkId: this.detail().id,
      memberId: this.addMemberId,
      cidr: detected ? this.addChoice : this.addCidr.trim(),
      metric: Number(this.addMetric.trim()),
      source: detected ? 'detected' : 'manual',
    });
    this.addOpen.set(false);
  }

  onRowAction(row: InterconnectSubnetRow, action: string): void {
    if (action === 'metric') {
      this.metricRow.set(row);
      this.metricValue = String(row.metric);
      this.metricOpen.set(true);
    } else if (action === 'remove') {
      this.removeTarget = row;
      this.confirmOpen.set(true);
    }
  }

  submitMetric(): void {
    const row = this.metricRow();

    if (!row || !this.metricValid(this.metricValue)) return;

    this.facade.mutate({
      type: 'updateSubnet',
      networkId: row.networkId,
      subnetId: row.id,
      metric: Number(this.metricValue.trim()),
    });
    this.metricOpen.set(false);
  }

  confirmRemove(): void {
    const target = this.removeTarget;

    this.confirmOpen.set(false);
    this.removeTarget = null;

    if (target) this.facade.mutate({ type: 'removeSubnet', networkId: target.networkId, subnetId: target.id });
  }

  cancelRemove(): void {
    this.confirmOpen.set(false);
    this.removeTarget = null;
  }

  private offerSubnets(candidates: readonly InterconnectSubnetCandidate[]): void {
    const announced = new Set(this.detail().subnets.map((subnet) => subnet.cidr));
    const free = candidates.filter((candidate) => !announced.has(candidate.cidr));

    this.candidates.set(free);
    this.addChoice = free[0]?.cidr ?? MANUAL;
  }
}
