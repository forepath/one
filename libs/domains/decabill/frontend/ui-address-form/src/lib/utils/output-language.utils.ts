import { billingLocale } from '@forepath/decabill/frontend/ui-billing-format';

import { OUTPUT_LANGUAGE_CODES } from '../constants/output-languages.constants';
import type { OutputLanguageCode } from '../types/output-language.types';

/** Language of the console for new profiles. English if documents do not exist in it. */
export function consoleOutputLanguage(): OutputLanguageCode {
  const [primary] = billingLocale().toLowerCase().split(/[-_]/);

  return OUTPUT_LANGUAGE_CODES.find((code) => code === primary) ?? 'en';
}
