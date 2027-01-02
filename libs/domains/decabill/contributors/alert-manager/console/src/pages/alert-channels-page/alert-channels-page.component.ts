import { formatDate } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  LOCALE_ID,
  OnInit,
  computed,
  inject,
  signal,
} from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { CustomerSelectDirective } from '@forepath/decabill/frontend/util-contributor-host';
import {
  FpcBadgeComponent,
  FpcButtonComponent,
  FpcConfirmDialogComponent,
  FpcDataTableComponent,
  FpcEmptyStateComponent,
  FpcFormFieldComponent,
  FpcModalComponent,
  FpcModalFooterDirective,
  FpcPageHeaderComponent,
  FpcTabComponent,
  FpcTabGroupComponent,
  FpcTableCellDirective,
  type FpcMenuItem,
  type FpcTableColumn,
} from '@forepath/shared/frontend/ui-components';
import { CLIPBOARD, NOTIFY } from '@forepath/shared/frontend/util-contributor-ui';
import { timer } from 'rxjs';

import { AlertChannelCodeModalComponent } from '../../components/alert-channel-code-modal/alert-channel-code-modal.component';
import { AlertChannelModalComponent } from '../../components/alert-channel-modal/alert-channel-modal.component';
import { AlertHistoryComponent } from '../../components/alert-history/alert-history.component';
import { ALERTS_ADMIN_ROUTE_DATA_KEY, ALERTS_TEST_RELOAD_MS } from '../../constants/alert-manager.constants';
import { channelKindLabels, channelName } from '../../labels/alert-manager.labels';
import { channelState } from '../../labels/alert-states.labels';
import { AlertManagerFacade } from '../../state/alert-manager/alert-manager.facade';
import type { AlertMutation } from '../../types/alert-manager-state.types';
import type { AlertChannel } from '../../types/alert-manager.types';

/** Where alerts are sent (customers their own channels, admins those of customers), and the history of all services. */
@Component({
  selector: 'decabill-alert-channels-page',
  imports: [
    AlertChannelCodeModalComponent,
    AlertChannelModalComponent,
    AlertHistoryComponent,
    CustomerSelectDirective,
    FpcBadgeComponent,
    FpcButtonComponent,
    FpcConfirmDialogComponent,
    FpcDataTableComponent,
    FpcEmptyStateComponent,
    FpcFormFieldComponent,
    FpcModalComponent,
    FpcModalFooterDirective,
    FpcPageHeaderComponent,
    FpcTabComponent,
    FpcTabGroupComponent,
    FpcTableCellDirective,
    RouterLink,
  ],
  templateUrl: './alert-channels-page.component.html',
  host: { class: 'd-flex flex-column flex-grow-1 min-h-0' },
  changeDetection: ChangeDetectionStrategy.Eager,
})
export class AlertChannelsPageComponent implements OnInit {
  private readonly facade = inject(AlertManagerFacade);
  private readonly notify = inject(NOTIFY);
  private readonly clipboard = inject(CLIPBOARD);
  private readonly locale = inject(LOCALE_ID);
  private readonly destroyRef = inject(DestroyRef);

  readonly adminMode = inject(ActivatedRoute).snapshot.data?.[ALERTS_ADMIN_ROUTE_DATA_KEY] === true;
  readonly kinds = channelKindLabels();
  readonly channelName = channelName;
  readonly t = {
    title: $localize`:@@alert-manager-navChannels:Alert channels`,
    channels: $localize`:@@alert-manager-channels:Channels`,
    history: $localize`:@@alert-manager-history:History`,
    backToDashboard: $localize`:@@alert-manager-backToDashboard:Back to dashboard`,
    search: $localize`:@@alert-manager-search:Search`,
    empty: $localize`:@@alert-manager-noChannels:No channels yet.`,
    customer: $localize`:@@alert-manager-customer:Customer`,
    status: $localize`:@@alert-manager-status:Status`,
    name: $localize`:@@alert-manager-name:Name`,
    kind: $localize`:@@alert-manager-kind:Type`,
    address: $localize`:@@alert-manager-address:Address`,
    lastSent: $localize`:@@alert-manager-lastSent:Last message`,
    default: $localize`:@@alert-manager-default:Default`,
    create: $localize`:@@alert-manager-createChannel:Add channel`,
    edit: $localize`:@@alert-manager-edit:Edit`,
    test: $localize`:@@alert-manager-testChannel:Send test message`,
    testSent: $localize`:@@alert-manager-testQueued:The test message is being sent. The status of the channel shows the result.`,
    makeDefault: $localize`:@@alert-manager-makeDefault:Use as default`,
    defaultSet: $localize`:@@alert-manager-defaultSet:The default channel was changed.`,
    confirmAction: $localize`:@@alert-manager-confirmAddress:Confirm address`,
    rotate: $localize`:@@alert-manager-rotateSecret:New signing secret`,
    rotateText: $localize`:@@alert-manager-rotateSecretText:The current secret ends at once. Your receiver has to know the new one before it accepts messages again.`,
    secretTitle: $localize`:@@alert-manager-signingSecret:Signing secret`,
    secretText: $localize`:@@alert-manager-signingSecretText:Your receiver checks with this secret that a message comes from us. It is shown only now.`,
    copy: $localize`:@@alert-manager-copy:Copy`,
    delete: $localize`:@@alert-manager-deleteChannel:Delete channel`,
    deleteText: $localize`:@@alert-manager-deleteChannelText:Alerts that only use this channel are sent to the default channel from now on.`,
    deleted: $localize`:@@alert-manager-channelDeleted:The channel was deleted.`,
  };

