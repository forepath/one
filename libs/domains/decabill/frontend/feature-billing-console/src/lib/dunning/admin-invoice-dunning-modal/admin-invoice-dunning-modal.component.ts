import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  effect,
  inject,
  input,
  model,
  output,
  signal,
  untracked,
} from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import {
  AdminDunningService,
  BillingCapabilitiesFacade,
  DUNNING_NOTE_MAX_LENGTH,
  type DunningNotice,
  type InvoiceDunning,
} from '@forepath/decabill/frontend/data-access-billing-console';
import { NotifyService } from '@forepath/shared/frontend/data-access-notification-center';
import {
  FpcAlertComponent,
  FpcButtonComponent,
  FpcEmptyStateComponent,
  FpcFormControlComponent,
  FpcFormFieldComponent,
  FpcItemCardComponent,
  FpcModalComponent,
  FpcModalFooterDirective,
} from '@forepath/shared/frontend/ui-components';
import { saveFile } from '@forepath/shared/frontend/util-download';
import { finalize, type Observable, switchMap } from 'rxjs';

import {
  DeliveryChoiceComponent,
  type DeliveryChoice,
} from '../../document-delivery/delivery-choice/delivery-choice.component';
import { dunningErrorMessage, todayIsoDate } from '../dunning.util';
import {
  InvoiceDunningSummaryComponent,
  type DunningNoticeActionEvent,
} from '../invoice-dunning-summary/invoice-dunning-summary.component';

/** Forms of the modal; `null` shows the dunning state with the action buttons. */
export type InvoiceDunningForm = 'issue' | 'pause' | 'waive' | 'handover' | 'mark-sent' | 'customer-block';

/**
 * Dunning of one invoice for admins and managers (admin invoices page, Administration → Dunning): the state, charges
 * and notices, plus the actions the case allows (issue the next notice, pause / resume, waive charges, hand over to
 * collection) and sending unsent notices (email, letter, mark as sent).
 */
@Component({
  selector: 'framework-admin-invoice-dunning-modal',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FormsModule,
    DeliveryChoiceComponent,
    FpcAlertComponent,
    FpcButtonComponent,
    FpcEmptyStateComponent,
    FpcFormControlComponent,
    FpcFormFieldComponent,
    FpcItemCardComponent,
    FpcModalComponent,
    FpcModalFooterDirective,
    InvoiceDunningSummaryComponent,
  ],
  templateUrl: './admin-invoice-dunning-modal.component.html',
})
export class AdminInvoiceDunningModalComponent {
  private readonly service = inject(AdminDunningService);
  private readonly capabilities = inject(BillingCapabilitiesFacade);
  private readonly destroyRef = inject(DestroyRef);
  private readonly notify = inject(NotifyService);

  readonly open = model(false);
  readonly invoiceId = input<string | null>(null);
  /** Invoice number (or a placeholder) for the title. */
  readonly invoiceLabel = input('');
  /** Opens straight into a form (row actions of the Dunning page). */
  readonly startWith = input<InvoiceDunningForm | null>(null);
  /** Owner of the invoice (the dunning view has no user id): enables excluding the customer from dunning. */
  readonly userId = input<string | null>(null);
  /** After every successful change (lists reload). */
  readonly changed = output<InvoiceDunning | null>();

  readonly postalAvailable = toSignal(this.capabilities.postalDeliveryAvailable$, { initialValue: false });
  readonly noteMaxLength = DUNNING_NOTE_MAX_LENGTH;
  readonly excludeCustomerLabel = $localize`:@@featureDunningModal-excludeCustomer:Exclude customer from dunning`;
  readonly includeCustomerLabel = $localize`:@@featureDunningModal-includeCustomer:Include customer in dunning again`;

  readonly dunning = signal<InvoiceDunning | null>(null);
  readonly loading = signal(false);
  readonly busy = signal(false);
  readonly error = signal<string | null>(null);
  readonly form = signal<InvoiceDunningForm | null>(null);

  // Form values (template-driven).
  issueChannel: DeliveryChoice = 'email';
  pauseUntil = '';
  pauseReason = '';
  waiveNote = '';
  markSentDate = todayIsoDate();
  readonly markSentNotice = signal<DunningNotice | null>(null);

  readonly title = computed(() =>
    this.invoiceLabel()
      ? $localize`:@@featureDunningModal-titleWithInvoice:Dunning of ${this.invoiceLabel()}:invoice:`
      : $localize`:@@featureDunningModal-title:Dunning`,
  );
  readonly actions = computed(() => this.dunning()?.actions ?? null);
  readonly hasDunning = computed(() => !!this.dunning()?.status);
  readonly customerBlocked = computed(() => this.dunning()?.customerDunningBlocked === true);
  readonly canToggleCustomerBlock = computed(() => !!this.userId() && !!this.dunning());
  readonly today = todayIsoDate();

  constructor() {
    effect(() => {
      const open = this.open();
      const invoiceId = this.invoiceId();

      if (!open || !invoiceId) return;

      untracked(() => {
        this.form.set(this.startWith());
        this.error.set(null);
        this.resetForms();
        this.load(invoiceId);
      });
    });
  }

  showForm(form: InvoiceDunningForm | null): void {
    this.error.set(null);
    this.form.set(form);
  }

