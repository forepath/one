import type { ContributorQuickSearchKinds } from '@forepath/shared/frontend/util-contributor-ui';

/** Documents, templates and building blocks in the quick search. */
export const documentsQuickSearch = (): ContributorQuickSearchKinds => ({
  documents: {
    label: $localize`:@@documents-pages-documents:Documents`,
    icon: 'file-earmark-check',
    link: ({ area, id }) => ({ commands: [area === 'admin' ? '/administration/documents' : '/documents', id] }),
  },
  'document-templates': {
    label: $localize`:@@documents-pages-adminDocumentTemplates:Templates`,
    icon: 'file-earmark-ruled',
    link: ({ id }) => ({ commands: ['/administration/documents/templates', id] }),
  },
  'document-building-blocks': {
    label: $localize`:@@documents-pages-adminDocumentBlocks:Building blocks`,
    icon: 'puzzle',
    link: ({ id }) => ({ commands: ['/administration/documents/building-blocks', id] }),
  },
});
