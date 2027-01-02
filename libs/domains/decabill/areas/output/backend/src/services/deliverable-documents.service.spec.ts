import { DELIVERABLE_DOCUMENTS, isPermanentSpoolError } from '@decabill/output-api';

import { DeliverableDocumentsService } from './deliverable-documents.service';

describe('DeliverableDocumentsService', () => {
  class Offers {}
  const source = { claim: jest.fn() };
  const offer = { type: 'offer', title: 'Offer', scope: 'offers:admin', source: Offers } as never;
  const registrations = { contributions: jest.fn(() => [{ registration: {}, value: offer }]) };
  const moduleRef = { get: jest.fn(() => source) };
  const documents = new DeliverableDocumentsService(registrations as never, moduleRef as never);

  it('finds who knows a document, wherever the class is', () => {
    expect(documents.find('offer')).toBe(offer);
    expect(documents.getTitle('offer')).toBe('Offer');
    expect(documents.getSource('offer')).toBe(source);
    expect(moduleRef.get).toHaveBeenCalledWith(Offers, { strict: false });
    expect(registrations.contributions).toHaveBeenCalledWith(DELIVERABLE_DOCUMENTS);
  });

  it('ends jobs for documents without an owner', () => {
    expect(documents.find('invoice')).toBeNull();

    try {
      documents.getSource('invoice');
      throw new Error('was found');
    } catch (error) {
      expect(isPermanentSpoolError(error)).toBe(true);
    }
  });
});
