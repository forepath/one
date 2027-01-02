import { IdentityEmailsService } from './identity-emails.service';

describe('IdentityEmailsService', () => {
  it('sends the email for the whole installation', async () => {
    const publish = jest.fn().mockResolvedValue(undefined);
    const email = {
      eventType: 'user.password_reset',
      to: 'ada@example.com',
      templateKey: 'password-reset',
      templateContext: { code: '123456' },
    };

    await new IdentityEmailsService({ publish } as never).publishEmail(email as never);
    expect(publish).toHaveBeenCalledWith({ ...email, scopeKey: 'instance' });
  });
});
