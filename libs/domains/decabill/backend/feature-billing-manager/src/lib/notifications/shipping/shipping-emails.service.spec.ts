import { ShippingEmailsService } from './shipping-emails.service';

describe('ShippingEmailsService', () => {
  const emails = { send: jest.fn().mockResolvedValue(true) };
  const service = new ShippingEmailsService(emails as never);
  const sent = () => emails.send.mock.calls[emails.send.mock.calls.length - 1][0];

  beforeEach(() => emails.send.mockClear());

  it('lists the items, and the tracking only when there is one', async () => {
    await service.publishShipmentShipped({
      userId: 'user-1',
      shipmentNumber: 'SHP-1',
      carrierLabel: 'DHL',
      trackingNumber: null,
      items: [{ name: 'Cable', articleNumber: 'ART-1', quantity: 1.5 }],
    } as never);

    expect(sent()).toEqual(expect.objectContaining({ userId: 'user-1', templateKey: 'shipment-shipped' }));
    expect(sent().context({ language: 'de' })).toEqual({
      shipmentNumber: 'SHP-1',
      carrierLabel: 'DHL',
      items: [{ name: 'Cable', articleNumber: 'ART-1', quantity: '1,5' }],
    });
  });
});
