import {
  countNotificationRoutes,
  fromNotificationRouteForm,
  fromNotificationRoutingForm,
  toNotificationRoutingForm,
} from './notification-routing.types';

describe('notification routing form helpers', () => {
  it('builds a form with every group and copies the carbon copies', () => {
    const stored = { invoicing: { email: 'ap@example.com', cc: ['c@example.com'] } };
    const form = toNotificationRoutingForm(stored);

    expect(Object.keys(form)).toEqual(['invoicing', 'payments', 'sales', 'contracts', 'service']);
    expect(form.invoicing).toEqual({ email: 'ap@example.com', cc: ['c@example.com'] });
    expect(form.invoicing.cc).not.toBe(stored.invoicing.cc);
    expect(form.payments).toEqual({ email: '', cc: [] });
  });

  it('turns a form into the payload: trimmed, blank copies dropped, empty groups absent', () => {
    const form = toNotificationRoutingForm(null);

    form.invoicing = { email: ' ap@example.com ', cc: [' ', 'c@example.com '] };
    form.service = { email: '', cc: ['orphan@example.com'] };

    expect(fromNotificationRoutingForm(form)).toEqual({
      invoicing: { email: 'ap@example.com', cc: ['c@example.com'] },
      // Carbon copies without a recipient are sent as is: the API refuses them with a message.
      service: { email: '', cc: ['orphan@example.com'] },
    });
    expect(fromNotificationRouteForm({ email: ' ', cc: [''] })).toBeNull();
  });

  it('counts groups with a recipient', () => {
    expect(countNotificationRoutes({ invoicing: { email: 'a@x.de', cc: [] }, sales: { email: ' ', cc: [] } })).toBe(1);
    expect(countNotificationRoutes(null)).toBe(0);
  });
});
