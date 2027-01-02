import { BadRequestException } from '@nestjs/common';

import { parseNotificationRouteInput, parseNotificationRoutingInput } from './notification-routing-input.utils';

describe('notification routing input', () => {
  it('parses a reference route and clears it with null or an empty recipient', () => {
    expect(parseNotificationRouteInput({ email: 'po@x.de', cc: ['a@x.de'] })).toEqual({
      email: 'po@x.de',
      cc: ['a@x.de'],
    });
    expect(parseNotificationRouteInput(null)).toBeNull();
    expect(parseNotificationRouteInput({ email: '', cc: [] })).toBeNull();
  });

  it('refuses carbon copies without a recipient', () => {
    expect(() => parseNotificationRouteInput({ email: ' ', cc: ['a@x.de'] })).toThrow(BadRequestException);
    expect(() => parseNotificationRoutingInput({ payments: { email: '', cc: ['a@x.de'] } })).toThrow(/payments/);
  });

  it('parses a profile routing into its canonical form', () => {
    expect(
      parseNotificationRoutingInput({ invoicing: { email: 'ap@x.de', cc: [] }, sales: null, service: { email: '' } }),
    ).toEqual({ invoicing: { email: 'ap@x.de', cc: [] } });
    expect(parseNotificationRoutingInput(null)).toEqual({});
  });
});
