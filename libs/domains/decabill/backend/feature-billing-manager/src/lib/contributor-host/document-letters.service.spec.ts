import { OUTPUT_API } from '@decabill/output-api';

import { DocumentLettersService } from './document-letters.service';

describe('DocumentLettersService', () => {
  it('hands signed documents to the letters', async () => {
    const letters = { sendPreferredLetter: jest.fn() };

    await new DocumentLettersService({
      get: (token: string) => (token === OUTPUT_API ? letters : null),
    } as never).sendPreferredLetter({
      id: 'd1',
      number: 'DOC-1',
      customerUserId: 'u1',
    });

    expect(letters.sendPreferredLetter).toHaveBeenCalledWith({
      documentType: 'signed_document',
      documentId: 'd1',
      documentNumber: 'DOC-1',
      userId: 'u1',
    });
  });
});
