import { defineDecabillContributor, shipmentCarrier } from '@forepath/decabill/backend/util-contributor-host';

export default defineDecabillContributor({
  key: 'dpd',
  family: 'provider',
  displayName: 'DPD',
  apiVersion: 1,
  contributes: [
    shipmentCarrier({
      code: 'dpd',
      label: 'DPD',
      trackingUrl: 'https://tracking.dpd.de/status/de_DE/parcel/{number}',
    }),
  ],
});
