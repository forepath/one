import { defineDecabillContributor, shipmentCarrier } from '@forepath/decabill/backend/util-contributor-host';

export default defineDecabillContributor({
  key: 'deutsche-post',
  family: 'provider',
  displayName: 'Deutsche Post',
  apiVersion: 1,
  contributes: [
    shipmentCarrier({
      code: 'deutsche_post',
      label: 'Deutsche Post',
      trackingUrl: 'https://www.deutschepost.de/de/s/sendungsverfolgung.html?piececode={number}',
    }),
  ],
});
