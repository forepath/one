import { NotificationRoutingGroup } from '@decabill/notifications-api';

import { CustomerEmailsService } from './customer-emails.service';

describe('CustomerEmailsService', () => {
  const publish = jest.fn();
  const directory = { findProfile: jest.fn(), findAccountEmail: jest.fn(), findReferenceRoute: jest.fn() };
  const languages = {
    ofRecord: jest.fn(() => 'de'),
    forProfile: jest.fn(() => 'en'),
    defaultLanguage: jest.fn(() => 'de'),
    translate: jest.fn(() => 'Customer'),
  };
  const service = new CustomerEmailsService({ publish } as never, directory as never, languages as never);
  const email = {
    eventType: 'invoice.issued',
    templateKey: 'invoice-issued',
    userId: 'u1',
    routing: NotificationRoutingGroup.INVOICING,
    context: () => ({ number: 'R-1' }),
  };
  const sent = () => publish.mock.calls.at(-1)?.[0];

  beforeEach(() => {
    jest.clearAllMocks();
    directory.findProfile.mockResolvedValue({ id: 'p1', email: 'profile@example.com', firstName: 'Ada' });
    directory.findAccountEmail.mockResolvedValue('account@example.com');
    directory.findReferenceRoute.mockResolvedValue(null);
  });

  it('writes to the address of the profile, else of the account', async () => {
    await expect(service.send(email as never)).resolves.toBe(true);
    expect(sent()).toMatchObject({ to: 'profile@example.com', language: 'en' });
    expect(sent().templateContext).toEqual({ recipientName: 'Ada', number: 'R-1' });

    directory.findProfile.mockResolvedValue(null);
    await service.send(email as never);
    expect(sent()).toMatchObject({ to: 'account@example.com' });
    expect(sent().templateContext).toMatchObject({ recipientName: 'Customer', greetingFallback: true });
  });

  it('prefers the route of the group, and the reference to both', async () => {
    directory.findProfile.mockResolvedValue({
      id: 'p1',
      email: 'profile@example.com',
      notificationRouting: { invoicing: { email: 'group@example.com', cc: ['copy@example.com'] } },
    });
    await service.send(email as never);
    expect(sent()).toMatchObject({ to: 'group@example.com', cc: ['copy@example.com'] });

    directory.findReferenceRoute.mockResolvedValue({ email: 'reference@example.com', cc: [] });
    await service.send({ ...email, document: {} } as never);
    expect(sent().to).toBe('reference@example.com');
    expect(sent()).not.toHaveProperty('cc');
  });

  it('sends nothing without an address', async () => {
    directory.findProfile.mockResolvedValue(null);
    directory.findAccountEmail.mockResolvedValue(undefined);

    await expect(service.send(email as never)).resolves.toBe(false);
    await expect(service.hasRecipient('u1')).resolves.toBe(false);
    expect(publish).not.toHaveBeenCalled();
  });

  it('writes to other parties in the language of the document', async () => {
    const party = { kind: 'external', email: ' signer@example.com ', name: 'Grace' };

    await expect(service.sendToParty({ ...email, party, language: 'en' } as never)).resolves.toBe(true);
    expect(sent()).toMatchObject({ to: 'signer@example.com', language: 'en' });
    expect(sent().templateContext).toMatchObject({ recipientName: 'Grace' });
    expect(directory.findProfile).not.toHaveBeenCalled();
  });

  it('writes to a given address', async () => {
    await service.sendTo({ ...email, to: 'x@example.com', language: 'en' } as never);

    expect(sent()).toMatchObject({ to: 'x@example.com', templateContext: { number: 'R-1' } });
  });

  it('names the address for the payment provider', () => {
    const routed = { email: 'a@example.com', notificationRouting: { payments: { email: 'pay@example.com', cc: [] } } };

    expect(service.findCheckoutEmail(routed as never)).toBe('pay@example.com');
    expect(service.findCheckoutEmail({ email: 'a@example.com' } as never)).toBe('a@example.com');
    expect(service.findCheckoutEmail(null)).toBeNull();
  });
});
