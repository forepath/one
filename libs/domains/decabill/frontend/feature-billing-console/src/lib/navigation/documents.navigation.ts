import type { NavigationPart } from '@forepath/decabill/frontend/util-contributor-host';

export const documentsNavigation = (): NavigationPart => ({
  customer: [
    {
      position: 60,
      item: {
        routerLink: ['/documents'],
        activePaths: ['/documents'],
        icon: 'bi-file-earmark-check',
        navKey: 'documents',
        title: $localize`:@@featureContainer-documentsTitle:Documents`,
        label: $localize`:@@featureContainer-documents:Documents`,
      },
    },
  ],
  admin: [
    {
      group: 'documents',
      position: 10,
      item: {
        routerLink: ['/administration/documents'],
        activePaths: ['/administration/documents'],
        inactivePaths: [
          '/administration/documents/templates',
          '/administration/documents/building-blocks',
          '/administration/documents/signing-keys',
        ],
        icon: 'bi-file-earmark-text',
        title: $localize`:@@featureContainer-adminDocumentsListTitle:Documents`,
        label: $localize`:@@featureContainer-adminDocuments:Documents`,
      },
    },
    {
      group: 'documents',
      position: 20,
      item: {
        routerLink: ['/administration/documents/templates'],
        activePaths: ['/administration/documents/templates'],
        icon: 'bi-file-earmark-ruled',
        title: $localize`:@@featureContainer-adminDocumentTemplatesTitle:Document templates`,
        label: $localize`:@@featureContainer-adminDocumentTemplates:Templates`,
      },
    },
    {
      group: 'documents',
      position: 30,
      item: {
        routerLink: ['/administration/documents/building-blocks'],
        activePaths: ['/administration/documents/building-blocks'],
        icon: 'bi-puzzle',
        title: $localize`:@@featureContainer-adminDocumentBlocksTitle:Reusable building blocks of documents`,
        label: $localize`:@@featureContainer-adminDocumentBlocks:Building blocks`,
      },
    },
  ],
});
