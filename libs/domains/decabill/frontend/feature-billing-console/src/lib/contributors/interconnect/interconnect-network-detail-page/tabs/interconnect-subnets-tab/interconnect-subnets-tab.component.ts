import { CommonModule } from '@angular/common';
import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject, input, signal } from '@angular/core';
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
  FpcModalComponent,
  FpcModalFooterDirective,
  FpcTableCellDirective,
  type FpcMenuItem,
  type FpcTableColumn,
} from '@forepath/shared/frontend/ui-components';
import { catchError, of } from 'rxjs';

import { INTERCONNECT_MAX_METRIC } from '../../../interconnect.constants';
import { InterconnectService } from '../../../interconnect.service';
import type { InterconnectNetworkDetail, InterconnectSubnetCandidate } from '../../../interconnect.types';
import {
  buildSubnetRows,
  gatewayMembers,
  looksLikeCidr,
  type InterconnectSubnetRow,
} from '../../../interconnect.utils';
import { InterconnectFacade } from '../../../state/interconnect.facade';

/** Manual entry instead of a detected network of the gateway. */
const MANUAL = '__manual__';

/** Subnets announced into the network by gateways (e.g. a private network of the provider behind a gateway). */
@Component({
  // Flex child of the tab body: the table fills the tab, so its empty state centres vertically.
  host: { class: 'd-flex flex-column flex-grow-1 min-h-0' },
  selector: 'framework-interconnect-subnets-tab',
  standalone: true,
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
  private readonly api = inject(InterconnectService);
  private readonly destroyRef = inject(DestroyRef);

  readonly detail = input.required<InterconnectNetworkDetail>();
  readonly writable = input(false);
  readonly adminMode = input(false);

  readonly pending = toSignal(this.facade.pending$, { initialValue: null });
  readonly manual = MANUAL;

  readonly t = {
    title: $localize`:@@featureInterconnect-tabSubnets:Subnets`,
    empty: $localize`:@@featureInterconnect-noSubnets:No subnets announced. Gateways can announce networks behind them (e.g. a private network).`,
    add: $localize`:@@featureInterconnect-announceSubnet:Announce subnet`,
    noGateway: $localize`:@@featureInterconnect-noGateway:Only gateways announce subnets: give a server the role gateway first.`,
    colSubnet: $localize`:@@featureInterconnect-colSubnet:Subnet`,
    colMember: $localize`:@@featureInterconnect-colGateway:Gateway`,
    colMetric: $localize`:@@featureInterconnect-colMetric:Metric`,
    colSource: $localize`:@@featureInterconnect-colSource:Source`,
    detected: $localize`:@@featureInterconnect-sourceDetected:Detected on the server`,
    manualSource: $localize`:@@featureInterconnect-sourceManual:Entered`,
    editMetric: $localize`:@@featureInterconnect-editMetric:Change metric`,
    remove: $localize`:@@featureInterconnect-removeSubnet:Remove subnet`,
    removeText: $localize`:@@featureInterconnect-removeSubnetText:The other members no longer reach this subnet through the network.`,
    subnetCard: $localize`:@@featureInterconnect-subnetCard:Subnet`,
    gateway: $localize`:@@featureInterconnect-colGateway:Gateway`,
    network: $localize`:@@featureInterconnect-detectedNetwork:Network`,
    manualOption: $localize`:@@featureInterconnect-manualSubnet:Enter a network`,
    cidr: $localize`:@@featureInterconnect-colSubnet:Subnet`,
    cidrHint: $localize`:@@featureInterconnect-cidrHint:A network in CIDR notation (10.0.0.0/16). The default route cannot be announced.`,
    metric: $localize`:@@featureInterconnect-colMetric:Metric`,
    metricHint: $localize`:@@featureInterconnect-metricHint:Lower wins when several gateways announce the same subnet.`,
    loadingCandidates: $localize`:@@featureInterconnect-loadingCandidates:Looking for networks on the server...`,
    save: $localize`:@@featureInterconnect-save:Save`,
    announce: $localize`:@@featureInterconnect-announce:Announce`,
    providerMatch: $localize`:@@featureInterconnect-providerMatch:Provider network`,
  };

  readonly rows = computed(() => buildSubnetRows(this.detail().subnets, this.detail().members));
  readonly gateways = computed(() => gatewayMembers(this.detail().members));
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

  readonly rowMenu = (): FpcMenuItem[] =>
    this.writable()
      ? [
          { id: 'metric', label: this.t.editMetric, icon: 'sort-numeric-down' },
          { id: 'remove', label: this.t.remove, icon: 'trash', danger: true, dividerBefore: true },
        ]
      : [];

  readonly addOpen = signal(false);
  readonly candidates = signal<InterconnectSubnetCandidate[]>([]);
  readonly candidatesLoading = signal(false);
  addMemberId = '';
  addChoice = MANUAL;
  addCidr = '';
  addMetric = '100';

  readonly metricOpen = signal(false);
  readonly metricRow = signal<InterconnectSubnetRow | null>(null);
  metricValue = '';

  readonly confirmOpen = signal(false);
  private removeTarget: InterconnectSubnetRow | null = null;

  openAdd(): void {
    this.addMemberId = this.gateways()[0]?.id ?? '';
    this.addChoice = MANUAL;
    this.addCidr = '';
    this.addMetric = '100';
    this.addOpen.set(true);
    this.loadCandidates();
  }

  loadCandidates(): void {
    this.candidates.set([]);
    this.addChoice = MANUAL;

    if (!this.addMemberId) return;

    this.candidatesLoading.set(true);
    this.api
      .getSubnetCandidates(this.detail().id, this.addMemberId, this.adminMode())
      .pipe(
        catchError(() => of([] as InterconnectSubnetCandidate[])),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((candidates) => {
        const announced = new Set(this.detail().subnets.map((subnet) => subnet.cidr));
        const free = candidates.filter((candidate) => !announced.has(candidate.cidr));

        this.candidates.set(free);
        this.addChoice = free[0]?.cidr ?? MANUAL;
        this.candidatesLoading.set(false);
      });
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
}
