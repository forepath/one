import { NOW } from '../testing/alert-fixtures.testing';

import { AlertEmailService } from './alert-email.service';

describe('AlertEmailService', () => {
  const send = jest.fn();
  const users = { findByIdForTenant: jest.fn(async () => ({ email: ' me@example.com ' })) };
  const service = new AlertEmailService(users as never, { getLanguage: async () => 'de' } as never, { send });

  beforeEach(() => jest.clearAllMocks());

  it('sends an alert to exactly the address of the channel', async () => {
    const message = { kind: 'resolved', ruleName: 'CPU', serviceName: 'Shop', startedAt: NOW, resolvedAt: NOW };

    await service.sendMessage('ops@example.com', message as never, 'en', 'delivery');
    expect(send).toHaveBeenCalledWith('alert.channel_message', {
      to: 'ops@example.com',
      language: 'en',
      correlationId: 'delivery',
      context: expect.objectContaining({ title: expect.stringContaining('CPU'), isTest: false, isResolved: true }),
    });
  });

  it('sends the code with its time', async () => {
    await service.sendCode('ops@example.com', 'AB12CD', 'de', 'channel-1');
    expect(send).toHaveBeenCalledWith('alert.channel_code_requested', {
      to: 'ops@example.com',
      language: 'de',
      correlationId: 'channel-1',
      context: { code: 'AB12CD', minutes: 15 },
    });
  });

  it('knows the login email', async () => {
    await expect(service.loginEmail('u')).resolves.toBe('me@example.com');
    users.findByIdForTenant.mockResolvedValueOnce(null as never);
    await expect(service.loginEmail('u')).resolves.toBeNull();
  });
});
