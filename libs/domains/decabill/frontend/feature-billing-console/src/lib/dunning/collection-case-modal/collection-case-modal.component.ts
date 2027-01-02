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
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import {
  AdminDunningService,
  COLLECTION_NOTE_MAX_LENGTH,
  type CollectionCase,
  type CollectionCaseFileKind,
  type CollectionCaseOutcome,
} from '@forepath/decabill/frontend/data-access-billing-console';
import { formatBillingDate, formatBillingMoney } from '@forepath/decabill/frontend/ui-billing-format';
import { NotifyService } from '@forepath/shared/frontend/data-access-notification-center';
import {
  FpcAlertComponent,
  FpcBadgeComponent,
  FpcButtonComponent,
  FpcDatePipe,
  FpcEmptyStateComponent,
  FpcFormControlComponent,
  FpcFormFieldComponent,
  FpcKeyValueListComponent,
  FpcModalComponent,
  FpcModalFooterDirective,
  FpcMoneyPipe,
  type FpcKeyValueItem,
  FpcItemCardComponent,
} from '@forepath/shared/frontend/ui-components';
import { saveFile } from '@forepath/shared/frontend/util-download';
import { numberInputValue, optionalNumberInput } from '@forepath/shared/frontend/util-number-input';
import { finalize, type Observable } from 'rxjs';

import {
  getCollectionEventLabel,
  getCollectionOutcomeLabel,
  getCollectionStatusLabel,
  getCollectionStatusTone,
} from '../dunning-labels';
import { dunningErrorMessage, todayIsoDate } from '../dunning.util';

export type CollectionCaseForm = 'payout' | 'close' | 'note';

export const COLLECTION_OUTCOME_OPTIONS: readonly CollectionCaseOutcome[] = [
  'recovered',
  'partially_recovered',
  'uncollectible',
  'withdrawn',
];

