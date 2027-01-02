import { referenceOfJob, referenceOfLetter } from './document-references.utils';

describe('references in the audit log', () => {
  it.each([
    ['invoice', { invoiceId: 'd' }, { invoiceId: 'd' }],
    ['credit_note', { invoiceId: 'd' }, { invoiceId: 'd' }],
    ['offer', { offerId: 'd' }, { offerId: 'd' }],
    ['dunning_notice', {}, {}],
    ['order_confirmation', { invoiceId: 'd' }, { offerId: 'd' }],
    ['signed_document', { invoiceId: 'd' }, { invoiceId: 'd' }],
  ] as const)('of %s', (type, ofJob, ofLetter) => {
    expect(referenceOfJob(type, 'd')).toEqual(ofJob);
    expect(referenceOfLetter(type, 'd')).toEqual(ofLetter);
  });

  it('are empty for jobs without a document', () => {
    expect(referenceOfJob(null, null)).toEqual({});
  });
});
