import { DocumentLettersService } from './document-letters.service';

describe('DocumentLettersService', () => {
  it('hands signed documents to the letters', async () => {
    const letters = { sendIfPreferred: jest.fn() };

    await new DocumentLettersService({ get: () => letters } as never).sendPreferredLetter({
      id: 'd1',
      number: 'DOC-1',
      customerUserId: 'u1',
    });

    expect(letters.sendIfPreferred).toHaveBeenCalledWith({
      documentType: 'signed_document',
      documentId: 'd1',
      documentNumber: 'DOC-1',
      userId: 'u1',
    });
  });
});
