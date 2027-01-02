import { defineDecabillContributor, shipmentCarrier } from '@forepath/decabill/backend/util-contributor-host';

export default defineDecabillContributor({
  key: 'dhl',
  family: 'provider',
  displayName: 'DHL',
  apiVersion: 1,
  contributes: [
    shipmentCarrier({
      code: 'dhl',
      label: 'DHL',
      trackingUrl: 'https://www.dhl.de/de/privatkunden/pakete-empfangen/verfolgen.html?piececode={number}',
    }),
  ],
});
