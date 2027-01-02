import type { NavigationPart } from '@forepath/decabill/frontend/util-contributor-host';

export const filesNavigation = (): NavigationPart => ({
  admin: [
    {
      group: 'documents',
      position: 40,
      item: {
        routerLink: ['/administration/file-explorer'],
        activePaths: ['/administration/file-explorer'],
        icon: 'bi-folder2-open',
        title: $localize`:@@files-navigationTitle:File Explorer`,
        label: $localize`:@@files-navigation:Files`,
      },
    },
  ],
});
