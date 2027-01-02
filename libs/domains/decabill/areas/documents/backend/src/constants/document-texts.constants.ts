import { createLocalizedHandlebars, MessageCatalog } from '@forepath/shared/backend/util-i18n';

import { DOCUMENT_RENDER_MESSAGES } from '../i18n/document-render.texts';
import { DOCUMENT_SIGNING_MESSAGES } from '../i18n/document-signing.texts';
import { DOCUMENT_TERMS_MESSAGES } from '../i18n/document-terms.texts';
import { DOCUMENTS_MESSAGES } from '../i18n/documents.texts';

/** Everything that is printed on documents or shown to signers. Emails have their own texts. */
export const DOCUMENT_TEXTS = MessageCatalog.merge(
  DOCUMENTS_MESSAGES,
  DOCUMENT_RENDER_MESSAGES,
  DOCUMENT_SIGNING_MESSAGES,
  DOCUMENT_TERMS_MESSAGES,
);

/** For the templates of the PDFs. The language is `lang` of the context. */
export const DOCUMENT_HANDLEBARS = createLocalizedHandlebars(DOCUMENT_TEXTS);

/** Used while no branding is available. */
export const DEFAULT_ACCENT_COLOR = '#32a852';
