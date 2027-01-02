import { isPermanentSpoolError } from '@decabill/output-api';

import { readDocumentSendPayload } from './document-send-payload.utils';

describe('input of jobs that send documents', () => {
  const payload = { documentType: 'offer', channel: 'email', claimedAt: '2027-01-02T10:00:00.000Z', adminUserId: null };
  const read = (patch: object, documentId: string | null = 'd1') =>
    readDocumentSendPayload({ documentId, payload: { ...payload, ...patch } } as never);

  it('is used as it was stored', () => {
    expect(read({ externalLetterId: 'ext' })).toEqual({ ...payload, externalLetterId: 'ext' });
  });

  it.each([{ documentType: 'poster' }, { channel: 'manual' }, { claimedAt: 1 }])(
    'ends the job when something is wrong: %j',
    (patch) => expect(() => read(patch)).toThrow('Invalid document send job'),
  );

  it('ends the job when the document is missing, and does not try again', () => {
    let failure: unknown;

    try {
      read({}, null);
    } catch (error) {
      failure = error;
    }

    expect(isPermanentSpoolError(failure)).toBe(true);
  });
});
