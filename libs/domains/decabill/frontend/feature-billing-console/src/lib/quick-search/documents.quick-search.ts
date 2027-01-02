import { openInArea, page } from './quick-search-links.utils';
import type { QuickSearchPart } from './quick-search-part.types';

export const documentsQuickSearch: QuickSearchPart = {
  kinds: () => ({
    documents: {
      label: $localize`:@@featureContainer-documents:Documents`,
      icon: 'file-earmark-check',
      link: openInArea({
        customer: ({ id }) => page('/documents', id),
        admin: ({ id }) => page('/administration/documents', id),
      }),
    },
    'document-templates': {
      label: $localize`:@@featureContainer-adminDocumentTemplates:Templates`,
      icon: 'file-earmark-ruled',
      link: openInArea({ admin: ({ id }) => page('/administration/documents/templates', id) }),
    },
    'document-building-blocks': {
      label: $localize`:@@featureContainer-adminDocumentBlocks:Building blocks`,
      icon: 'puzzle',
      link: openInArea({ admin: ({ id }) => page('/administration/documents/building-blocks', id) }),
    },
  }),
  pageTexts: () => ({
    '/documents': { keywords: $localize`:@@featureQuickSearch-kwDocuments:sign, signature, contract, PDF` },
    '/administration/documents': {
      keywords: $localize`:@@featureQuickSearch-kwDocuments:sign, signature, contract, PDF`,
    },
  }),
};
