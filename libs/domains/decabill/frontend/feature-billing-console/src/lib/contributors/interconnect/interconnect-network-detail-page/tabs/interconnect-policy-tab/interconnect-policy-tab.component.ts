import { CommonModule } from '@angular/common';
import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject, input, signal } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import {
  FpcAlertComponent,
  FpcButtonComponent,
  FpcButtonGroupComponent,
  FpcEmptyStateComponent,
  FpcFormControlComponent,
  FpcFormFieldComponent,
  FpcListComponent,
  FpcListEditorComponent,
  FpcListEditorItemDirective,
  FpcListItemComponent,
  FpcPanelComponent,
  FpcPanelGridComponent,
} from '@forepath/shared/frontend/ui-components';

import { INTERCONNECT_MAX_COMMENT_LENGTH, INTERCONNECT_MAX_POLICY_RULES } from '../../../interconnect.constants';
import { endpointKindLabels, policyActionLabels, policyDefaultLabels } from '../../../interconnect.labels';
import type { InterconnectNetworkDetail, InterconnectPolicyDefault } from '../../../interconnect.types';
import {
  memberNames,
  newPolicyRow,
  policyRowValid,
  toPolicyInput,
  toPolicyRows,
  type InterconnectPolicyRow,
} from '../../../interconnect.utils';
import { InterconnectFacade } from '../../../state/interconnect.facade';

/**
 * Traffic policy of the network (applied on every member in `table inet decabill_ic`): ordered allow / block rules,
 * first match wins, then the default.
 */
@Component({
  // Flex child of the tab body: the table fills the tab, so its empty state centres vertically.
  host: { class: 'd-flex flex-column flex-grow-1 min-h-0' },
  selector: 'framework-interconnect-policy-tab',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    FpcAlertComponent,
    FpcButtonComponent,
    FpcButtonGroupComponent,
    FpcEmptyStateComponent,
    FpcFormControlComponent,
    FpcFormFieldComponent,
    FpcListComponent,
    FpcListEditorComponent,
    FpcListEditorItemDirective,
    FpcListItemComponent,
    FpcPanelComponent,
    FpcPanelGridComponent,
  ],
  templateUrl: './interconnect-policy-tab.component.html',
  changeDetection: ChangeDetectionStrategy.Eager,
})
export class InterconnectPolicyTabComponent {
  private readonly facade = inject(InterconnectFacade);
  private readonly destroyRef = inject(DestroyRef);

  readonly detail = input.required<InterconnectNetworkDetail>();
  readonly writable = input(false);

  readonly sections = toSignal(this.facade.sections$, { initialValue: null });
  readonly sectionLoading = toSignal(this.facade.sectionLoading$, { initialValue: null });
  readonly sectionErrors = toSignal(this.facade.sectionErrors$, { initialValue: {} });
  readonly pending = toSignal(this.facade.pending$, { initialValue: null });

  readonly maxRules = INTERCONNECT_MAX_POLICY_RULES;
  readonly maxComment = INTERCONNECT_MAX_COMMENT_LENGTH;
  readonly defaultOptions = Object.entries(policyDefaultLabels()).map(([value, label]) => ({ value, label }));
  readonly actionOptions = Object.entries(policyActionLabels()).map(([value, label]) => ({ value, label }));
  readonly kindOptions = Object.entries(endpointKindLabels()).map(([value, label]) => ({ value, label }));
  readonly protocolOptions = [
    { value: 'any', label: $localize`:@@featureInterconnect-protocolAny:Any protocol` },
    { value: 'tcp', label: 'TCP' },
    { value: 'udp', label: 'UDP' },
    { value: 'icmp', label: 'ICMP' },
  ];

