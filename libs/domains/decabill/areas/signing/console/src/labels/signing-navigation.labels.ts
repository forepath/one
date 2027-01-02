import type { NavigationPart } from '@forepath/decabill/frontend/util-contributor-host';

export const signingNavigation = (): NavigationPart => ({
  admin: [
    {
      group: 'documents',
      position: 60,
      isVisible: (viewer) => viewer.isFullAdmin,
      item: {
        routerLink: ['/administration/documents/signing-keys'],
        activePaths: ['/administration/documents/signing-keys'],
        icon: 'bi-key',
        title: $localize`:@@signing-navigationTitle:Document signing keys and root certificates`,
        label: $localize`:@@signing-navigation:Signing keys`,
      },
    },
  ],
});
