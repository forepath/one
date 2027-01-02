import { DocumentsEmailsService } from './documents-emails.service';

describe('DocumentsEmailsService', () => {
  const emails = { send: jest.fn(), sendToParty: jest.fn(), findCheckoutEmail: jest.fn() };
  const service = new DocumentsEmailsService(emails as never);
  const format = {
    language: 'en',
    amount: (value: number, currency: string) => `${value} ${currency}`,
    date: (value?: string | null) => value ?? undefined,
    dateLabel: (value?: string | null) => value ?? undefined,
  };

  beforeEach(() => {
    jest.clearAllMocks();
    emails.send.mockResolvedValue(true);
    emails.sendToParty.mockResolvedValue(true);
  });

  const input = {
    document: { id: 'd1', number: 'D-1', title: 'Contract', message: ' Please sign ', expiresAt: '2027-02-01' },
    party: { kind: 'external', email: 'signer@example.com', name: 'Grace' },
    signingUrl: 'https://example.com/sign',
    personalLink: true,
    senderName: 'Acme',
  };

  it('asks for a signature and reminds', async () => {
    await service.publishDocumentSignatureRequest(input as never);
    await service.publishDocumentSignatureRequest({ ...input, reminder: true } as never);

    expect(emails.sendToParty.mock.calls.map(([{ eventType }]) => eventType)).toEqual([
      'document.signature_requested',
      'document.signature_reminder',
    ]);
    expect(emails.sendToParty.mock.calls[0][0].context(format)).toMatchObject({
      senderName: 'Acme',
      signingUrl: 'https://example.com/sign',
      personalLink: true,
      message: 'Please sign',
      expiresAtLabel: '2027-02-01',
    });
  });
});
