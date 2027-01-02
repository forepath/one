import { defineDecabillContributor, shipmentCarrier } from '@forepath/decabill/backend/util-contributor-host';
import { RegistrationSet } from '@forepath/shared/backend/util-contributors';

/** Two delivery services with addresses for tests. */
export const CARRIER_REGISTRATIONS = new RegistrationSet(
  [
    defineDecabillContributor({
      key: 'dhl',
      family: 'provider',
      displayName: 'DHL',
      apiVersion: 1,
      contributes: [
        shipmentCarrier({ code: 'dhl', label: 'DHL', trackingUrl: 'https://dhl.example/track?piececode={number}' }),
      ],
    }),
    defineDecabillContributor({
      key: 'deutsche-post',
      family: 'provider',
      displayName: 'Deutsche Post',
      apiVersion: 1,
      contributes: [
        shipmentCarrier({
          code: 'deutsche_post',
          label: 'Deutsche Post',
          trackingUrl: 'https://post.example/letters/{number}',
        }),
      ],
    }),
  ],
  { accepts: [] },
);
