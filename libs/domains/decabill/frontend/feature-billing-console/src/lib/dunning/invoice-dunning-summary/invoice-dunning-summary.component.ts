import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import type { DunningNotice, InvoiceDunning } from '@forepath/decabill/frontend/data-access-billing-console';
import { formatBillingDate, formatBillingMoney } from '@forepath/decabill/frontend/ui-billing-format';
import {
  FpcAlertComponent,
  FpcBadgeComponent,
  FpcButtonComponent,
  FpcDatePipe,
  FpcKeyValueListComponent,
  FpcItemCardComponent,
  FpcMoneyPipe,
  type FpcKeyValueItem,
} from '@forepath/shared/frontend/ui-components';

import { DunningBadgesComponent } from '../dunning-badges/dunning-badges.component';
import { getCollectionOutcomeLabel, getCollectionStatusLabel, getDunningInterestRuleLabel } from '../dunning-labels';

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
    FpcItemCardComponent,
    FpcMoneyPipe,
  ],
  templateUrl: './invoice-dunning-summary.component.html',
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
