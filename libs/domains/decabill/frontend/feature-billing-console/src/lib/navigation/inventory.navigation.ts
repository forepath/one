import type { NavigationPart } from '@forepath/decabill/frontend/util-contributor-host';

export const inventoryNavigation = (): NavigationPart => ({
  admin: [
    {
      group: 'operations',
      position: 30,
      item: {
        routerLink: ['/administration/inventory'],
        activePaths: ['/administration/inventory'],
        icon: 'bi-box-seam',
        title: $localize`:@@featureContainer-adminInventoryTitle:Inventory`,
        label: $localize`:@@featureContainer-adminInventory:Inventory`,
      },
    },
    {
      group: 'operations',
      position: 40,
      item: {
        routerLink: ['/administration/shipments'],
        activePaths: ['/administration/shipments'],
        icon: 'bi-send',
        title: $localize`:@@featureContainer-adminShipmentsTitle:Shipments`,
        label: $localize`:@@featureContainer-adminShipments:Shipments`,
      },
    },
  ],
});
