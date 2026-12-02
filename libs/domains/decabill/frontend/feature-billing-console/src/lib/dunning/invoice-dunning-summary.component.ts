import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import type { DunningNotice, InvoiceDunning } from '@forepath/decabill/frontend/data-access-billing-console';
import {
  FpcAlertComponent,
  FpcBadgeComponent,
  FpcButtonComponent,
  FpcDatePipe,
  FpcKeyValueListComponent,
  FpcLaneHeaderComponent,
  FpcMoneyPipe,
  type FpcKeyValueItem,
} from '@forepath/shared/frontend/ui-components';

import { formatBillingDate, formatBillingMoney } from '../billing-format';

import { DunningBadgesComponent } from './dunning-badges.component';
import { getCollectionOutcomeLabel, getCollectionStatusLabel, getDunningInterestRuleLabel } from './dunning-labels';

export type DunningNoticeAction = 'download' | 'send-email' | 'send-letter' | 'mark-sent';

export interface DunningNoticeActionEvent {
  notice: DunningNotice;
  action: DunningNoticeAction;
}

/**
 * Dunning state of one invoice: charges (default interest, documented costs, flat fee), amount due, the issued
 * notices with their PDFs and the collection handover. Customers see it read-only in the invoice preview; admins
 * additionally see case details and can send unsent notices.
 */
