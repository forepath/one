import type { CustomerReferenceItem } from '@decabill/profiles-api';

import { toRouteValues } from './reference-route.utils';

describe('toRouteValues', () => {
  it('has an empty form without a route', () => {
    expect(toRouteValues({ notificationRoute: null } as CustomerReferenceItem)).toEqual({
      notificationRoute: { email: '', cc: [] },
    });
  });
});
