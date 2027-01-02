import { DunningEmailsService } from './dunning-emails.service';

describe('DunningEmailsService', () => {
  const emails = { send: jest.fn(), sendToParty: jest.fn(), findCheckoutEmail: jest.fn() };
  const service = new DunningEmailsService(emails as never);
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

  const notice = {
    id: 'n1',
    userId: 'u1',
    number: 'M-1',
    levelName: 'Reminder',
    totalDue: '10',
    chargesOpen: '0',
    currency: 'EUR',
    deadline: '2027-02-01',
  };

  it('sends the notice with its PDF', async () => {
    await expect(service.publishDunningNotice(notice as never, { invoiceNumber: 'R-1' } as never, 'key')).resolves.toBe(
      true,
    );
    const [email] = emails.send.mock.calls[0];

    expect(email).toMatchObject({
      eventType: 'dunning_notice.issued',
      record: notice,
      attachments: [{ storageKey: 'key', filename: 'M-1.pdf' }],
      correlationId: 'n1',
    });
    expect(email.context(format)).toEqual({
      levelName: 'Reminder',
      noticeNumber: 'M-1',
      invoiceNumber: 'R-1',
      amountLabel: '10 EUR',
      deadlineLabel: '2027-02-01',
      chargesLabel: '',
    });
  });
});
