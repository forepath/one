import {
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  inject,
  input,
  LOCALE_ID,
  signal,
  untracked,
  type WritableSignal,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import {
  FpcAlertComponent,
  FpcButtonComponent,
  FpcButtonGroupComponent,
  FpcConfirmDialogComponent,
  FpcDataTableComponent,
  FpcDatePipe,
  FpcEmptyStateComponent,
  FpcKeyValueListComponent,
  type FpcMenuItem,
  FpcPanelComponent,
  FpcPanelGridComponent,
  FpcTableCellDirective,
  type FpcTableColumn,
} from '@forepath/shared/frontend/ui-components';
import { NOTIFY, toastContributorFeedback } from '@forepath/shared/frontend/util-contributor-ui';

import {
  durationLabel,
  ipsForeignText,
  ipsMoreBlockedText,
  ipsProtectionLabel,
  ipsProtectionState,
  NETWORK_IPS_LABELS,
  untilUnblockedLabel,
} from '../../labels/network-ips.labels';
import { NetworkIpsFacade } from '../../state/network-ips/network-ips.facade';
import type { NetworkAllowedAddress, NetworkIpsView } from '../../types/network-manager-tab.types';
import type {
  NetworkIpsBlockedAddress,
  NetworkIpsProtectionState,
  NetworkServiceRef,
} from '../../types/network-presets.types';
import type { NetworkIpsChange, NetworkIpsOutcome } from '../../types/network-state.types';
import { allowedAddresses, blockedEmptyText, ipsFacts, ipsNotice } from '../../utils/network-ips-view.utils';
import { NetworkIpsAddressModalComponent } from '../network-ips-address-modal/network-ips-address-modal.component';
import { NetworkIpsEnableModalComponent } from '../network-ips-enable-modal/network-ips-enable-modal.component';
import { NetworkIpsSettingsModalComponent } from '../network-ips-settings-modal/network-ips-settings-modal.component';
import { NetworkServicePresetsComponent } from '../network-service-presets/network-service-presets.component';

/** IDS / IPS of one service: state and protections, blocked addresses, allowlist (all read live from the server). */
@Component({
  selector: 'decabill-network-ips',
  imports: [
    FpcAlertComponent,
    FpcButtonComponent,
    FpcButtonGroupComponent,
    FpcConfirmDialogComponent,
    FpcDataTableComponent,
    FpcDatePipe,
    FpcEmptyStateComponent,
    FpcKeyValueListComponent,
    FpcPanelComponent,
    FpcPanelGridComponent,
    FpcTableCellDirective,
    NetworkIpsAddressModalComponent,
    NetworkIpsEnableModalComponent,
    NetworkIpsSettingsModalComponent,
    NetworkServicePresetsComponent,
  ],
  templateUrl: './network-ips.component.html',
  styleUrl: './network-ips.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class NetworkIpsComponent {
  private readonly facade = inject(NetworkIpsFacade);
  private readonly notify = inject(NOTIFY);
  private readonly locale = inject(LOCALE_ID);

  readonly ref = input.required<NetworkServiceRef>();
  readonly view = input<NetworkIpsView>('ips');
  readonly writable = input(false, { transform: booleanAttribute });

  protected readonly t = NETWORK_IPS_LABELS;
  protected readonly untilUnblocked = untilUnblockedLabel();
  protected readonly ipsForeignText = ipsForeignText;
  protected readonly ipsMoreBlockedText = ipsMoreBlockedText;
  protected readonly blockedEmptyText = blockedEmptyText;
  protected readonly protectionColumns: FpcTableColumn<NetworkIpsProtectionState>[] = [
    { id: 'state', label: this.t.state, type: 'state', state: ipsProtectionState },
    { id: 'key', label: this.t.protection, value: (row) => ipsProtectionLabel(row.key), required: true },
    { id: 'maxRetries', label: this.t.retries, value: (row) => row.maxRetries, align: 'end' },
    { id: 'findTime', label: this.t.findTime, value: (row) => durationLabel(row.findTime, this.locale) },
    { id: 'banTime', label: this.t.banTime, value: (row) => durationLabel(row.banTime, this.locale) },
  ];
  protected readonly blockedColumns: FpcTableColumn<NetworkIpsBlockedAddress>[] = [
    { id: 'address', label: this.t.address, value: (row) => row.address, required: true, mono: true },
    { id: 'protection', label: this.t.protection, value: (row) => ipsProtectionLabel(row.protection) },
    { id: 'since', label: this.t.since, value: (row) => row.since },
    { id: 'until', label: this.t.until, value: (row) => row.until },
  ];
  protected readonly allowedColumns: FpcTableColumn<NetworkAllowedAddress>[] = [
    { id: 'value', label: this.t.address, value: (row) => row.value, required: true, mono: true },
    { id: 'origin', label: this.t.origin, value: (row) => row.origin },
  ];

  protected readonly ips = toSignal(this.facade.ips$, { initialValue: null });
  protected readonly error = toSignal(this.facade.error$, { initialValue: null });
  protected readonly actionError = toSignal(this.facade.actionError$, { initialValue: null });
  protected readonly busy = toSignal(this.facade.busy$, { initialValue: false });
  protected readonly transitional = toSignal(this.facade.transitional$, { initialValue: false });
  private readonly outcome = toSignal(this.facade.outcome$, { initialValue: null });
  protected readonly notice = computed(() => {
    const ips = this.ips();

    return ips ? ipsNotice(ips) : null;
  });
  protected readonly facts = computed(() => {
    const ips = this.ips();

    return ips ? ipsFacts(ips) : [];
  });
  protected readonly allowed = computed(() => {
    const ips = this.ips();

    return ips ? allowedAddresses(ips) : [];
  });

  protected readonly enableOpen = signal(false);
  protected readonly disableOpen = signal(false);
  protected readonly settingsOpen = signal(false);
  protected readonly addressOpen = signal(false);
  protected readonly addressPurpose = signal<'block' | 'allow'>('block');

  constructor() {
    const destroyRef = inject(DestroyRef);

    destroyRef.onDestroy(() => this.facade.clear());
    // An open dialog shows the error itself.
    toastContributorFeedback({
      notify: this.notify,
      destroyRef,
      error$: this.facade.actionError$,
      clear: () => this.facade.dismissOutcome(),
      inline: () => this.enableOpen() || this.addressOpen() || this.settingsOpen(),
    });
    effect(() => {
      const ref = this.ref();

      untracked(() => this.facade.enter(ref));
    });
    effect(() => {
      const outcome = this.outcome();

      if (outcome) untracked(() => this.finishChange(outcome));
    });
  }

  protected readonly protectionId = (row: NetworkIpsProtectionState): string => row.key;
  protected readonly blockedId = (row: NetworkIpsBlockedAddress): string => `${row.protection}/${row.address}`;
  protected readonly allowedId = (row: NetworkAllowedAddress): string => `${row.origin}/${row.value}`;
  protected readonly blockedMenu = (): FpcMenuItem[] =>
    this.writable() ? [{ id: 'unblock', label: this.t.unblock, icon: 'unlock' }] : [];
  protected readonly allowedMenu = (row: NetworkAllowedAddress): FpcMenuItem[] =>
    this.writable() && row.own && this.ips()?.status === 'active'
      ? [{ id: 'remove', label: this.t.remove, icon: 'trash', danger: true }]
      : [];

  /** Opens a dialog without the error of the one before. */
  protected openDialog(dialog: WritableSignal<boolean>): void {
    this.facade.dismissOutcome();
    dialog.set(true);
  }

  protected openAddress(purpose: 'block' | 'allow'): void {
    this.addressPurpose.set(purpose);
    this.openDialog(this.addressOpen);
  }

  protected change(change: NetworkIpsChange): void {
    this.facade.change(change);
  }

  protected disable(): void {
    this.disableOpen.set(false);
    this.change({ type: 'disable' });
  }

  protected saveAddress(address: string): void {
    if (this.addressPurpose() === 'block') this.change({ type: 'block', address });
    else this.saveAllowlist([...(this.ips()?.allowlist ?? []), address]);
  }

  protected removeAllowed(value: string): void {
    this.saveAllowlist((this.ips()?.allowlist ?? []).filter((entry) => entry !== value));
  }

  private saveAllowlist(allowlist: string[]): void {
    this.change({ type: 'saveSettings', settings: { allowlist } });
  }

  private finishChange({ type, isConfirmed }: NetworkIpsOutcome): void {
    for (const dialog of [this.enableOpen, this.addressOpen, this.settingsOpen]) dialog.set(false);

    this.facade.dismissOutcome();

    if (type === 'block') this.notify.success(this.t.blockedOk);
    else if (type === 'unblock') this.notify.success(this.t.unblockedOk);
    else if (type === 'saveSettings' && isConfirmed) this.notify.success(this.t.applied);
    else if (type === 'saveSettings') this.notify.warning(this.t.notConfirmed);
  }
}
