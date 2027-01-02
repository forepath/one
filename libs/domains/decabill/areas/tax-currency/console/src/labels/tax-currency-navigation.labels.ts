import type { NavigationPart } from '@forepath/decabill/frontend/util-contributor-host';

export const taxCurrencyNavigation = (): NavigationPart => ({
  admin: [
    {
      group: 'finance',
      position: 50,
      item: {
        routerLink: ['/administration/exchange-rates'],
        activePaths: ['/administration/exchange-rates'],
        icon: 'bi-currency-exchange',
        title: $localize`:@@tax-currency-navigationTitle:Exchange rates`,
        label: $localize`:@@tax-currency-navigation:Exchange rates`,
      },
    },
  ],
});
