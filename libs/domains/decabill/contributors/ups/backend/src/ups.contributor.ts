import { defineDecabillContributor, shipmentCarrier } from '@forepath/decabill/backend/util-contributor-host';

export default defineDecabillContributor({
  key: 'ups',
  family: 'provider',
  displayName: 'UPS',
  apiVersion: 1,
  contributes: [
    shipmentCarrier({
      code: 'ups',
      label: 'UPS',
      trackingUrl: 'https://www.ups.com/track?tracknum={number}',
    }),
  ],
});
