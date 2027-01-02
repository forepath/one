import { defineDecabillContributor, serviceConditions } from '@forepath/decabill/backend/util-contributor-host';
import { event, eventKey, RegistrationSet } from '@forepath/shared/backend/util-contributors';

class CheckPayload {}

/** An add-on that only exists in tests, with an event and a condition of its services. */
export const ACME_REGISTRATIONS = new RegistrationSet(
  [
    defineDecabillContributor({
      key: 'acme',
      family: 'addon',
      displayName: 'Acme',
      apiVersion: 1,
      events: [
        event('acme_check.detected', {
          payload: CheckPayload,
          scope: 'acme:read',
          webhook: true,
          notice: {
            audience: 'customer',
            severity: 'danger',
            params: ['subscriptionId', 'itemId', 'scanId', 'infectedFiles'],
            resolveKey: eventKey('acme_check', 'itemId'),
          },
        }),
      ],
      contributes: [
        serviceConditions([
          {
            name: 'acme_broken',
            severity: 'danger',
            scope: 'acme:read',
            select: 'SELECT c.item_id, NULL AS count, c.at FROM acme_checks c WHERE c.tenant_id = $1',
          },
        ]),
      ],
    }),
  ],
  { accepts: [] },
);