  readonly view = signal<'channels' | 'history'>('channels');
  private readonly channels = toSignal(this.facade.list$('channels'));
  readonly rows = computed(() => this.channels()?.items ?? []);
  readonly loading = computed(() => this.channels()?.isLoading ?? false);
  readonly error = computed(() => this.channels()?.error ?? null);
  readonly searchQuery = signal('');
  readonly userId = signal('');
  readonly filtersOpen = signal(false);
  readonly selected = signal<AlertChannel | null>(null);
  readonly formOpen = signal(false);
  readonly codeOpen = signal(false);
  readonly rotateOpen = signal(false);
  readonly secretOpen = signal(false);
  readonly secret = signal('');
  readonly deleteOpen = signal(false);

  readonly columns: FpcTableColumn<AlertChannel>[] = [
    {
      id: 'state',
      label: this.t.status,
      type: 'state',
      value: (row) => channelState(row).label,
      state: (row) => channelState(row),
    },
    { id: 'name', label: this.t.name, value: channelName, required: true },
    { id: 'kind', label: this.t.kind, value: (row) => this.kinds[row.kind] },
    { id: 'address', label: this.t.address, value: (row) => row.address ?? '' },
    {
      id: 'lastSent',
      label: this.t.lastSent,
      value: (row) => (row.lastSentAt ? formatDate(row.lastSentAt, 'medium', this.locale) : ''),
    },
  ];

  constructor() {
    this.destroyRef.onDestroy(() => this.facade.clear());
  }

  readonly rowMenu = (row: AlertChannel): FpcMenuItem[] => [
    { id: 'edit', label: this.t.edit, icon: 'pencil' },
    row.confirmed
      ? { id: 'test', label: this.t.test, icon: 'send' }
      : { id: 'confirm', label: this.t.confirmAction, icon: 'check-circle' },
    { id: 'default', label: this.t.makeDefault, icon: 'star', disabled: row.isDefault || !row.confirmed },
    ...(row.kind === 'webhook' ? [{ id: 'rotate', label: this.t.rotate, icon: 'key' }] : []),
    ...(row.kind === 'login_email'
      ? []
      : [{ id: 'delete', label: this.t.delete, icon: 'trash', danger: true, dividerBefore: true }]),
  ];

  ngOnInit(): void {
    this.reload();
  }

  reload(): void {
    this.facade.load({ kind: 'channels', adminMode: this.adminMode, userId: this.userId() });
  }

  filterCustomer(userId: string): void {
    this.userId.set(userId);
    this.reload();
  }

  openForm(channel: AlertChannel | null): void {
    this.selected.set(channel);
    this.formOpen.set(true);
  }

  onRowAction(row: AlertChannel, action: string): void {
    this.selected.set(row);

    switch (action) {
      case 'edit':
        this.openForm(row);
        break;
      case 'test':
        this.run({ type: 'testChannel', channelId: row.id }, this.t.testSent, () =>
          timer(ALERTS_TEST_RELOAD_MS)
            .pipe(takeUntilDestroyed(this.destroyRef))
            .subscribe(() => this.reload()),
        );
        break;
      case 'confirm':
        this.openCode(row);
        break;
      case 'default':
        this.run({ type: 'setDefaultChannel', channelId: row.id }, this.t.defaultSet);
        break;
      case 'rotate':
        this.rotateOpen.set(true);
        break;
      case 'delete':
        this.deleteOpen.set(true);
        break;
    }
  }

  /** A new webhook shows its secret, a new email asks for its code. */
  continueWith(saved: AlertChannel): void {
    this.reload();

    if (saved.signingSecret) this.showSecret(saved.signingSecret);
    else if (!saved.confirmed) this.openCode(saved);
  }

  openCode(channel: AlertChannel): void {
    this.selected.set(channel);
    this.codeOpen.set(true);
  }

  rotateSecret(): void {
    const channel = this.selected();

    this.rotateOpen.set(false);

    if (!channel) return;

    this.facade
      .run({ type: 'rotateSecret', channelId: channel.id }, this.adminMode)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(({ error, channel: updated }) => {
        if (error) this.notify.error(error);
        else this.showSecret(updated?.signingSecret ?? '');
      });
  }

  copySecret(): void {
    this.clipboard.copy(this.secret());
  }

  closeSecret(): void {
    this.secretOpen.set(false);
    this.secret.set('');
  }

  confirmDelete(): void {
    const channel = this.selected();

    this.deleteOpen.set(false);

    if (channel) this.run({ type: 'deleteChannel', channelId: channel.id }, this.t.deleted);
  }

  private showSecret(secret: string): void {
    this.secret.set(secret);
    this.secretOpen.set(true);
  }

  private run(mutation: AlertMutation, message: string, done?: () => void): void {
    this.facade
      .run(mutation, this.adminMode)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(({ error }) => {
        if (error) {
          this.notify.error(error);

          return;
        }

        this.notify.success(message);
        this.reload();
        done?.();
      });
  }
}
