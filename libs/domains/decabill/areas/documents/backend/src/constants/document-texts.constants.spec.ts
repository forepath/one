import { findMessageCatalogMismatches } from '@forepath/shared/backend/util-i18n';

import { DOCUMENT_EMAIL_MESSAGES } from '../i18n/document-emails.texts';
import { DOCUMENT_RENDER_MESSAGES } from '../i18n/document-render.texts';
import { DOCUMENT_SIGNING_MESSAGES } from '../i18n/document-signing.texts';
import { DOCUMENTS_MESSAGES } from '../i18n/documents.texts';

describe('texts of documents', () => {
  it.each([
    ['emails', DOCUMENT_EMAIL_MESSAGES],
    ['content', DOCUMENT_RENDER_MESSAGES],
    ['signing', DOCUMENT_SIGNING_MESSAGES],
    ['protocol and stamps', DOCUMENTS_MESSAGES],
  ])('exist in every language with the same parameters (%s)', (_name, messages) => {
    expect(findMessageCatalogMismatches(messages)).toEqual([]);
  });
});
