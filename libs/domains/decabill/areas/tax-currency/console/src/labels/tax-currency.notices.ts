import { type ContributorNotices, notificationParam } from '@forepath/shared/frontend/util-contributor-ui';

/** Words of the message that staff get when sales to other countries exceed the threshold. */
export function taxCurrencyNotices(): ContributorNotices {
  return {
    events: {
      'oss.threshold_exceeded': {
        title: $localize`:@@tax-currency-notice-ossThresholdTitle:OSS threshold exceeded`,
        message: (event, format) =>
          $localize`:@@tax-currency-notice-ossThresholdMessage:Cross-border B2C sales of ${notificationParam(event, 'calendarYear')}:year: exceed ${format.money(notificationParam(event, 'thresholdEur'), 'EUR')}:threshold:. Destination country VAT applies from now on.`,
        link: () => ({ commands: ['/administration/accounting', 'vat-returns'] }),
      },
    },
  };
}
