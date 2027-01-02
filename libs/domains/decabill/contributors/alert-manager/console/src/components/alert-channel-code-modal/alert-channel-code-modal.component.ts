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
import {
  FpcAlertComponent,
  FpcButtonComponent,
  FpcFormControlComponent,
  FpcFormFieldComponent,
  FpcModalComponent,
  FpcModalFooterDirective,
} from '@forepath/shared/frontend/ui-components';
import { NOTIFY } from '@forepath/shared/frontend/util-contributor-ui';

import { AlertManagerFacade } from '../../state/alert-manager/alert-manager.facade';
import type { AlertChannel } from '../../types/alert-manager.types';

/** Confirms the address of an email channel with the code that was sent to it. */
@Component({
  selector: 'decabill-alert-channel-code-modal',
  imports: [
    FormsModule,
    FpcAlertComponent,
    FpcButtonComponent,
    FpcFormControlComponent,
    FpcFormFieldComponent,
    FpcModalComponent,
    FpcModalFooterDirective,
  ],
  templateUrl: './alert-channel-code-modal.component.html',
  changeDetection: ChangeDetectionStrategy.Eager,
})
export class AlertChannelCodeModalComponent {
  private readonly facade = inject(AlertManagerFacade);
  private readonly notify = inject(NOTIFY);
  private readonly destroyRef = inject(DestroyRef);

  readonly open = model(false);
  readonly channel = input<AlertChannel | null>(null);
  readonly adminMode = input(false);
  readonly confirmed = output<void>();

  readonly t = {
    confirmAction: $localize`:@@alert-manager-confirmAddress:Confirm address`,
    confirmText: $localize`:@@alert-manager-confirmText:Enter the code that was sent to this address:`,
    code: $localize`:@@alert-manager-code:Code`,
    resend: $localize`:@@alert-manager-resendCode:Send a new code`,
    resent: $localize`:@@alert-manager-codeSent:A code was sent. It is valid for 15 minutes.`,
    confirmed: $localize`:@@alert-manager-addressConfirmed:The address is confirmed.`,
    confirm: $localize`:@@alert-manager-confirm:Confirm`,
  };

  readonly busy = signal(false);
  readonly error = signal<string | null>(null);
  code = '';

  constructor() {
    effect(() => {
      if (!this.open()) return;

      untracked(() => {
        this.code = '';
        this.error.set(null);
      });
    });
  }

  requestCode(): void {
    const channel = this.channel();

    if (!channel) return;

    this.error.set(null);
    this.facade
      .run({ type: 'requestCode', channelId: channel.id }, this.adminMode())
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(({ error }) => {
        this.error.set(error);

        if (!error) this.notify.success(this.t.resent);
      });
  }

  confirmCode(): void {
    const channel = this.channel();

    if (!channel || !this.code.trim()) return;

    this.busy.set(true);
    this.error.set(null);
    this.facade
      .run({ type: 'confirmChannel', channelId: channel.id, code: this.code.trim() }, this.adminMode())
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(({ error }) => {
        this.busy.set(false);
        this.error.set(error);

        if (error) return;

        this.open.set(false);
        this.notify.success(this.t.confirmed);
        this.confirmed.emit();
      });
  }
}
