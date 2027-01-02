import { toNotificationRoutingForm } from '@decabill/notifications-api';
import type { AdminCustomerProfileDetail } from '@decabill/profiles-api';

import { emptyCustomerForm, toCustomerForm, toCustomerRequest } from './customer-form.utils';

describe('form of a customer', () => {
  const stored = {
    id: 'p1',
    customerNumber: 'C-1',
    datevDebtorNumber: 10001,
    vatIdValidationStatus: 'valid',
    country: 'DE',
    standingOrderReference: null,
    notificationRouting: {},
  } as unknown as AdminCustomerProfileDetail;

  it('sends nothing that only the server sets', () => {
    const request = toCustomerRequest(toCustomerForm(stored), toNotificationRoutingForm(null));

    for (const field of ['id', 'userId', 'customerNumber', 'datevDebtorNumber', 'vatIdValidationStatus']) {
      expect(request).not.toHaveProperty(field);
    }

    expect(request).toMatchObject({ country: 'DE', standingOrderReference: null, orderReferenceRequired: false });
  });

  it('trims the standing order reference', () => {
    const form = { ...emptyCustomerForm(), standingOrderReference: ' PO-1 ', orderReferenceRequired: true };

    expect(toCustomerRequest(form, toNotificationRoutingForm(null))).toMatchObject({
      standingOrderReference: 'PO-1',
      orderReferenceRequired: true,
    });
  });
});