@Component({
  selector: 'framework-invoice-dunning-summary',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    DunningBadgesComponent,
    FpcAlertComponent,
    FpcBadgeComponent,
    FpcButtonComponent,
    FpcDatePipe,
    FpcKeyValueListComponent,
    FpcLaneHeaderComponent,
    FpcMoneyPipe,
  ],
  template: `
    <div class="card" data-testid="invoice-dunning-summary">
      <fpc-lane-header>
        <span fpcLaneHeaderTitle i18n="@@featureDunningSummary-title">Payment reminders</span>
        <framework-dunning-badges fpcLaneHeaderActions [level]="dunning().level" [status]="dunning().status" />
      </fpc-lane-header>
      <div class="p-3 d-flex flex-column gap-3">
        @if (dunning().collection; as collection) {
          <fpc-alert
            [variant]="collection.status === 'closed' ? 'secondary' : 'warning'"
            [message]="collectionMessage()"
            data-testid="invoice-dunning-collection"
          />
        } @else if (!admin() && dunning().status === 'active' && dunning().amountDue > 0) {
          <p class="small text-body-secondary mb-0" i18n="@@featureDunningSummary-customerHint">
            Please pay the amount due by the deadline of the latest notice. Paying online settles the invoice and any
            open charges at once.
          </p>
        }
        <fpc-key-value-list [items]="items()" [columns]="2" />
        @if (hasCharges()) {
          <p class="small text-body-secondary mb-0" i18n="@@featureDunningSummary-chargesHint">
            Charges are default interest on the overdue amount and, from the second notice on, documented material and
            postage costs. Business customers may also be charged the statutory flat fee for late payment.
          </p>
        }
      </div>
      @if (dunning().notices.length > 0) {
        <div class="table-responsive border-top">
          <table class="table table-hover align-middle mb-0" data-testid="invoice-dunning-notices">
            <thead>
              <tr>
                <th scope="col" i18n="@@featureDunningSummary-colNotice">Notice</th>
                <th scope="col" class="text-nowrap" i18n="@@featureDunningSummary-colDate">Date</th>
                <th scope="col" class="text-nowrap" i18n="@@featureDunningSummary-colDeadline">Pay by</th>
                <th scope="col" class="text-end text-nowrap" i18n="@@featureDunningSummary-colCharges">Charges</th>
                <th scope="col" class="text-end text-nowrap" i18n="@@featureDunningSummary-colTotalDue">Total due</th>
                @if (admin()) {
                  <th scope="col" class="text-nowrap" i18n="@@featureDunningSummary-colSent">Sent</th>
                }
                <th scope="col" class="text-end">
                  <span class="visually-hidden" i18n="@@featureDunningSummary-colActions">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody>
              @for (notice of dunning().notices; track notice.id) {
                <tr>
                  <td>
                    <div class="fw-medium">{{ notice.levelName }}</div>
                    <div class="small text-body-secondary font-monospace">{{ notice.number }}</div>
                  </td>
                  <td class="text-nowrap">{{ notice.noticeDate | fpcDate }}</td>
                  <td class="text-nowrap">{{ notice.deadline | fpcDate }}</td>
                  <td class="text-end text-nowrap">
                    {{ notice.interestAmount + notice.feesAmount + notice.flatFeeAmount | fpcMoney: notice.currency }}
                  </td>
                  <td class="text-end text-nowrap fw-medium">{{ notice.totalDue | fpcMoney: notice.currency }}</td>
                  @if (admin()) {
                    <td class="text-nowrap">
                      @if (notice.sentAt) {
                        <span class="d-inline-flex flex-nowrap align-items-center gap-1">
                          <span>{{ notice.sentAt | fpcDate }}</span>
                          @if (notice.sentVia) {
                            <fpc-badge tone="neutral">{{ sentViaLabel(notice.sentVia) }}</fpc-badge>
                          }
                        </span>
                      } @else {
                        <fpc-badge tone="warning" i18n="@@featureDunningSummary-notSent">Not sent</fpc-badge>
                      }
                    </td>
                  }
                  <td class="text-end text-nowrap">
                    <div class="d-inline-flex gap-1">
                      @if (admin() && notice.canSend) {
                        <fpc-button
                          variant="outline-secondary"
                          size="sm"
                          iconOnly
                          [ariaLabel]="sendEmailLabel"
                          [title]="sendEmailLabel"
                          [disabled]="busy()"
                          (clicked)="noticeAction.emit({ notice, action: 'send-email' })"
                        >
                          <i class="bi bi-envelope-arrow-up" aria-hidden="true"></i>
                        </fpc-button>
                        @if (postalAvailable()) {
                          <fpc-button
                            variant="outline-secondary"
                            size="sm"
                            iconOnly
                            [ariaLabel]="sendLetterLabel"
                            [title]="sendLetterLabel"
                            [disabled]="busy()"
                            (clicked)="noticeAction.emit({ notice, action: 'send-letter' })"
                          >
                            <i class="bi bi-mailbox" aria-hidden="true"></i>
                          </fpc-button>
                        }
                        <fpc-button
                          variant="outline-secondary"
                          size="sm"
                          iconOnly
                          [ariaLabel]="markSentLabel"
                          [title]="markSentLabel"
                          [disabled]="busy()"
                          (clicked)="noticeAction.emit({ notice, action: 'mark-sent' })"
                        >
                          <i class="bi bi-send-check" aria-hidden="true"></i>
                        </fpc-button>
                      }
                      <fpc-button
                        variant="outline-secondary"
                        size="sm"
                        iconOnly
                        [ariaLabel]="downloadLabel"
                        [title]="downloadLabel"
                        (clicked)="noticeAction.emit({ notice, action: 'download' })"
                        [attr.data-testid]="'dunning-notice-download-' + notice.id"
                      >
                        <i class="bi bi-file-earmark-pdf" aria-hidden="true"></i>
                      </fpc-button>
                    </div>
                  </td>
                </tr>
              }
            </tbody>
          </table>
        </div>
      }
    </div>
  `,
})
export class InvoiceDunningSummaryComponent {
  readonly dunning = input.required<InvoiceDunning>();
  /** Admin view: case details, sent state and send actions of unsent notices. */
  readonly admin = input(false);
  readonly postalAvailable = input(false);
  /** Disables the send actions while a request runs. */
  readonly busy = input(false);
  readonly noticeAction = output<DunningNoticeActionEvent>();

  readonly downloadLabel = $localize`:@@featureDunningSummary-download:Download notice`;
  readonly sendEmailLabel = $localize`:@@featureDunningSummary-sendEmail:Send by email`;
  readonly sendLetterLabel = $localize`:@@featureDunningSummary-sendLetter:Send as a letter`;
  readonly markSentLabel = $localize`:@@featureDunningSummary-markSent:Mark as sent`;

  readonly hasCharges = computed(() => {
    const charges = this.dunning().charges;

    return charges.interest + charges.fees > 0;
  });

  readonly collectionMessage = computed(() => {
    const collection = this.dunning().collection;

    if (!collection) return '';

    const date = formatBillingDate(collection.handedOverAt);
    const agency = collection.agencyName?.trim();
    const base = agency
      ? $localize`:@@featureDunningSummary-collectionAgency:This invoice was handed over to ${agency}:agency: for collection on ${date}:date: (case ${collection.caseNumber}:caseNumber:).`
      : $localize`:@@featureDunningSummary-collection:This invoice was handed over for collection on ${date}:date: (case ${collection.caseNumber}:caseNumber:).`;

    if (collection.status === 'closed') {
      const outcome = getCollectionOutcomeLabel(collection.outcome);

      return $localize`:@@featureDunningSummary-collectionClosed:${base}:base: The case is closed: ${outcome}:outcome:.`;
    }

    if (this.admin()) {
      const status = getCollectionStatusLabel(collection.status);

      return $localize`:@@featureDunningSummary-collectionStatus:${base}:base: Status: ${status}:status:.`;
    }

    return $localize`:@@featureDunningSummary-collectionCustomer:${base}:base: Please settle the claim with the collection agency.`;
  });

