import { BadRequestException } from '@nestjs/common';

import { createTestDocuments } from '../testing/output-kinds.testing';

import { DocumentDeliveryService } from './document-delivery.service';

describe('DocumentDeliveryService', () => {
  const setup = (title = 'Invoice') => {
    const { source, documents } = createTestDocuments(title);
    const spooler = { create: jest.fn(async (): Promise<object> => ({ id: 'job-1' })) };
    const letters = { prepare: jest.fn() };
    const emails = { hasRecipient: jest.fn(async () => true) };
    const delivery = new DocumentDeliveryService(spooler as never, documents, letters as never, emails as never);

    return { delivery, source, spooler, letters, emails };
  };
  const invoice = { documentType: 'invoice', documentId: 'inv-1' } as const;

  it('marks the document as sent and creates a job for the email', async () => {
    const { delivery, source, spooler, emails } = setup();

    await expect(delivery.send({ ...invoice, channel: 'email', adminUserId: 'admin-1' })).resolves.toEqual({
      id: 'job-1',
    });

    const [[, claimedAt]] = source.claim.mock.calls as unknown as [[string, Date, string]];

    expect(source.getSendable).toHaveBeenCalledWith('inv-1');
    expect(source.claim).toHaveBeenCalledWith('inv-1', expect.any(Date), 'email');
    expect(emails.hasRecipient).toHaveBeenCalledWith('user-1');
    expect(spooler.create).toHaveBeenCalledWith({
      kind: 'document.send',
      outputTarget: 'email',
      title: 'Invoice INV-1 by email',
      documentType: 'invoice',
      documentId: 'inv-1',
      createdByUserId: 'admin-1',
      payload: {
        documentType: 'invoice',
        channel: 'email',
        claimedAt: claimedAt.toISOString(),
        adminUserId: 'admin-1',
      },
    });
  });

  it('creates a job for a letter when letters are possible', async () => {
    const { delivery, spooler, letters } = setup('Credit note');

    await delivery.send({ documentType: 'credit_note', documentId: 'inv-1', channel: 'letter' });

    expect(letters.prepare).toHaveBeenCalledWith('user-1');
    expect(spooler.create).toHaveBeenCalledWith(
      expect.objectContaining({ outputTarget: 'postal', title: 'Credit note INV-1 by letter', createdByUserId: null }),
    );
  });

  it('leaves the document open when the customer cannot get it this way', async () => {
    const { delivery, source, spooler, letters, emails } = setup();

    emails.hasRecipient.mockResolvedValue(false);
    await expect(delivery.send({ ...invoice, channel: 'email' })).rejects.toThrow(/no billing email/);

    letters.prepare.mockRejectedValue(new BadRequestException('Postal delivery is not configured'));
    await expect(delivery.send({ ...invoice, channel: 'letter' })).rejects.toThrow(/not configured/);

    source.getSendable.mockRejectedValue(new BadRequestException('It is a draft'));
    await expect(delivery.send({ ...invoice, channel: 'email' })).rejects.toThrow('It is a draft');

    expect(source.claim).not.toHaveBeenCalled();
    expect(spooler.create).not.toHaveBeenCalled();
  });

  it('sends nothing twice', async () => {
    const { delivery, source, spooler } = setup('Offer');

    source.claim.mockResolvedValue(false);

    await expect(delivery.send({ ...invoice, channel: 'letter' })).rejects.toEqual(
      new BadRequestException('Offer has already been sent'),
    );
    expect(spooler.create).not.toHaveBeenCalled();
  });

  it('opens the document again when there is no job', async () => {
    const { delivery, source, spooler } = setup();

    spooler.create.mockRejectedValue(new Error('db down'));

    await expect(delivery.send({ ...invoice, channel: 'letter' })).rejects.toThrow('db down');

    const [[, claimedAt]] = source.claim.mock.calls as unknown as [[string, Date]];

    expect(source.release).toHaveBeenCalledWith('inv-1', claimedAt);
  });

  it('refuses documents that nobody brings', async () => {
    await expect(
      setup().delivery.send({ ...invoice, documentType: 'poster' as never, channel: 'email' }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });
});
