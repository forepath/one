import { permanentSpoolError } from '@decabill/output-api';

import { createTestDocuments, createTestJob } from '../testing/output-kinds.testing';

import { DocumentSendSpool } from './document-send.spool';

describe('DocumentSendSpool', () => {
  const claimedAt = new Date('2026-11-25T09:00:00Z');
  const job = (payload: Record<string, unknown>) =>
    createTestJob({
      documentType: 'invoice',
      documentId: 'inv-1',
      payload: { documentType: 'invoice', claimedAt: claimedAt.toISOString(), adminUserId: 'admin-1', ...payload },
    });
  const setup = () => {
    const { document, source, documents } = createTestDocuments();
    const delivery = { assertChannelReady: jest.fn() };
    const letters = { dispatch: jest.fn(async () => ({ externalId: 'ext-1' })) };
    const postalLetters = { findByDocumentClaim: jest.fn(async (): Promise<object | null> => null) };
    const preferredLetters = { sendIfPreferred: jest.fn() };
    const handler = new DocumentSendSpool(
      documents,
      delivery as never,
      letters as never,
      postalLetters as never,
      preferredLetters as never,
    );

    return { document, source, delivery, letters, postalLetters, preferredLetters, handler };
  };

  it('emails the document, records it, and posts it for customers who prefer letters', async () => {
    const { handler, source, document, letters, preferredLetters } = setup();

    await expect(handler.run(job({ channel: 'email' }))).resolves.toEqual({});

    expect(source.open).toHaveBeenCalledWith('inv-1', claimedAt);
    expect(document.recordSent).toHaveBeenCalledWith({
      channel: 'email',
      sentAt: claimedAt.toISOString(),
      spoolJobId: 'job-1',
      supplementary: false,
      adminUserId: 'admin-1',
    });
    expect(preferredLetters.sendIfPreferred).toHaveBeenCalledWith({
      documentType: 'invoice',
      documentId: 'inv-1',
      documentNumber: 'INV-1',
      userId: 'user-1',
      adminUserId: 'admin-1',
    });
    expect(letters.dispatch).not.toHaveBeenCalled();
  });

  it('ends the job when the customer has no address', async () => {
    const { handler, document } = setup();

    document.sendEmail.mockResolvedValue(false);

    await expect(handler.run(job({ channel: 'email' }))).rejects.toEqual(
      permanentSpoolError('Customer has no billing email address; nothing was sent'),
    );
    expect(document.recordSent).not.toHaveBeenCalled();
  });

  it('sends nothing when the document is no longer waiting for this job', async () => {
    const { handler, source, document } = setup();

    source.open.mockRejectedValue(permanentSpoolError('The document is no longer waiting for this delivery'));

    await expect(handler.run(job({ channel: 'email' }))).rejects.toThrow(/no longer waiting/);
    expect(document.sendEmail).not.toHaveBeenCalled();
  });

  it('posts the document with everything that goes with it', async () => {
    const { handler, letters, document, preferredLetters } = setup();

    await expect(handler.run(job({ channel: 'letter' }))).resolves.toEqual({ payload: { externalLetterId: 'ext-1' } });

    expect(letters.dispatch).toHaveBeenCalledWith({
      documentType: 'invoice',
      documentId: 'inv-1',
      documentNumber: 'INV-1',
      documentDate: null,
      userId: 'user-1',
      pdfs: [Buffer.from('%PDF')],
      claimedAt,
      adminUserId: 'admin-1',
      supplementary: false,
    });
    expect(document.recordSent).toHaveBeenCalledWith(expect.objectContaining({ channel: 'letter' }));
    expect(preferredLetters.sendIfPreferred).not.toHaveBeenCalled();
  });

  it('never posts a letter twice when a job was interrupted', async () => {
    const { handler, letters, postalLetters, document } = setup();

    postalLetters.findByDocumentClaim.mockResolvedValue({ externalId: 'ext-0' });

    await expect(handler.run(job({ channel: 'letter' }))).resolves.toEqual({ payload: { externalLetterId: 'ext-0' } });
    expect(postalLetters.findByDocumentClaim).toHaveBeenCalledWith('invoice', 'inv-1', claimedAt);
    expect(letters.dispatch).not.toHaveBeenCalled();
    expect(document.recordSent).not.toHaveBeenCalled();
  });

  it('opens the document again when the job is abandoned', async () => {
    const { handler, source } = setup();

    await handler.onAbandoned(job({ channel: 'letter' }));

    expect(source.release).toHaveBeenCalledWith('inv-1', claimedAt);
  });

  it('marks the document as sent again before a retry', async () => {
    const { handler, source, delivery } = setup();
    const payload = await handler.prepareRetry(job({ channel: 'letter', externalLetterId: 'old' }));

    expect(source.getSendable).toHaveBeenCalledWith('inv-1', true);
    expect(delivery.assertChannelReady).toHaveBeenCalledWith('letter', 'user-1');
    expect(source.claim).toHaveBeenCalledWith('inv-1', new Date(payload['claimedAt'] as string), 'letter');
    expect(payload).not.toHaveProperty('externalLetterId');
    expect(new Date(payload['claimedAt'] as string).getTime()).toBeGreaterThan(claimedAt.getTime());

    source.claim.mockResolvedValueOnce(false);
    await expect(handler.prepareRetry(job({ channel: 'letter' }))).rejects.toThrow(
      'The document has been sent meanwhile',
    );
  });

  describe('a letter in addition to an email', () => {
    const letter = job({ channel: 'letter', supplementary: true });

    it('needs no mark and leaves the one of the email alone', async () => {
      const { handler, source, letters, document } = setup();

      await expect(handler.run(letter)).resolves.toEqual({ payload: { externalLetterId: 'ext-1' } });
      await handler.onAbandoned(letter);

      expect(source.open).toHaveBeenCalledWith('inv-1', null);
      expect(letters.dispatch).toHaveBeenCalledWith(expect.objectContaining({ supplementary: true, claimedAt }));
      expect(document.recordSent).toHaveBeenCalledWith(
        expect.objectContaining({ supplementary: true, sentAt: expect.any(Date) }),
      );
      expect(source.release).not.toHaveBeenCalled();
    });

    it('keeps its key when it is tried again', async () => {
      const { handler, source, delivery } = setup();
      const payload = await handler.prepareRetry(letter);

      expect(payload).toEqual(letter.payload);
      expect(delivery.assertChannelReady).toHaveBeenCalledWith('letter', 'user-1');
      expect(source.claim).not.toHaveBeenCalled();
    });
  });

  it('refuses input that it does not know', async () => {
    await expect(setup().handler.run(job({ channel: 'fax' }))).rejects.toEqual(
      permanentSpoolError('Invalid document send job'),
    );
  });
});
