import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  input,
  model,
  output,
  signal,
  untracked,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import {
  FpcButtonComponent,
  FpcCheckPickerComponent,
  FpcFormControlComponent,
  FpcFormFieldComponent,
  FpcItemCardComponent,
  FpcLabelComponent,
  FpcModalComponent,
  FpcModalFooterDirective,
  type FpcCheckPickerItem,
} from '@forepath/shared/frontend/ui-components';

import {
  bondMemberCandidates,
  bondModeFields,
  looksLikeBondName,
  parseOptionalInt,
} from '../network-manager-tab/network-manager-tab.utils';
import type {
  NetworkBond,
  NetworkBondHashPolicy,
  NetworkBondLacpRate,
  NetworkBondMode,
  NetworkChangeRequest,
  NetworkManagerOverview,
} from '../network-manager.types';

export const BOND_MODES: readonly NetworkBondMode[] = [
  'active-backup',
  'balance-rr',
  'balance-xor',
  'broadcast',
  '802.3ad',
  'balance-tlb',
  'balance-alb',
];
export const BOND_HASH_POLICIES: readonly NetworkBondHashPolicy[] = [
  'layer2',
  'layer2+3',
  'layer3+4',
  'encap2+3',
  'encap3+4',
];

/**
 * Create / edit a bond of the Network Manager: name (create only), mode, members (check picker of free physical and
 * dummy interfaces), MII monitoring, and the fields of the chosen mode only (primary member, LACP rate, transmit hash
 * policy). Emits the change request; the tab runs it (commit-confirm).
 */
@Component({
  selector: 'framework-network-bond-modal',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FormsModule,
    FpcButtonComponent,
    FpcCheckPickerComponent,
    FpcFormControlComponent,
    FpcFormFieldComponent,
    FpcItemCardComponent,
    FpcLabelComponent,
    FpcModalComponent,
    FpcModalFooterDirective,
  ],
  templateUrl: './network-bond-modal.component.html',
})
export class NetworkBondModalComponent {
  readonly open = model(false);
  readonly overview = input<NetworkManagerOverview | null>(null);
  /** Decabill bond to edit; null creates one. */
  readonly bond = input<NetworkBond | null>(null);
  readonly submitted = output<NetworkChangeRequest>();

  readonly name = signal('');
  readonly mode = signal<NetworkBondMode>('active-backup');
  readonly members = signal<string[]>([]);
  readonly miimon = signal('100');
  readonly primary = signal('');
  readonly lacpRate = signal<NetworkBondLacpRate | ''>('');
  readonly xmitHashPolicy = signal<NetworkBondHashPolicy | ''>('');
  readonly mtu = signal('');

  readonly createTitle = $localize`:@@featureNetworkManager-createBond:Create bond`;
  readonly editTitle = $localize`:@@featureNetworkManager-editBond:Edit bond`;
  readonly membersLabel = $localize`:@@featureNetworkManager-bondMembers:Members`;
  readonly noMembersText = $localize`:@@featureNetworkManager-bondNoMembers:No free physical or dummy interfaces.`;
  readonly modeLabels: Record<NetworkBondMode, string> = {
    'active-backup': $localize`:@@featureNetworkManager-bondModeActiveBackup:active-backup (failover)`,
    'balance-rr': $localize`:@@featureNetworkManager-bondModeBalanceRr:balance-rr (round robin)`,
    'balance-xor': $localize`:@@featureNetworkManager-bondModeBalanceXor:balance-xor (hash)`,
    broadcast: $localize`:@@featureNetworkManager-bondModeBroadcast:broadcast (all members)`,
    '802.3ad': $localize`:@@featureNetworkManager-bondMode8023ad:802.3ad (LACP)`,
    'balance-tlb': $localize`:@@featureNetworkManager-bondModeBalanceTlb:balance-tlb (adaptive transmit)`,
    'balance-alb': $localize`:@@featureNetworkManager-bondModeBalanceAlb:balance-alb (adaptive load balancing)`,
  };
  readonly modes = BOND_MODES;
  readonly hashPolicies = BOND_HASH_POLICIES;

  readonly editing = computed(() => this.bond() !== null);
  readonly fields = computed(() => bondModeFields(this.mode()));
  readonly memberItems = computed<FpcCheckPickerItem[]>(() => {
    const overview = this.overview();

    if (!overview) return [];

    return bondMemberCandidates(overview, this.bond()).map((iface) => ({
      id: iface.name,
      label: iface.name,
      hint: [iface.kind ?? null, iface.mac].filter(Boolean).join(', ') || null,
    }));
  });

  constructor() {
    effect(() => {
      if (this.open()) {
        untracked(() => this.reset());
      }
    });
  }

  /** Form values of the bond being edited, or the defaults. */
  reset(): void {
    const bond = this.bond();

    this.name.set(bond?.name ?? '');
    this.mode.set(
      BOND_MODES.includes(bond?.mode as NetworkBondMode) ? (bond?.mode as NetworkBondMode) : 'active-backup',
    );
    this.members.set(bond ? [...bond.members] : []);
    this.miimon.set(String(bond?.miimon ?? 100));
    this.primary.set(bond?.primary ?? '');
    this.lacpRate.set((bond?.lacpRate as NetworkBondLacpRate | null) ?? '');
    this.xmitHashPolicy.set((bond?.xmitHashPolicy as NetworkBondHashPolicy | null) ?? '');
    this.mtu.set(bond?.mtu !== null && bond?.mtu !== undefined ? String(bond.mtu) : '');
  }

  setMode(value: string): void {
    this.mode.set(value as NetworkBondMode);
  }

  setMembers(members: string[]): void {
    this.members.set(members);

    if (this.primary() && !members.includes(this.primary())) {
      this.primary.set('');
    }
  }

  valid(): boolean {
    const miimon = parseOptionalInt(this.miimon(), 0, 10_000);
    const mtu = parseOptionalInt(this.mtu(), 576, 9216);

    return (
      (this.editing() || looksLikeBondName(this.name())) &&
      this.members().length > 0 &&
      this.members().length <= 8 &&
      miimon !== null &&
      mtu !== null &&
      (!this.primary() || this.members().includes(this.primary()))
    );
  }

  submit(): void {
    if (!this.valid()) return;

    const fields = this.fields();
    const miimon = parseOptionalInt(this.miimon(), 0, 10_000) ?? 100;
    const mtu = parseOptionalInt(this.mtu(), 576, 9216) ?? null;
    const primary = fields.primary && this.primary() ? this.primary() : null;
    const lacpRate = fields.lacpRate ? this.lacpRate() : '';
    const xmitHashPolicy = fields.xmitHashPolicy ? this.xmitHashPolicy() : '';
    const bond = this.bond();

    if (bond?.entryId) {
      this.submitted.emit({
        type: 'updateBond',
        entryId: bond.entryId,
        bond: { mode: this.mode(), members: this.members(), miimon, primary, lacpRate, xmitHashPolicy, mtu },
      });
    } else {
      this.submitted.emit({
        type: 'createBond',
        bond: {
          name: this.name().trim(),
          mode: this.mode(),
          members: this.members(),
          miimon,
          ...(primary ? { primary } : {}),
          ...(lacpRate ? { lacpRate } : {}),
          ...(xmitHashPolicy ? { xmitHashPolicy } : {}),
          ...(mtu !== null ? { mtu } : {}),
        },
      });
    }

    this.open.set(false);
  }
}
