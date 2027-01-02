import { AddressEmailsService } from './address-emails.service';

describe('AddressEmailsService', () => {
  const dispatcher = { publish: jest.fn() };
  const registrations = {
    event: (type: string) => (type === 'parcel.arrived' ? { email: { template: 'parcel-arrived' } } : undefined),
  };
  const service = new AddressEmailsService(registrations as never, dispatcher as never);
  const email = { to: 'door@example.com', language: 'de', correlationId: 'p1', context: { title: 'Da' } } as const;

  it('sends the declared email to exactly the address', async () => {
    await service.send('parcel.arrived', email);

    expect(dispatcher.publish).toHaveBeenCalledWith({
      to: 'door@example.com',
      eventType: 'parcel.arrived',
      templateKey: 'parcel-arrived',
      language: 'de',
      correlationId: 'p1',
      templateContext: { title: 'Da' },
      scopeKey: 'default',
    });
  });

  it('tells when it cannot be sent', async () => {
    await expect(service.send('parcel.lost', email)).rejects.toThrow('parcel.lost');

    dispatcher.publish.mockRejectedValueOnce(new Error('queue down'));
    await expect(service.send('parcel.arrived', email)).rejects.toThrow('queue down');
  });
});