  readonly t = {
    title: $localize`:@@featureInterconnect-policyTitle:Traffic policy`,
    actions: $localize`:@@featureInterconnect-actions:Actions`,
    save: $localize`:@@featureInterconnect-savePolicy:Save policy`,
    reset: $localize`:@@featureInterconnect-resetPolicy:Discard changes`,
    defaultPolicy: $localize`:@@featureInterconnect-defaultPolicy:Traffic in the network`,
    rules: $localize`:@@featureInterconnect-policyRules:Rules (first match wins)`,
    addRule: $localize`:@@featureInterconnect-addRule:Add rule`,
    noRules: $localize`:@@featureInterconnect-noRules:No rules: the default applies to all traffic.`,
    action: $localize`:@@featureInterconnect-colAction:Action`,
    protocol: $localize`:@@featureInterconnect-colProtocol:Protocol`,
    port: $localize`:@@featureInterconnect-colPort:Port`,
    source: $localize`:@@featureInterconnect-colSource:Source`,
    destination: $localize`:@@featureInterconnect-colDestination:Destination`,
    comment: $localize`:@@featureInterconnect-colComment:Comment`,
    member: $localize`:@@featureInterconnect-endpointMember:Member`,
    subnet: $localize`:@@featureInterconnect-endpointSubnet:Announced subnet`,
    cidrPlaceholder: '10.200.1.0/24',
    invalid: $localize`:@@featureInterconnect-policyInvalid:Check the highlighted rules: ports need TCP or UDP, members and subnets must be chosen, ranges in CIDR notation.`,
    rule: $localize`:@@featureInterconnect-rule:Rule`,
    uses: $localize`:@@featureInterconnect-policyUses:Opened by add-ons`,
    usesHint: $localize`:@@featureInterconnect-policyUsesHint:Applied between these members before the rules; cannot be changed here.`,
    readOnlyHint: $localize`:@@featureInterconnect-policyReadOnly:The policy is applied on every member of the network.`,
  };

  readonly policy = computed(() => this.sections()?.policy ?? null);
  /** Traffic add-ons need between members (a swarm): always allowed, shown read-only. */
  readonly lockedRules = computed(() => {
    const names = memberNames(this.detail().members);

    return (this.policy()?.uses ?? []).map((use, index) => ({
      id: `${use.module}-${index}`,
      label: use.label,
      members: use.memberIds.map((id) => names.get(id) ?? '-').join(', '),
      ports: use.ports.join(', '),
    }));
  });
  readonly loading = computed(() => !!this.sectionLoading()?.policy && !this.policy());
  readonly error = computed(() => (this.sectionErrors() as Record<string, string | undefined>)['policy'] ?? null);
  readonly busy = computed(() => this.pending() !== null);
  readonly memberIds = computed(() => new Set(this.detail().members.map((member) => member.id)));
  readonly subnetIds = computed(() => new Set(this.detail().subnets.map((subnet) => subnet.id)));

  rows: InterconnectPolicyRow[] = [];
  defaultPolicy: InterconnectPolicyDefault = 'allow';
  readonly dirty = signal(false);
  readonly newRow = newPolicyRow;
  readonly ruleLabel = (_row: InterconnectPolicyRow, index: number) => `${this.t.rule} ${index + 1}`;

  constructor() {
    this.facade.sections$.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((sections) => {
      // A reload after saving (or polling) replaces the form only while it has no unsaved changes.
      if (sections.policy && !this.dirty()) this.apply(sections.policy.defaultPolicy, toPolicyRows(sections.policy));
    });
  }

  private apply(defaultPolicy: InterconnectPolicyDefault, rows: InterconnectPolicyRow[]): void {
    this.defaultPolicy = defaultPolicy;
    this.rows = rows;
  }

  touch(): void {
    this.dirty.set(true);
  }

  rowsChange(rows: readonly InterconnectPolicyRow[]): void {
    this.rows = [...rows];
    this.touch();
  }

  rowValid(row: InterconnectPolicyRow): boolean {
    return policyRowValid(row, { memberIds: this.memberIds(), subnetIds: this.subnetIds() });
  }

  valid(): boolean {
    return this.rows.length <= INTERCONNECT_MAX_POLICY_RULES && this.rows.every((row) => this.rowValid(row));
  }

  kindOf(row: InterconnectPolicyRow, side: 'source' | 'destination'): string {
    return side === 'source' ? row.sourceKind : row.destinationKind;
  }

  refOf(row: InterconnectPolicyRow, side: 'source' | 'destination'): string {
    return side === 'source' ? row.sourceRef : row.destinationRef;
  }

  setRef(row: InterconnectPolicyRow, side: 'source' | 'destination', value: string): void {
    if (side === 'source') row.sourceRef = value;
    else row.destinationRef = value;

    this.touch();
  }

  portAllowed(row: InterconnectPolicyRow): boolean {
    return row.protocol === 'tcp' || row.protocol === 'udp';
  }

  save(): void {
    if (!this.valid()) return;

    this.facade.mutate({
      type: 'replacePolicy',
      networkId: this.detail().id,
      defaultPolicy: this.defaultPolicy,
      rules: toPolicyInput(this.rows),
    });
    this.dirty.set(false);
  }

  reset(): void {
    const policy = this.policy();

    this.dirty.set(false);

    if (policy) this.apply(policy.defaultPolicy, toPolicyRows(policy));
  }
}