  readonly items = computed((): FpcKeyValueItem[] => {
    const dunning = this.dunning();
    const money = (value: number | null | undefined) => formatBillingMoney(value ?? 0, dunning.currency);
    const items: FpcKeyValueItem[] = [
      {
        key: 'principal',
        label: $localize`:@@featureDunningSummary-principal:Open invoice amount`,
        value: money(dunning.principalDue),
      },
      {
        key: 'interest',
        label: $localize`:@@featureDunningSummary-interest:Default interest`,
        value: money(dunning.charges.interest),
      },
      {
        key: 'fees',
        label: $localize`:@@featureDunningSummary-fees:Costs and fees`,
        value: money(dunning.charges.fees),
      },
    ];

    if (dunning.charges.collected > 0) {
      items.push({
        key: 'collected',
        label: $localize`:@@featureDunningSummary-collected:Charges paid`,
        value: money(dunning.charges.collected),
      });
    }

    if (dunning.charges.waived > 0) {
      items.push({
        key: 'waived',
        label: $localize`:@@featureDunningSummary-waived:Charges waived`,
        value: money(dunning.charges.waived),
      });
    }

    items.push(
      { key: 'open', label: $localize`:@@featureDunningSummary-open:Open charges`, value: money(dunning.charges.open) },
      {
        key: 'amountDue',
        label: $localize`:@@featureDunningSummary-amountDue:Amount due`,
        value: money(dunning.amountDue),
      },
    );

    if (dunning.defaultSince) {
      items.push({
        key: 'defaultSince',
        label: $localize`:@@featureDunningSummary-defaultSince:In default since`,
        value: formatBillingDate(dunning.defaultSince),
      });
    }

    if (this.admin()) {
      if (dunning.nextActionOn) {
        items.push({
          key: 'nextAction',
          label:
            dunning.nextStep === 'handover'
              ? $localize`:@@featureDunningSummary-nextHandover:Collection handover from`
              : $localize`:@@featureDunningSummary-nextNotice:Next notice due`,
          value: formatBillingDate(dunning.nextActionOn),
        });
      }

      if (dunning.status === 'paused') {
        items.push({
          key: 'paused',
          label: $localize`:@@featureDunningSummary-pausedUntil:Paused until`,
          value: dunning.pausedUntil
            ? formatBillingDate(dunning.pausedUntil)
            : $localize`:@@featureDunningSummary-pausedOpenEnded:Resumed manually`,
          hint: dunning.pauseReason ?? null,
        });
      }

      if (dunning.interestRule) {
        items.push({
          key: 'interestRule',
          label: $localize`:@@featureDunningSummary-interestRule:Interest rule`,
          value: getDunningInterestRuleLabel(dunning.interestRule),
        });
      }

      if (dunning.chargesWaivedAt) {
        items.push({
          key: 'waivedAt',
          label: $localize`:@@featureDunningSummary-waivedAt:Charges waived on`,
          value: formatBillingDate(dunning.chargesWaivedAt),
        });
      }

      if (dunning.servicesSuspendedAt) {
        items.push({
          key: 'suspendedAt',
          label: $localize`:@@featureDunningSummary-servicesSuspendedAt:Services suspended on`,
          value: formatBillingDate(dunning.servicesSuspendedAt),
        });
      }

      if (dunning.customerDunningBlocked) {
        items.push({
          key: 'blocked',
          label: $localize`:@@featureDunningSummary-customerBlocked:Customer excluded from dunning`,
          value: $localize`:@@featureDunningSummary-yes:Yes`,
        });
      }
    }

    return items;
  });

  sentViaLabel(channel: string): string {
    switch (channel) {
      case 'email':
        return $localize`:@@featureDunningSummary-viaEmail:Email`;
      case 'letter':
        return $localize`:@@featureDunningSummary-viaLetter:Letter`;
      case 'manual':
        return $localize`:@@featureDunningSummary-viaManual:Manual`;
      default:
        return channel;
    }
  }
}