/** Collection case detail: amounts, agency, event history, and the admin actions (payout, close, note, retry, files). */
@Component({
  selector: 'framework-collection-case-modal',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FpcItemCardComponent,
    FormsModule,
    FpcAlertComponent,
    FpcBadgeComponent,
    FpcButtonComponent,
    FpcDatePipe,
    FpcEmptyStateComponent,
    FpcFormControlComponent,
    FpcFormFieldComponent,
    FpcKeyValueListComponent,
    FpcModalComponent,
    FpcModalFooterDirective,
    FpcMoneyPipe,
  ],
  templateUrl: './collection-case-modal.component.html',
})
export class CollectionCaseModalComponent {
  private readonly service = inject(AdminDunningService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly notify = inject(NotifyService);

  readonly open = model(false);
  readonly caseId = input<string | null>(null);
  readonly startWith = input<CollectionCaseForm | null>(null);
  readonly changed = output<CollectionCase>();

  readonly noteMaxLength = COLLECTION_NOTE_MAX_LENGTH;
  readonly outcomes = COLLECTION_OUTCOME_OPTIONS;
  readonly today = todayIsoDate();

  readonly detail = signal<CollectionCase | null>(null);
  readonly loading = signal(false);
  readonly busy = signal(false);
  readonly error = signal<string | null>(null);
  readonly form = signal<CollectionCaseForm | null>(null);

  // Form values (number inputs report strings).
  payoutAmount: string | number = '';
  payoutCommission: string | number = '';
  payoutDate = todayIsoDate();
  payoutReference = '';
  payoutNote = '';
  closeOutcome: CollectionCaseOutcome = 'recovered';
  closeNote = '';
  noteText = '';

  readonly title = computed(() => {
    const number = this.detail()?.number;

    return number
      ? $localize`:@@featureCollectionCase-titleWithNumber:Collection case ${number}:number:`
      : $localize`:@@featureCollectionCase-title:Collection case`;
  });
  readonly isClosed = computed(() => this.detail()?.status === 'closed');
  readonly canRetry = computed(() => ['failed', 'pending'].includes(String(this.detail()?.status)));
  readonly events = computed(() => [...(this.detail()?.events ?? [])].reverse());

  readonly items = computed((): FpcKeyValueItem[] => {
    const detail = this.detail();

    if (!detail) return [];

    const money = (value: number) => formatBillingMoney(value, detail.currency);
    const items: FpcKeyValueItem[] = [
      { key: 'invoice', label: $localize`:@@featureCollectionCase-invoice:Invoice`, value: detail.invoiceNumber },
      { key: 'customer', label: $localize`:@@featureCollectionCase-customer:Customer`, value: detail.customerName },
      {
        key: 'agency',
        label: $localize`:@@featureCollectionCase-agency:Agency`,
        value: detail.agencyName,
        hint: detail.agencyEmail,
      },
      { key: 'provider', label: $localize`:@@featureCollectionCase-provider:Provider`, value: detail.provider },
      {
        key: 'handedOver',
        label: $localize`:@@featureCollectionCase-handedOver:Handed over`,
        value: formatBillingDate(detail.handedOverAt),
      },
      {
        key: 'sent',
        label: $localize`:@@featureCollectionCase-sentToAgency:Sent to the agency`,
        value: detail.sentToAgencyAt ? formatBillingDate(detail.sentToAgencyAt) : null,
      },
      {
        key: 'principal',
        label: $localize`:@@featureCollectionCase-principal:Claim`,
        value: money(detail.principalAmount),
      },
      {
        key: 'charges',
        label: $localize`:@@featureCollectionCase-charges:Dunning charges`,
        value: money(detail.chargesAmount),
      },
      {
        key: 'recovered',
        label: $localize`:@@featureCollectionCase-recovered:Recovered`,
        value: money(detail.recoveredAmount),
      },
      {
        key: 'commission',
        label: $localize`:@@featureCollectionCase-commission:Commission`,
        value: money(detail.commissionAmount),
      },
    ];

    if (detail.externalId) {
      items.push({
        key: 'externalId',
        label: $localize`:@@featureCollectionCase-externalId:Agency reference`,
        value: detail.externalId,
        mono: true,
      });
    }

    if (detail.statusReason) {
      items.push({
        key: 'reason',
        label: $localize`:@@featureCollectionCase-statusReason:Status note`,
        value: detail.statusReason,
      });
    }

    if (detail.outcome) {
      items.push({
        key: 'outcome',
        label: $localize`:@@featureCollectionCase-outcome:Outcome`,
        value: getCollectionOutcomeLabel(detail.outcome),
        hint: detail.closedAt ? formatBillingDate(detail.closedAt) : null,
      });
    }

    return items;
  });

  constructor() {
    effect(() => {
      const open = this.open();
      const caseId = this.caseId();

      if (!open || !caseId) return;

      untracked(() => {
        this.form.set(this.startWith());
        this.error.set(null);
        this.resetForms();
        this.load(caseId);
      });
    });
  }

  statusLabel(status: string | null | undefined): string {
    return getCollectionStatusLabel(status);
  }

  statusTone(status: string | null | undefined) {
    return getCollectionStatusTone(status);
  }

  outcomeLabel(outcome: string): string {
    return getCollectionOutcomeLabel(outcome);
  }

  eventLabel(type: string): string {
    return getCollectionEventLabel(type);
  }

  showForm(form: CollectionCaseForm | null): void {
    this.error.set(null);
    this.form.set(form);
  }

  retry(): void {
    const id = this.caseId();

    if (!id || !this.canRetry()) return;

    this.run(
      this.service.retrySubmission(id),
      $localize`:@@featureCollectionCase-retried:The case was submitted again.`,
    );
  }

  download(kind: CollectionCaseFileKind): void {
    const detail = this.detail();

    if (!detail) return;

    this.service
      .downloadCaseFile(detail.id, kind)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (blob) => saveFile(blob, `${detail.number}.${kind}`),
        error: (error) => this.error.set(dunningErrorMessage(error)),
      });
  }

  submit(): void {
    const id = this.caseId();
    const form = this.form();

    if (!id || !form) return;

    if (form === 'payout') {
      const amount = numberInputValue(this.payoutAmount);

      if (amount === null || amount <= 0) {
        this.error.set($localize`:@@featureCollectionCase-amountRequired:Enter the amount collected.`);

        return;
      }

      this.run(
        this.service.recordPayout(id, {
          amount,
          ...(optionalNumberInput(this.payoutCommission) !== undefined
            ? { commission: optionalNumberInput(this.payoutCommission) }
            : {}),
          ...(this.payoutDate ? { occurredAt: this.payoutDate } : {}),
          ...(this.payoutReference.trim() ? { reference: this.payoutReference.trim() } : {}),
          ...(this.payoutNote.trim() ? { note: this.payoutNote.trim() } : {}),
        }),
        $localize`:@@featureCollectionCase-payoutRecorded:Payout recorded.`,
      );
    } else if (form === 'close') {
      this.run(
        this.service.close(id, {
          outcome: this.closeOutcome,
          ...(this.closeNote.trim() ? { note: this.closeNote.trim() } : {}),
        }),
        $localize`:@@featureCollectionCase-closed:The case was closed.`,
      );
    } else if (form === 'note') {
      if (!this.noteText.trim()) return;

      this.run(
        this.service.addNote(id, this.noteText.trim()),
        $localize`:@@featureCollectionCase-noteAdded:Note added.`,
      );
    }
  }

  private run(request: Observable<CollectionCase>, message: string): void {
    this.busy.set(true);
    this.error.set(null);
    request
      .pipe(
        finalize(() => this.busy.set(false)),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: (detail) => {
          this.detail.set(detail);
          this.notify.success(message);
          this.form.set(null);
          this.resetForms();
          this.changed.emit(detail);
        },
        error: (error) => this.error.set(dunningErrorMessage(error)),
      });
  }

  private load(caseId: string): void {
    this.loading.set(true);
    this.service
      .getCollectionCase(caseId)
      .pipe(
        finalize(() => this.loading.set(false)),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: (detail) => this.detail.set(detail),
        error: (error) => {
          this.detail.set(null);
          this.error.set(dunningErrorMessage(error));
        },
      });
  }

  private resetForms(): void {
    this.payoutAmount = '';
    this.payoutCommission = '';
    this.payoutDate = todayIsoDate();
    this.payoutReference = '';
    this.payoutNote = '';
    this.closeOutcome = 'recovered';
    this.closeNote = '';
    this.noteText = '';
  }
}
