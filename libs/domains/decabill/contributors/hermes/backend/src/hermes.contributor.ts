import { defineDecabillContributor, shipmentCarrier } from '@forepath/decabill/backend/util-contributor-host';

export default defineDecabillContributor({
  key: 'hermes',
  family: 'provider',
  displayName: 'Hermes',
  apiVersion: 1,
  contributes: [
    shipmentCarrier({
      code: 'hermes',
      label: 'Hermes',
      trackingUrl: 'https://www.myhermes.de/empfangen/sendungsverfolgung/sendungsinformation#{number}',
    }),
  ],
});
