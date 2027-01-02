import { defineDecabillContributor, shipmentCarrier } from '@forepath/decabill/backend/util-contributor-host';

export default defineDecabillContributor({
  key: 'gls',
  family: 'provider',
  displayName: 'GLS',
  apiVersion: 1,
  contributes: [
    shipmentCarrier({
      code: 'gls',
      label: 'GLS',
      trackingUrl: 'https://gls-group.com/DE/de/paketverfolgung?match={number}',
    }),
  ],
});
