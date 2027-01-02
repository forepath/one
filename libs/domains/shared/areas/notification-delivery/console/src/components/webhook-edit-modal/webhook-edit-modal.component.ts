import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  linkedSignal,
  type OnInit,
  output,
  signal,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import type { Webhook, WebhookInput } from '@forepath/notification-delivery-api';
import {
  FpcAlertComponent,
  FpcButtonComponent,
  FpcConflictDialogComponent,
  FpcModalComponent,
  FpcModalFooterDirective,
} from '@forepath/shared/frontend/ui-components';
import { applyMyChanges, findDifferences } from '@forepath/shared/frontend/util-versions';

import { WEBHOOK_WORKSPACES } from '../../constants/webhooks.tokens';
import { toConflictRow } from '../../labels/webhook-fields.labels';
import type { WebhookFormValue } from '../../types/webhooks.types';
import { isWebhookFormValid, toWebhookForm, toWebhookInput } from '../../utils/webhook-form.utils';
import { WebhookFormComponent } from '../webhook-form/webhook-form.component';

/** Changes a webhook. When somebody else was faster, it shows both versions. */
@Component({
  selector: 'shared-webhook-edit-modal',
  imports: [
    FormsModule,
    FpcAlertComponent,
    FpcButtonComponent,
    FpcConflictDialogComponent,
    FpcModalComponent,
    FpcModalFooterDirective,
    WebhookFormComponent,
  ],
  templateUrl: './webhook-edit-modal.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class WebhookEditModalComponent implements OnInit {
  private readonly hasWorkspaces = inject(WEBHOOK_WORKSPACES) !== null;

  /** As it was when the form was opened. */
  readonly webhook = input.required<Webhook>();
  readonly eventTypes = input.required<readonly string[]>();
  readonly eventsLoading = input(false);
  readonly saving = input(false);
  readonly error = input<string | null>(null);
  readonly conflict = input<Webhook | null>(null);

  readonly saved = output<{ webhook: Webhook; changes: WebhookInput }>();
  readonly conflictClosed = output<void>();
  readonly closed = output<void>();

  /** What the input is based on. */
  private readonly base = linkedSignal(() => this.webhook());
  private readonly differences = computed(() => {
    const conflict = this.conflict();

    return conflict && this.compare(toWebhookForm(conflict));
  });
  protected readonly form = signal(toWebhookForm(null));
  protected readonly isValid = computed(() => isWebhookFormValid(this.form(), this.base().hasAuthValue));
  protected readonly conflictRows = computed(() => this.differences()?.map(toConflictRow) ?? null);

  ngOnInit(): void {
    this.form.set(toWebhookForm(this.webhook()));
  }

  protected save(): void {
    if (this.isValid()) {
      this.saved.emit({ webhook: this.base(), changes: toWebhookInput(this.form(), this.hasWorkspaces) });
    }
  }

  protected applyMine(): void {
    const differences = this.differences();

    if (differences) this.continueWith((current) => applyMyChanges(current, differences));
  }

  protected discardMine(): void {
    this.continueWith((current) => current);
  }

  private continueWith(fill: (current: WebhookFormValue) => WebhookFormValue): void {
    const conflict = this.conflict();

    if (!conflict) return;

    const form = fill(toWebhookForm(conflict));

    this.base.set(conflict);
    this.form.set(form);
    this.conflictClosed.emit();
  }

  private compare(current: WebhookFormValue): ReturnType<typeof findDifferences<WebhookFormValue>> {
    const fields = Object.keys(current) as (keyof WebhookFormValue)[];

    return findDifferences(toWebhookForm(this.base()), this.form(), current, fields);
  }
}
