import { DOCUMENT_LANGUAGES, type DocumentLanguage } from '@decabill/documents-api';
import { billingLocale } from '@forepath/decabill/frontend/ui-billing-format';

/** Language of the console, `en` when documents do not exist in it. */
export function consoleOutputLanguage(): DocumentLanguage {
  const primary = billingLocale().toLowerCase().split(/[-_]/)[0];

  return DOCUMENT_LANGUAGES.find((language) => language === primary) ?? 'en';
}
