import type { DocumentSent } from '@decabill/output-api';

import { describeDocumentSent, publishDocumentSent, toLetterCover } from './document-delivery.utils';

describe('sending documents', () => {
  const sent: DocumentSent = {
    channel: 'letter',
    sentAt: '2027-01-02T10:00:00.000Z',
    spoolJobId: 'j',
    supplementary: false,
    adminUserId: 'admin-1',
  };

  it('has its own process in the audit log for letters', () => {
    expect(describeDocumentSent(sent, 'offer.send', 'offer OFF-1')).toEqual({
      process: 'offer.send_letter',
      level: 'info',
      message: 'Sent offer OFF-1 to the customer as a letter',
    });
    expect(describeDocumentSent({ ...sent, channel: 'email' }, 'offer.send', 'offer OFF-1')).toMatchObject({
      process: 'offer.send',
      message: 'Sent offer OFF-1 to the customer',
    });
  });

  it('never tells others who has sent it, and goes on when that fails', () => {
    const publish = jest.fn(() => {
      throw new Error('down');
    });

    expect(() => publishDocumentSent(sent, publish)).not.toThrow();
    expect(publish).toHaveBeenCalledWith({
      channel: 'letter',
      sentAt: '2027-01-02T10:00:00.000Z',
      spoolJobId: 'j',
      supplementary: false,
    });
  });

  it('takes the reference and the language of the document for the cover page', () => {
    expect(toLetterCover({ customerOrderReference: 'PO-1', language: 'de' })).toEqual({
      customerReference: 'PO-1',
      language: 'de',
    });
    expect(toLetterCover({ language: 'de' }, 'en')).toEqual({ customerReference: null, language: 'en' });
    expect(toLetterCover(null)).toEqual({ customerReference: null, language: null });
  });
});
