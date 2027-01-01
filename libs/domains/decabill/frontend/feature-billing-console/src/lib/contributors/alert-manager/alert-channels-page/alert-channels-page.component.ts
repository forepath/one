import { formatDate } from '@angular/common';
import { ChangeDetectionStrategy, Component, DestroyRef, LOCALE_ID, OnInit, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { NotifyService } from '@forepath/shared/frontend/data-access-notification-center';
import {
  FpcAlertComponent,
  FpcBadgeComponent,
  FpcButtonComponent,
  FpcConfirmDialogComponent,
  FpcDataTableComponent,
  FpcEmptyStateComponent,
  FpcFormControlComponent,
  FpcFormFieldComponent,
  FpcFormSwitchComponent,
  FpcItemCardComponent,
  FpcModalComponent,
  FpcModalFooterDirective,
  FpcPageHeaderComponent,
  FpcTabComponent,
  FpcTabGroupComponent,
  FpcTableCellDirective,
  type FpcMenuItem,
  type FpcTableColumn,
} from '@forepath/shared/frontend/ui-components';
import { type Observable, timer } from 'rxjs';

import { BillingAdminUserSelectComponent } from '../../../billing-admin-user-select/billing-admin-user-select.component';
import { AlertHistoryComponent } from '../alert-history/alert-history.component';
import { ALERTS_ADMIN_ROUTE_DATA_KEY, ALERTS_TEST_RELOAD_MS } from '../alert-manager.constants';
import { alertErrorMessage, channelKindLabels, channelName, channelState } from '../alert-manager.labels';
import { AlertManagerService } from '../alert-manager.service';
import type { AlertChannel, AlertChannelInput, AlertChannelKind } from '../alert-manager.types';

type View = 'channels' | 'history';

export interface AlertChannelForm {
  userId: string;
  kind: AlertChannelKind;
  name: string;
  email: string;
  url: string;
  enabled: boolean;
  sendResolved: boolean;
}

export function channelForm(channel: AlertChannel | null): AlertChannelForm {
  return {
    userId: channel?.userId ?? '',
    kind: channel?.kind ?? 'email',
    name: channel ? channelName(channel) : '',
    email: channel?.kind === 'email' ? (channel.address ?? '') : '',
    // Stored addresses are never sent to the console: empty keeps the stored one.
    url: '',
    enabled: channel?.enabled ?? true,
    sendResolved: channel?.sendResolved ?? true,
  };
}

/** Only what the kind has; for existing channels only a new address. */
export function channelInput(form: AlertChannelForm, channel: AlertChannel | null, admin: boolean): AlertChannelInput {
  const address =
    form.kind === 'email' ? { email: form.email.trim() } : form.url.trim() ? { url: form.url.trim() } : {};

  if (!channel) {
    return {
      kind: form.kind,
      name: form.name.trim(),
      ...address,
      sendResolved: form.sendResolved,
      ...(admin ? { userId: form.userId } : {}),
    };
  }

  const switches = { enabled: form.enabled, sendResolved: form.sendResolved };

  if (channel.kind === 'login_email') return switches;

  return {
    name: form.name.trim(),
    ...('email' in address && address.email === channel.address ? {} : address),
    ...switches,
  };
}

/** Where alerts are sent (customers their own channels, admins those of customers), and the history of all services. */
@Component({
  selector: 'framework-alert-channels-page',
  standalone: true,
  imports: [
    AlertHistoryComponent,
    BillingAdminUserSelectComponent,
    FormsModule,
    FpcAlertComponent,
    FpcBadgeComponent,
    FpcButtonComponent,
    FpcConfirmDialogComponent,
    FpcDataTableComponent,
    FpcEmptyStateComponent,
    FpcFormControlComponent,
    FpcFormFieldComponent,
    FpcFormSwitchComponent,
    FpcItemCardComponent,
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
  private readonly service = inject(AlertManagerService);
  private readonly notify = inject(NotifyService);
  private readonly locale = inject(LOCALE_ID);
  private readonly destroyRef = inject(DestroyRef);

  readonly adminMode = inject(ActivatedRoute).snapshot.data?.[ALERTS_ADMIN_ROUTE_DATA_KEY] === true;
  readonly kinds = channelKindLabels();
  readonly kindOptions = (Object.entries(this.kinds) as Array<[AlertChannelKind, string]>).filter(
    ([kind]) => kind !== 'login_email',
  );
  readonly channelName = channelName;
  readonly t = {
    title: $localize`:@@featureAlerts-navChannels:Alert channels`,
    channels: $localize`:@@featureAlerts-channels:Channels`,
    history: $localize`:@@featureAlerts-history:History`,
    backToDashboard: $localize`:@@featureAlerts-backToDashboard:Back to dashboard`,
    search: $localize`:@@featureAlerts-search:Search`,
    empty: $localize`:@@featureAlerts-noChannels:No channels yet.`,
    customer: $localize`:@@featureAlerts-customer:Customer`,
    status: $localize`:@@featureAlerts-status:Status`,
    name: $localize`:@@featureAlerts-name:Name`,
    kind: $localize`:@@featureAlerts-kind:Type`,
    address: $localize`:@@featureAlerts-address:Address`,
    lastSent: $localize`:@@featureAlerts-lastSent:Last message`,
    default: $localize`:@@featureAlerts-default:Default`,
    create: $localize`:@@featureAlerts-createChannel:Add channel`,
    edit: $localize`:@@featureAlerts-edit:Edit`,
    editTitle: $localize`:@@featureAlerts-editChannel:Edit channel`,
    channel: $localize`:@@featureAlerts-channel:Channel`,
    email: $localize`:@@featureAlerts-emailAddress:Email address`,
    emailHint: $localize`:@@featureAlerts-emailHint:A code is sent to this address. The channel is used once the code is entered here.`,
    loginEmailText: $localize`:@@featureAlerts-loginEmailText:Messages go to the login email of the account. If it changes, this channel follows.`,
    url: $localize`:@@featureAlerts-url:Address (https)`,
    urlHintWebhook: $localize`:@@featureAlerts-urlHintWebhook:Every alert is sent as a signed JSON request.`,
    urlHintChat: $localize`:@@featureAlerts-urlHintChat:The address of an incoming webhook of the chat.`,
    urlStored: $localize`:@@featureAlerts-urlStored:Stored, leave empty to keep it`,
    enabled: $localize`:@@featureAlerts-enabled:Switched on`,
    sendResolved: $localize`:@@featureAlerts-sendResolved:Also report when an alert is over`,
    test: $localize`:@@featureAlerts-testChannel:Send test message`,
    testSent: $localize`:@@featureAlerts-testQueued:The test message is being sent. The status of the channel shows the result.`,
    makeDefault: $localize`:@@featureAlerts-makeDefault:Use as default`,
    defaultSet: $localize`:@@featureAlerts-defaultSet:The default channel was changed.`,
    confirmAction: $localize`:@@featureAlerts-confirmAddress:Confirm address`,
    confirmText: $localize`:@@featureAlerts-confirmText:Enter the code that was sent to this address:`,
    code: $localize`:@@featureAlerts-code:Code`,
    resend: $localize`:@@featureAlerts-resendCode:Send a new code`,
    resent: $localize`:@@featureAlerts-codeSent:A code was sent. It is valid for 15 minutes.`,
    confirmed: $localize`:@@featureAlerts-addressConfirmed:The address is confirmed.`,
    rotate: $localize`:@@featureAlerts-rotateSecret:New signing secret`,
    rotateText: $localize`:@@featureAlerts-rotateSecretText:The current secret ends at once. Your receiver has to know the new one before it accepts messages again.`,
    secretTitle: $localize`:@@featureAlerts-signingSecret:Signing secret`,
    secretText: $localize`:@@featureAlerts-signingSecretText:Your receiver checks with this secret that a message comes from us. It is shown only now.`,
    copy: $localize`:@@featureAlerts-copy:Copy`,
    copied: $localize`:@@featureAlerts-copied:Copied to the clipboard.`,
    delete: $localize`:@@featureAlerts-deleteChannel:Delete channel`,
    deleteText: $localize`:@@featureAlerts-deleteChannelText:Alerts that only use this channel are sent to the default channel from now on.`,
    deleted: $localize`:@@featureAlerts-channelDeleted:The channel was deleted.`,
    saved: $localize`:@@featureAlerts-channelSaved:The channel was saved.`,
    save: $localize`:@@featureAlerts-save:Save`,
    confirm: $localize`:@@featureAlerts-confirm:Confirm`,
  };

  readonly view = signal<View>('channels');
  readonly rows = signal<AlertChannel[]>([]);
  readonly loading = signal(false);
  readonly error = signal<string | null>(null);
  readonly searchQuery = signal('');
  readonly userId = signal('');
  readonly filtersOpen = signal(false);
  readonly selected = signal<AlertChannel | null>(null);
  readonly formOpen = signal(false);
  readonly formError = signal<string | null>(null);
  readonly codeOpen = signal(false);
  readonly codeError = signal<string | null>(null);
  readonly rotateOpen = signal(false);
  readonly secretOpen = signal(false);
  readonly secret = signal('');
  readonly deleteOpen = signal(false);
  readonly busy = signal(false);
  form = channelForm(null);
  code = '';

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
    this.loading.set(true);
    this.service
      .channels(this.adminMode, this.userId())
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (rows) => {
          this.loading.set(false);
          this.error.set(null);
          this.rows.set(rows);
        },
        error: (error: unknown) => {
          this.loading.set(false);
          this.error.set(alertErrorMessage(error));
        },
      });
  }

  filterCustomer(userId: string): void {
    this.userId.set(userId);
    this.reload();
  }

  openForm(channel: AlertChannel | null): void {
    this.selected.set(channel);
    this.form = channelForm(channel);

    if (!channel) this.form.userId = this.userId();

    this.formError.set(null);
    this.formOpen.set(true);
  }

  onRowAction(row: AlertChannel, action: string): void {
    this.selected.set(row);

    switch (action) {
      case 'edit':
        this.openForm(row);
        break;
      case 'test':
        this.run(this.service.testChannel(row.id, this.adminMode), this.t.testSent, () =>
          timer(ALERTS_TEST_RELOAD_MS)
            .pipe(takeUntilDestroyed(this.destroyRef))
            .subscribe(() => this.reload()),
        );
        break;
      case 'confirm':
        this.openCode(row);
        break;
      case 'default':
        this.run(this.service.setDefaultChannel(row.id, this.adminMode), this.t.defaultSet);
        break;
      case 'rotate':
        this.rotateOpen.set(true);
        break;
      case 'delete':
        this.deleteOpen.set(true);
        break;
    }
  }

  canSave(): boolean {
    const channel = this.selected();
    const { form } = this;

    if (channel?.kind === 'login_email') return true;

    const hasAddress = form.kind === 'email' ? !!form.email.trim() : !!form.url.trim() || !!channel;

    return !!form.name.trim() && hasAddress && (!this.adminMode || !!channel || !!form.userId);
  }

  save(): void {
    const channel = this.selected();
    const input = channelInput(this.form, channel, this.adminMode);

    this.busy.set(true);
    this.formError.set(null);
    (channel
      ? this.service.updateChannel(channel.id, input, this.adminMode)
      : this.service.createChannel(input, this.adminMode)
    )
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (saved) => {
          this.busy.set(false);
          this.formOpen.set(false);
          this.notify.success(this.t.saved);
          this.reload();

          if (saved.signingSecret) this.showSecret(saved.signingSecret);
          else if (!saved.confirmed) this.openCode(saved);
        },
        error: (error: unknown) => {
          this.busy.set(false);
          this.formError.set(alertErrorMessage(error));
        },
      });
  }

  openCode(channel: AlertChannel): void {
    this.selected.set(channel);
    this.code = '';
    this.codeError.set(null);
    this.codeOpen.set(true);
  }

  requestCode(): void {
    const channel = this.selected();

    if (!channel) return;

    this.codeError.set(null);
    this.service
      .requestCode(channel.id, this.adminMode)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => this.notify.success(this.t.resent),
        error: (error: unknown) => this.codeError.set(alertErrorMessage(error)),
      });
  }

  confirmCode(): void {
    const channel = this.selected();

    if (!channel || !this.code.trim()) return;

    this.busy.set(true);
    this.codeError.set(null);
    this.service
      .confirmChannel(channel.id, this.code.trim(), this.adminMode)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.busy.set(false);
          this.codeOpen.set(false);
          this.notify.success(this.t.confirmed);
          this.reload();
        },
        error: (error: unknown) => {
          this.busy.set(false);
          this.codeError.set(alertErrorMessage(error));
        },
      });
  }

  rotateSecret(): void {
    const channel = this.selected();

    this.rotateOpen.set(false);

    if (!channel) return;

    this.service
      .rotateSecret(channel.id, this.adminMode)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (updated) => this.showSecret(updated.signingSecret ?? ''),
        error: (error: unknown) => this.notify.error(alertErrorMessage(error)),
      });
  }

  async copySecret(): Promise<void> {
    try {
      await navigator.clipboard.writeText(this.secret());
      this.notify.success(this.t.copied);
    } catch {
      // Not allowed by the browser: the secret can be selected by hand.
    }
  }

  closeSecret(): void {
    this.secretOpen.set(false);
    this.secret.set('');
  }

  confirmDelete(): void {
    const channel = this.selected();

    this.deleteOpen.set(false);

    if (channel) this.run(this.service.deleteChannel(channel.id, this.adminMode), this.t.deleted);
  }

  private showSecret(secret: string): void {
    this.secret.set(secret);
    this.secretOpen.set(true);
  }

  private run(request: Observable<unknown>, message: string, done?: () => void): void {
    request.pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: () => {
        this.notify.success(message);
        this.reload();
        done?.();
      },
      error: (error: unknown) => this.notify.error(alertErrorMessage(error)),
    });
  }
}
