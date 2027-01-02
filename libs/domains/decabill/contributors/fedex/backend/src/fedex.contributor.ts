import { defineDecabillContributor, shipmentCarrier } from '@forepath/decabill/backend/util-contributor-host';

export default defineDecabillContributor({
  key: 'fedex',
  family: 'provider',
  displayName: 'FedEx',
  apiVersion: 1,
  contributes: [
    shipmentCarrier({
      code: 'fedex',
      label: 'FedEx',
      trackingUrl: 'https://www.fedex.com/fedextrack/?trknbr={number}',
    }),
  ],
});
