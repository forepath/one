import type { EmailFormat, OutputLanguages } from '@decabill/notifications-api';
import { outputFormatter, type OutputLanguage } from '@forepath/shared/backend/util-i18n';
import { currencyMinorUnits, normalizeCurrency } from '@forepath/shared/shared/util-currency';

export function createEmailFormat(
  language: OutputLanguage,
  languages: Pick<OutputLanguages<OutputLanguage>, 'translate'>,
): EmailFormat<OutputLanguage> {
  const formatter = outputFormatter(language);
  const date = (value: Date | string | null | undefined): string | undefined => formatter.date(value) || undefined;

  return {
    language,
    amount: (value, currency) =>
      `${formatter.number(value, currencyMinorUnits(normalizeCurrency(currency)))} ${currency}`,
    date,
    dateLabel: (value) => (typeof value === 'string' ? value.trim() || undefined : date(value)),
    dateTimeUtc: (value) =>
      languages.translate(language, 'email.common.timeUtc', { dateTime: formatter.dateTime(value) }),
  };
}
