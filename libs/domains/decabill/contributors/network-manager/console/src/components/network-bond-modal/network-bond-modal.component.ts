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

import { BOND_HASH_POLICIES, BOND_MODES } from '../../constants/network-links.constants';
import type {
  NetworkBond,
  NetworkBondHashPolicy,
  NetworkBondLacpRate,
  NetworkBondMode,
  NetworkChangeRequest,
  NetworkManagerOverview,
} from '../../types/network-manager.types';
import { looksLikeBondName, parseOptionalInt } from '../../utils/network-inputs.utils';
import { bondMemberCandidates, bondModeFields } from '../../utils/network-links.utils';

/**
 * Create / edit a bond of the server: name (create only), mode, members (check picker of free physical and
 * dummy interfaces), MII monitoring, and the fields of the chosen mode only (primary member, LACP rate, transmit hash
 * policy). Emits the change request; the view sends it (commit-confirm).
 */
@Component({
  selector: 'decabill-network-bond-modal',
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
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class NetworkBondModalComponent {
  readonly open = model(false);
  readonly overview = input<NetworkManagerOverview | null>(null);
  /** Decabill bond to edit; null creates one. */
  readonly bond = input<NetworkBond | null>(null);
  readonly submitted = output<NetworkChangeRequest>();

  protected readonly name = signal('');
  protected readonly mode = signal<NetworkBondMode>('active-backup');
  protected readonly members = signal<string[]>([]);
  protected readonly miimon = signal('100');
  protected readonly primary = signal('');
  protected readonly lacpRate = signal<NetworkBondLacpRate | ''>('');
  protected readonly xmitHashPolicy = signal<NetworkBondHashPolicy | ''>('');
  protected readonly mtu = signal('');

  protected readonly createTitle = $localize`:@@network-manager-createBond:Create bond`;
  protected readonly editTitle = $localize`:@@network-manager-editBond:Edit bond`;
  protected readonly membersLabel = $localize`:@@network-manager-bondMembers:Members`;
  protected readonly noMembersText = $localize`:@@network-manager-bondNoMembers:No free physical or dummy interfaces.`;
  protected readonly modeLabels: Record<NetworkBondMode, string> = {
    'active-backup': $localize`:@@network-manager-bondModeActiveBackup:active-backup (failover)`,
    'balance-rr': $localize`:@@network-manager-bondModeBalanceRr:balance-rr (round robin)`,
    'balance-xor': $localize`:@@network-manager-bondModeBalanceXor:balance-xor (hash)`,
    broadcast: $localize`:@@network-manager-bondModeBroadcast:broadcast (all members)`,
    '802.3ad': $localize`:@@network-manager-bondMode8023ad:802.3ad (LACP)`,
    'balance-tlb': $localize`:@@network-manager-bondModeBalanceTlb:balance-tlb (adaptive transmit)`,
    'balance-alb': $localize`:@@network-manager-bondModeBalanceAlb:balance-alb (adaptive load balancing)`,
  };
  protected readonly modes = BOND_MODES;
  protected readonly hashPolicies = BOND_HASH_POLICIES;

  protected readonly editing = computed(() => this.bond() !== null);
  protected readonly fields = computed(() => bondModeFields(this.mode()));
  protected readonly memberItems = computed<FpcCheckPickerItem[]>(() => {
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

  protected setMode(value: string): void {
    this.mode.set(value as NetworkBondMode);
  }

  protected setMembers(members: string[]): void {
    this.members.set(members);

    if (this.primary() && !members.includes(this.primary())) {
      this.primary.set('');
    }
  }

  protected valid(): boolean {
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

  protected submit(): void {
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

  /** Form values of the bond being edited, or the defaults. */
  private reset(): void {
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
}
