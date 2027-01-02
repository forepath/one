import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  effect,
  inject,
  input,
  model,
  output,
  signal,
  untracked,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { CustomerSelectDirective } from '@forepath/decabill/frontend/util-contributor-host';
import {
  FpcAlertComponent,
  FpcButtonComponent,
  FpcFormControlComponent,
  FpcFormFieldComponent,
  FpcFormSwitchComponent,
  FpcItemCardComponent,
  FpcModalComponent,
  FpcModalFooterDirective,
} from '@forepath/shared/frontend/ui-components';
import { NOTIFY } from '@forepath/shared/frontend/util-contributor-ui';

import { channelKindLabels } from '../../labels/alert-manager.labels';
import { AlertManagerFacade } from '../../state/alert-manager/alert-manager.facade';
import type { AlertChannel, AlertChannelKind } from '../../types/alert-manager.types';
import { channelForm, channelInput } from '../../utils/alert-channel-form.utils';

/** Creates and changes a channel. */
@Component({
  selector: 'decabill-alert-channel-modal',
  imports: [
    CustomerSelectDirective,
    FormsModule,
    FpcAlertComponent,
    FpcButtonComponent,
    FpcFormControlComponent,
    FpcFormFieldComponent,
    FpcFormSwitchComponent,
    FpcItemCardComponent,
    FpcModalComponent,
    FpcModalFooterDirective,
  ],
  templateUrl: './alert-channel-modal.component.html',
  // The form is a plain object the fields write to.
  changeDetection: ChangeDetectionStrategy.Eager,
})
export class AlertChannelModalComponent {
  private readonly facade = inject(AlertManagerFacade);
  private readonly notify = inject(NOTIFY);
  private readonly destroyRef = inject(DestroyRef);

  readonly open = model(false);
  readonly channel = input<AlertChannel | null>(null);
  readonly adminMode = input(false);
  /** Customer of a new channel (filter of the admin page). */
  readonly defaultUserId = input('');
  /** The stored channel: new webhooks with their signing secret, new emails unconfirmed. */
  readonly saved = output<AlertChannel>();

  readonly kindOptions = (Object.entries(channelKindLabels()) as Array<[AlertChannelKind, string]>).filter(
    ([kind]) => kind !== 'login_email',
  );
  readonly t = {
    customer: $localize`:@@alert-manager-customer:Customer`,
    name: $localize`:@@alert-manager-name:Name`,
    kind: $localize`:@@alert-manager-kind:Type`,
    create: $localize`:@@alert-manager-createChannel:Add channel`,
    editTitle: $localize`:@@alert-manager-editChannel:Edit channel`,
    channel: $localize`:@@alert-manager-channel:Channel`,
    email: $localize`:@@alert-manager-emailAddress:Email address`,
    emailHint: $localize`:@@alert-manager-emailHint:A code is sent to this address. The channel is used once the code is entered here.`,
    loginEmailText: $localize`:@@alert-manager-loginEmailText:Messages go to the login email of the account. If it changes, this channel follows.`,
    url: $localize`:@@alert-manager-url:Address (https)`,
    urlHintWebhook: $localize`:@@alert-manager-urlHintWebhook:Every alert is sent as a signed JSON request.`,
    urlHintChat: $localize`:@@alert-manager-urlHintChat:The address of an incoming webhook of the chat.`,
    urlStored: $localize`:@@alert-manager-urlStored:Stored, leave empty to keep it`,
    enabled: $localize`:@@alert-manager-enabled:Switched on`,
    sendResolved: $localize`:@@alert-manager-sendResolved:Also report when an alert is over`,
    saved: $localize`:@@alert-manager-channelSaved:The channel was saved.`,
    save: $localize`:@@alert-manager-save:Save`,
  };

  readonly busy = signal(false);
  readonly error = signal<string | null>(null);
  form = channelForm(null);

  constructor() {
    effect(() => {
      if (!this.open()) return;

      const channel = this.channel();

      untracked(() => {
        this.form = channelForm(channel);

        if (!channel) this.form.userId = this.defaultUserId();

        this.error.set(null);
      });
    });
  }

  canSave(): boolean {
    const channel = this.channel();
    const { form } = this;

    if (channel?.kind === 'login_email') return true;

    const hasAddress = form.kind === 'email' ? !!form.email.trim() : !!form.url.trim() || !!channel;

    return !!form.name.trim() && hasAddress && (!this.adminMode() || !!channel || !!form.userId);
  }

  save(): void {
    const channel = this.channel();
    const input = channelInput(this.form, channel, this.adminMode());

    this.busy.set(true);
    this.error.set(null);
    this.facade
      .run(
        channel
          ? { type: 'updateChannel', channelId: channel.id, channel: input }
          : { type: 'createChannel', channel: input },
        this.adminMode(),
      )
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(({ error, channel: saved }) => {
        this.busy.set(false);
        this.error.set(error);

        if (!saved) return;

        this.open.set(false);
        this.notify.success(this.t.saved);
        this.saved.emit(saved);
      });
  }
}
