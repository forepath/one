import { ShippingEventsService } from './shipping-events.service';

describe('ShippingEventsService', () => {
  const events = { publish: jest.fn() };
  const service = new ShippingEventsService(events as never);

  beforeEach(() => events.publish.mockClear());

  it('sends the event with its data and the customer', () => {
    service.publish('shipment.shipped', { id: 'record-1' }, 'user-1');

    expect(events.publish).toHaveBeenCalledWith('shipment.shipped', { id: 'record-1' }, 'user-1');
  });
});
