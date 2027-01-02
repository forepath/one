import { createLocalizedHandlebars, MessageCatalog } from '@forepath/shared/backend/util-i18n';

import { LETTER_MESSAGES } from '../i18n/letters.texts';

/** Everything that is printed on the cover page. */
export const LETTER_TEXTS = MessageCatalog.merge(LETTER_MESSAGES);
/** For the template of the cover page. The language is `lang` of the context. */
export const LETTER_HANDLEBARS = createLocalizedHandlebars(LETTER_TEXTS);
