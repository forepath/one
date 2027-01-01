import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  LOCALE_ID,
  booleanAttribute,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
  untracked,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { NotifyService } from '@forepath/shared/frontend/data-access-notification-center';
import {
  FpcAlertComponent,
  FpcButtonComponent,
  FpcButtonGroupComponent,
  FpcConfirmDialogComponent,
  FpcDataTableComponent,
  FpcDatePipe,
  FpcEmptyStateComponent,
  FpcFormControlComponent,
  FpcFormFieldComponent,
  FpcItemCardComponent,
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
import { filter, interval, type Observable, type Subscription } from 'rxjs';

import { NetworkIpsSettingsModalComponent } from '../network-ips-settings-modal/network-ips-settings-modal.component';
import { looksLikeAddress } from '../network-manager-tab/network-manager-tab.utils';
import { NETWORK_PRESETS_POLL_MS } from '../network-manager.constants';
import type { NetworkChangeStatus } from '../network-manager.types';
import {
  durationLabel,
  ipsBuiltinReasonLabels,
  ipsModeLabels,
  ipsProtectionLabel,
  ipsStatusStates,
  networkErrorMessage,
  untilUnblockedLabel,
} from '../network-presets.labels';
import { NetworkPresetsService, type NetworkServiceRef } from '../network-presets.service';
import type {
  NetworkIpsBlockedAddress,
  NetworkIpsMode,
  NetworkIpsProtectionState,
  NetworkIpsState,
} from '../network-presets.types';
import { NetworkServicePresetsComponent } from '../network-service-presets/network-service-presets.component';

export type NetworkIpsView = 'ips' | 'ips-blocked' | 'ips-allowlist';

interface AllowedRow {
  value: string;
  origin: string;
  own: boolean;
}

interface Notice {
  id: string;
  variant: 'info' | 'warning' | 'danger';
  message: string;
}

/** IDS / IPS of one service: state and protections, blocked addresses, allowlist (all read live from the server). */
@Component({
  selector: 'framework-network-ips',
  standalone: true,
  imports: [
    FormsModule,
    FpcAlertComponent,
    FpcButtonComponent,
    FpcButtonGroupComponent,
    FpcConfirmDialogComponent,
    FpcDataTableComponent,
    FpcDatePipe,
    FpcEmptyStateComponent,
    FpcFormControlComponent,
    FpcFormFieldComponent,
    FpcItemCardComponent,
    FpcKeyValueListComponent,
    FpcModalComponent,
    FpcModalFooterDirective,
    FpcPanelComponent,
    FpcPanelGridComponent,
    FpcTableCellDirective,
    NetworkIpsSettingsModalComponent,
    NetworkServicePresetsComponent,
  ],
  templateUrl: './network-ips.component.html',
  styleUrl: './network-ips.component.scss',
  changeDetection: ChangeDetectionStrategy.Eager,
})
export class NetworkIpsComponent {
  private readonly service = inject(NetworkPresetsService);
  private readonly notify = inject(NotifyService);
  private readonly locale = inject(LOCALE_ID);
  private readonly destroyRef = inject(DestroyRef);

  readonly ref = input.required<NetworkServiceRef>();
  readonly view = input<NetworkIpsView>('ips');
  readonly writable = input(false, { transform: booleanAttribute });
  /** Status, mode or settings changed: the list of the tab and the change history are to be loaded again. */
  readonly changed = output<void>();

  readonly modes = ipsModeLabels();
  readonly untilUnblocked = untilUnblockedLabel();
  private readonly statuses = ipsStatusStates();
  private readonly reasons = ipsBuiltinReasonLabels();
  readonly t = {
    actions: $localize`:@@featureNetworkManager-actionsAria:Actions`,
    enable: $localize`:@@featureNetworkManager-ipsEnable:Turn on IDS / IPS`,
    enableHint: $localize`:@@featureNetworkManager-ipsEnableHint:Fail2Ban is installed on the server if it is missing. An existing Fail2Ban setup keeps its own rules. SSH logins and repeat offenders are watched first; more protections can be added afterwards.`,
    disable: $localize`:@@featureNetworkManager-ipsDisable:Turn off IDS / IPS`,
    disableText: $localize`:@@featureNetworkManager-ipsDisableText:Attacks are no longer detected, every blocked address can reach the server again, and an IDS / IPS preset is removed from the service.`,
    settings: $localize`:@@featureNetworkManager-ipsSettings:IDS / IPS settings`,
    mode: $localize`:@@featureNetworkManager-colMode:Mode`,
    detectHint: $localize`:@@featureNetworkManager-ipsDetectHint:Attacks are counted and shown, nothing is blocked automatically. Addresses you block yourself stay blocked.`,
    blockHint: $localize`:@@featureNetworkManager-ipsBlockHint:Addresses with too many failures cannot reach the server until their time is over.`,
    protections: $localize`:@@featureNetworkManager-ipsProtections:Protections`,
    blocked: $localize`:@@featureNetworkManager-ipsBlocked:Blocked addresses`,
    noBlocked: $localize`:@@featureNetworkManager-ipsNoBlocked:No address is blocked.`,
    noLive: $localize`:@@featureNetworkManager-ipsNoLive:The addresses cannot be read from the server right now.`,
    offText: $localize`:@@featureNetworkManager-ipsOffText:IDS / IPS is off. Nothing watches for attacks on this server.`,
    installingText: $localize`:@@featureNetworkManager-ipsInstallingText:IDS / IPS is being set up. This can take a few minutes; the view refreshes on its own.`,
    removingText: $localize`:@@featureNetworkManager-ipsRemovingText:IDS / IPS is being removed.`,
    stoppedText: $localize`:@@featureNetworkManager-ipsStoppedText:Fail2Ban is not running on the server. Decabill tries to start it again on its own.`,
    failedText: $localize`:@@featureNetworkManager-ipsFailedText:IDS / IPS could not be set up.`,
    allowlist: $localize`:@@featureNetworkManager-ipsAllowlist:Allowed addresses`,
    noAllowed: $localize`:@@featureNetworkManager-ipsNoAllowed:No own entries.`,
    block: $localize`:@@featureNetworkManager-ipsBlock:Block address`,
    unblock: $localize`:@@featureNetworkManager-ipsUnblock:Unblock`,
    allow: $localize`:@@featureNetworkManager-ipsAllow:Allow address`,
    address: $localize`:@@featureNetworkManager-colAddress:Address`,
    blockAddressHint: $localize`:@@featureNetworkManager-ipsBlockAddressHint:Blocked until you unblock it, also in the mode "Detect only".`,
    allowAddressHint: $localize`:@@featureNetworkManager-ipsAllowAddressHint:An address or a network that is never blocked.`,
    remove: $localize`:@@featureNetworkManager-remove:Remove`,
    state: $localize`:@@featureNetworkManager-colState:State`,
    protection: $localize`:@@featureNetworkManager-ipsProtection:Protection`,
    retries: $localize`:@@featureNetworkManager-ipsMaxRetries:Failures`,
    findTime: $localize`:@@featureNetworkManager-ipsFindTime:Within`,
    banTime: $localize`:@@featureNetworkManager-ipsBanTime:Blocked for`,
    since: $localize`:@@featureNetworkManager-ipsSince:Since`,
    until: $localize`:@@featureNetworkManager-ipsUntil:Until`,
    origin: $localize`:@@featureNetworkManager-colOrigin:Origin`,
    own: $localize`:@@featureNetworkManager-ipsOwnEntry:Own entry`,
    preset: $localize`:@@featureNetworkManager-preset:Preset`,
    version: $localize`:@@featureNetworkManager-ipsVersion:Fail2Ban version`,
    on: $localize`:@@featureNetworkManager-active:Active`,
    off: $localize`:@@featureNetworkManager-ipsOff:Off`,
    noSoftware: $localize`:@@featureNetworkManager-issueServiceMissing:The software is not installed on this server`,
    applied: $localize`:@@featureNetworkManager-changeApplied:The change was applied.`,
    notConfirmed: $localize`:@@featureNetworkManager-noticeRollbackPending:The change could not be confirmed: the server restores the previous state on its own within a few minutes.`,
    blockedOk: $localize`:@@featureNetworkManager-ipsBlockedOk:The address is blocked.`,
    unblockedOk: $localize`:@@featureNetworkManager-ipsUnblockedOk:The address is no longer blocked.`,
  };

  readonly state = signal<NetworkIpsState | null>(null);
  readonly error = signal<string | null>(null);
  readonly formError = signal<string | null>(null);
  readonly busy = signal(false);
  readonly enableOpen = signal(false);
  readonly disableOpen = signal(false);
  readonly settingsOpen = signal(false);
  readonly addressOpen = signal(false);
  enableMode: NetworkIpsMode = 'detect';
  addressFor: 'block' | 'allow' = 'block';
  address = '';
  private request: Subscription | null = null;

  readonly transitional = computed(() => ['installing', 'removing'].includes(this.state()?.status ?? ''));
  readonly notice = computed<Notice | null>(() => {
    const state = this.state();

    switch (state?.status) {
      case 'off':
        return { id: 'off', variant: 'info', message: this.t.offText };
      case 'installing':
        return { id: 'installing', variant: 'info', message: this.t.installingText };
      case 'removing':
        return { id: 'removing', variant: 'info', message: this.t.removingText };
      case 'failed':
        return {
          id: 'failed',
          variant: 'danger',
          message: [this.t.failedText, state.error].filter(Boolean).join(' '),
        };
      case 'active':
        return state.live && !state.live.running
          ? { id: 'stopped', variant: 'warning', message: this.t.stoppedText }
          : null;
      default:
        return null;
    }
  });
  readonly facts = computed<FpcKeyValueItem[]>(() => {
    const state = this.state();

    if (!state) return [];

    return [
      { key: 'status', label: this.t.state, value: this.statuses[state.status].label },
      { key: 'mode', label: this.t.mode, value: this.modes[state.mode] },
      ...(state.live
        ? [
            { key: 'blocked', label: this.t.blocked, value: state.live.blockedCount },
            { key: 'version', label: this.t.version, value: state.live.version ?? '-' },
          ]
        : []),
      ...(state.preset ? [{ key: 'preset', label: this.t.preset, value: state.preset.name }] : []),
    ];
  });
  readonly allowed = computed<AllowedRow[]>(() => {
    const state = this.state();

    if (!state) return [];

    return [
      ...state.allowlist.map((value) => ({ value, origin: this.t.own, own: true })),
      ...state.presetAllowlist.map((value) => ({ value, origin: state.preset?.name ?? this.t.preset, own: false })),
      ...state.builtinAllowlist.map(({ value, reason }) => ({
        value,
        origin: this.reasons[reason] ?? reason,
        own: false,
      })),
    ];
  });
  readonly blockedEmptyText = computed(() => {
    const state = this.state();

    if (state?.status !== 'active') return this.t.offText;

    return state.live ? this.t.noBlocked : this.t.noLive;
  });

  readonly protectionColumns: FpcTableColumn<NetworkIpsProtectionState>[] = [
    {
      id: 'state',
      label: this.t.state,
      type: 'state',
      state: (row) =>
        !row.enabled
          ? { label: this.t.off, tone: 'neutral', icon: 'dash-circle' }
          : row.available === false
            ? { label: this.t.noSoftware, tone: 'warning', icon: 'exclamation-triangle' }
            : { label: this.t.on, tone: 'success', icon: 'check2' },
    },
    { id: 'key', label: this.t.protection, value: (row) => ipsProtectionLabel(row.key), required: true },
    { id: 'maxRetries', label: this.t.retries, value: (row) => row.maxRetries, align: 'end' },
    { id: 'findTime', label: this.t.findTime, value: (row) => durationLabel(row.findTime, this.locale) },
    { id: 'banTime', label: this.t.banTime, value: (row) => durationLabel(row.banTime, this.locale) },
  ];
  readonly protectionId = (row: NetworkIpsProtectionState) => row.key;

  readonly blockedColumns: FpcTableColumn<NetworkIpsBlockedAddress>[] = [
    { id: 'address', label: this.t.address, value: (row) => row.address, required: true, mono: true },
    { id: 'protection', label: this.t.protection, value: (row) => ipsProtectionLabel(row.protection) },
    { id: 'since', label: this.t.since, value: (row) => row.since },
    { id: 'until', label: this.t.until, value: (row) => row.until },
  ];
  readonly blockedId = (row: NetworkIpsBlockedAddress) => `${row.protection}/${row.address}`;
  readonly blockedMenu = (): FpcMenuItem[] =>
    this.writable() ? [{ id: 'unblock', label: this.t.unblock, icon: 'unlock' }] : [];

  readonly allowedColumns: FpcTableColumn<AllowedRow>[] = [
    { id: 'value', label: this.t.address, value: (row) => row.value, required: true, mono: true },
    { id: 'origin', label: this.t.origin, value: (row) => row.origin },
  ];
  readonly allowedId = (row: AllowedRow) => `${row.origin}/${row.value}`;
  readonly allowedMenu = (row: AllowedRow): FpcMenuItem[] =>
    this.writable() && row.own && this.state()?.status === 'active'
      ? [{ id: 'remove', label: this.t.remove, icon: 'trash', danger: true }]
      : [];

  constructor() {
    effect(() => {
      this.ref();
      untracked(() => {
        this.state.set(null);
        this.load();
      });
    });
    interval(NETWORK_PRESETS_POLL_MS)
      .pipe(
        filter(() => this.transitional() && !this.busy()),
        takeUntilDestroyed(),
      )
      .subscribe(() => this.load());
    this.destroyRef.onDestroy(() => this.request?.unsubscribe());
  }

  load(): void {
    const before = this.state()?.status;

    this.request?.unsubscribe();
    this.request = this.service.ips(this.ref()).subscribe({
      next: (state) => {
        this.state.set(state);
        this.error.set(null);

        if (before && before !== state.status) this.changed.emit();
      },
      error: (error: unknown) => this.error.set(networkErrorMessage(error)),
    });
  }

  /** After a change of this view: its own state, and the list of the tab. */
  reload(): void {
    this.load();
    this.changed.emit();
  }

  foreignText(jails: readonly string[]): string {
    return $localize`:@@featureNetworkManager-ipsForeign:This server already had its own Fail2Ban rules. They are left as they are: ${jails.join(', ')}:jails:`;
  }

  moreText(shown: number, total: number): string {
    return $localize`:@@featureNetworkManager-ipsMoreBlocked:${shown}:shown: of ${total}:total: blocked addresses are listed.`;
  }

  // ---- on / off / settings ----

  openEnable(): void {
    this.enableMode = this.state()?.mode ?? 'detect';
    this.formError.set(null);
    this.enableOpen.set(true);
  }

  enable(): void {
    this.run(this.service.enableIps(this.ref(), this.enableMode), () => this.enableOpen.set(false));
  }

  disable(): void {
    this.disableOpen.set(false);
    this.run(this.service.disableIps(this.ref()), () => undefined);
  }

  onSaved(status: NetworkChangeStatus): void {
    if (status === 'applied') this.notify.success(this.t.applied);
    else this.notify.warning(this.t.notConfirmed);

    this.reload();
  }

  // ---- addresses ----

  openAddress(purpose: 'block' | 'allow'): void {
    this.addressFor = purpose;
    this.address = '';
    this.formError.set(null);
    this.addressOpen.set(true);
  }

  addressValid(): boolean {
    return looksLikeAddress(this.address) && (this.addressFor === 'allow' || !this.address.includes('/'));
  }

  submitAddress(): void {
    if (!this.addressValid()) return;

    const address = this.address.trim();
    const done = () => this.addressOpen.set(false);

    if (this.addressFor === 'block') {
      this.run(this.service.blockAddress(this.ref(), address), done, this.t.blockedOk);
    } else {
      this.saveAllowlist([...(this.state()?.allowlist ?? []), address], done);
    }
  }

  unblock(address: string): void {
    this.run(this.service.unblockAddress(this.ref(), address), () => undefined, this.t.unblockedOk);
  }

  removeAllowed(value: string): void {
    this.saveAllowlist(
      (this.state()?.allowlist ?? []).filter((entry) => entry !== value),
      () => undefined,
    );
  }

  private saveAllowlist(allowlist: string[], done: () => void): void {
    this.busy.set(true);
    this.formError.set(null);
    this.service
      .saveIps(this.ref(), { allowlist })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: ({ status }) => {
          this.busy.set(false);
          done();
          this.onSaved(status);
        },
        error: (error: unknown) => this.fail(error),
      });
  }

  private run(request: Observable<unknown>, done: () => void, message?: string): void {
    this.busy.set(true);
    this.formError.set(null);
    request.pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: () => {
        this.busy.set(false);
        done();

        if (message) this.notify.success(message);

        this.reload();
      },
      error: (error: unknown) => this.fail(error),
    });
  }

  private fail(error: unknown): void {
    const message = networkErrorMessage(error);

    this.busy.set(false);

    if (this.addressOpen() || this.enableOpen()) this.formError.set(message);
    else this.notify.error(message);
  }
}