  onNoticeAction(event: DunningNoticeActionEvent): void {
    const { notice, action } = event;

    if (action === 'download') {
      this.service
        .downloadNoticePdf(notice.id)
        .pipe(takeUntilDestroyed(this.destroyRef))
        .subscribe({
          next: (blob) => saveFile(blob, `${notice.number}.pdf`),
          error: (error) => this.error.set(dunningErrorMessage(error)),
        });
    } else if (action === 'send-email') {
      this.run(
        this.service.sendNoticeEmail(notice.id),
        $localize`:@@featureDunningModal-sentEmail:The notice is being emailed; follow it on the Spooler page.`,
        true,
      );
    } else if (action === 'send-letter' && this.postalAvailable()) {
      this.run(
        this.service.sendNoticeLetter(notice.id),
        $localize`:@@featureDunningModal-sentLetter:The notice is being sent as a letter; follow it on the Spooler page.`,
        true,
      );
    } else if (action === 'mark-sent') {
      this.markSentNotice.set(notice);
      this.markSentDate = todayIsoDate();
      this.showForm('mark-sent');
    }
  }

  resume(): void {
    const id = this.invoiceId();

    if (!id || !this.actions()?.canResume) return;

    this.run(this.service.resume(id), $localize`:@@featureDunningModal-resumed:Dunning resumed.`);
  }

  submit(): void {
    const id = this.invoiceId();
    const form = this.form();

    if (!id || !form) return;

    switch (form) {
      case 'issue':
        this.issue(id);
        break;
      case 'pause':
        this.run(
          this.service.pause(id, {
            ...(this.pauseUntil ? { until: this.pauseUntil } : {}),
            ...(this.pauseReason.trim() ? { reason: this.pauseReason.trim() } : {}),
          }),
          $localize`:@@featureDunningModal-paused:Dunning paused.`,
        );
        break;
      case 'waive':
        this.run(
          this.service.waiveCharges(id, this.waiveNote.trim() || undefined),
          $localize`:@@featureDunningModal-waived:Open charges waived.`,
        );
        break;
      case 'handover':
        this.run(
          this.service.handOver(id),
          $localize`:@@featureDunningModal-handedOver:The invoice was handed over to collection.`,
          true,
        );
        break;

      case 'customer-block': {
        const userId = this.userId();
        const blocked = !this.customerBlocked();

        if (userId) {
          this.run(
            this.service.setCustomerBlocked(userId, blocked),
            blocked
              ? $localize`:@@featureDunningModal-customerExcluded:The customer is excluded from dunning.`
              : $localize`:@@featureDunningModal-customerIncluded:The customer is included in dunning again.`,
            true,
          );
        }

        break;
      }

      case 'mark-sent': {
        const notice = this.markSentNotice();

        if (notice) {
          this.run(
            this.service.markNoticeSent(notice.id, this.markSentDate || undefined),
            $localize`:@@featureDunningModal-markedSent:The notice was marked as sent.`,
            true,
          );
        }

        break;
      }
    }
  }

  /** Letters: issue without sending, then send the new notice as a letter. */
  private issue(id: string): void {
    const channel = this.issueChannel;
    // The level about to be issued: a double click cannot issue two levels.
    const expectedLevel = (this.dunning()?.level ?? 0) + 1;

    if (channel === 'letter' && this.postalAvailable()) {
      this.run(
        this.service.issueNotice(id, 'none', expectedLevel).pipe(
          switchMap((view) => {
            const latest = [...view.notices].sort((a, b) => b.level - a.level)[0];

            return this.service.sendNoticeLetter(latest.id);
          }),
        ),
        $localize`:@@featureDunningModal-issuedLetter:Notice issued; it is being sent as a letter.`,
        true,
      );

      return;
    }

    this.run(
      this.service.issueNotice(id, channel === 'none' ? 'none' : 'email', expectedLevel),
      channel === 'none'
        ? $localize`:@@featureDunningModal-issuedUnsent:Notice issued without sending. Send it or mark it as sent below.`
        : $localize`:@@featureDunningModal-issued:Notice issued; it is being emailed.`,
    );
  }

  /**
   * Runs a change. Responses that are the invoice's dunning view replace it; others (send, mark sent, handover)
   * reload it.
   */
  private run(request: Observable<unknown>, message: string, reload = false): void {
    const id = this.invoiceId();

    this.busy.set(true);
    this.error.set(null);
    request
      .pipe(
        finalize(() => this.busy.set(false)),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: (response) => {
          this.notify.success(message);
          this.form.set(null);
          this.resetForms();

          if (!reload && response && typeof response === 'object' && 'notices' in response) {
            this.dunning.set(response as InvoiceDunning);
            this.changed.emit(response as InvoiceDunning);
          } else if (id) {
            this.load(id, true);
          }
        },
        error: (error) => this.error.set(dunningErrorMessage(error)),
      });
  }

  private load(invoiceId: string, emitChange = false): void {
    this.loading.set(true);
    this.service
      .getInvoiceDunning(invoiceId)
      .pipe(
        finalize(() => this.loading.set(false)),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: (view) => {
          this.dunning.set(view);

          if (emitChange) this.changed.emit(view);
        },
        error: (error) => {
          this.dunning.set(null);
          this.error.set(dunningErrorMessage(error));
        },
      });
  }

  private resetForms(): void {
    this.issueChannel = 'email';
    this.pauseUntil = '';
    this.pauseReason = '';
    this.waiveNote = '';
    this.markSentNotice.set(null);
    this.markSentDate = todayIsoDate();
  }
}
