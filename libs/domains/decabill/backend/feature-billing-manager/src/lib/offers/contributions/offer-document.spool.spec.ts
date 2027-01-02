// archiver ships EcmaScript modules only. No export runs here.
jest.mock('archiver', () => ({ ZipArchive: jest.fn() }));

import { createSpooledJob, SPOOL_ID } from '../../testing/output.testing';

import { OfferDocumentSpool } from './offer-document.spool';

describe('OfferDocumentSpool', () => {
  const buffer = Buffer.from('file');
  const spool = new OfferDocumentSpool({
    readPdf: async () => ({ buffer, filename: 'OFF-1.pdf' }),
    readConfirmationPdf: async () => ({ buffer, filename: 'OFF-1-OC.pdf' }),
  } as never);

  it.each([
    [undefined, 'OFF-1.pdf'],
    ['confirmation', 'OFF-1-OC.pdf'],
  ])('prints the offer or its confirmation: %s', async (document, fileName) => {
    await expect(spool.run(createSpooledJob({ offerId: SPOOL_ID, document }))).resolves.toEqual({
      output: { content: buffer, fileName, contentType: 'application/pdf' },
    });
  });
});
