import type { QuickSearchPart } from './quick-search-part.types';

/** The records are in the documents area. */
export const documentsQuickSearch: QuickSearchPart = {
  pageTexts: () => ({
    '/documents': { keywords: $localize`:@@featureQuickSearch-kwDocuments:sign, signature, contract, PDF` },
    '/administration/documents': {
      keywords: $localize`:@@featureQuickSearch-kwDocuments:sign, signature, contract, PDF`,
    },
  }),
};
