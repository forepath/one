import type { LanguageMessageCatalogs } from '@forepath/shared/backend/util-i18n';

/** Texts shared by several documents and emails (generic labels, yes/no, fallbacks). */
export const COMMON_MESSAGES: LanguageMessageCatalogs = {
  en: {
    'common.yes': 'Yes',
    'common.no': 'No',
    'common.none': 'None',
    'common.customerFallbackName': 'Customer',
    'common.documentId': 'Document ID',
    'common.page': 'Page',
  },
  de: {
    'common.yes': 'Ja',
    'common.no': 'Nein',
    'common.none': 'Keine',
    'common.customerFallbackName': 'Kunde',
    'common.documentId': 'Dokument-ID',
    'common.page': 'Seite',
  },
};
