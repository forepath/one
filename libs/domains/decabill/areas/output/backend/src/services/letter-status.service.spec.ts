import { DeliverableDocumentType } from '@decabill/output-api';
import { PostalLetterStatus } from '@forepath/decabill/backend/util-contributor-host';
import { getTenantIdOrDefault } from '@forepath/shared/backend/util-http-context';
import { NotFoundException, UnauthorizedException } from '@nestjs/common';

import { createTestDocuments } from '../testing/output-kinds.testing';
import { createTestPostalProvider } from '../testing/postal-provider.testing';

import { LetterStatusService } from './letter-status.service';

const { SUBMITTED, ACTION_REQUIRED, CANCELLED, SENT, DELIVERED, UNDELIVERABLE } = PostalLetterStatus;

describe('LetterStatusService', () => {
  const claimedAt = new Date('2026-11-25T09:00:00Z');
  const letter = (status: PostalLetterStatus, patch: Record<string, unknown> = {}) => ({
    id: 'letter-1',
    tenantId: 'tenant-b',
    userId: 'user-1',
    documentType: DeliverableDocumentType.INVOICE,
    documentId: 'doc-1',
    documentNumber: 'INV-1',
    provider: 'pingen',
    externalId: 'ext-1',
    status,
    claimedAt,
    ...patch,
  });
  const setup = (current: object | null = letter(SUBMITTED)) => {
    const provider = createTestPostalProvider();
    const { documents, source } = createTestDocuments();
    const repository = {
      findByProviderExternalId: jest.fn(async () => current),
      transitionStatus: jest.fn(async () => true),
    };
    const events = { publishLetter: jest.fn() };
    const auditLog = { log: jest.fn() };
    const service = new LetterStatusService(
      { find: (type: string) => (type === 'pingen' ? provider : null) } as never,
      documents,
      repository as never,
      events as never,
      auditLog as never,
    );
    const receive = (status: PostalLetterStatus, reason?: string, externalLetterId = 'ext-1') => {
      provider.parseWebhookEvent.mockReturnValue({ externalLetterId, status, reason });

      return service.receive('pingen', '{}', { signature: 'ok' });
    };

    return { provider, source, repository, events, auditLog, service, receive };
  };

  it('refuses unknown services and takes messages about unknown letters', async () => {
    const { service, provider } = setup(null);

    await expect(service.receive('other', '{}', {})).rejects.toBeInstanceOf(NotFoundException);
    await expect(service.receive('pingen', '{}', {})).resolves.toBe('ignored');
    expect(provider.verifyWebhookSignature).not.toHaveBeenCalled();
  });

  it('checks the signature with the key of the tenant of the letter', async () => {
    const { service, provider, repository } = setup();
    let tenant: string | undefined;

    provider.verifyWebhookSignature.mockImplementation(() => {
      tenant = getTenantIdOrDefault();

      return false;
    });

    await expect(service.receive('pingen', '{}', { signature: ['bad'] })).rejects.toBeInstanceOf(UnauthorizedException);
    expect(tenant).toBe('tenant-b');
    expect(provider.verifyWebhookSignature).toHaveBeenCalledWith('{}', 'bad');
    expect(repository.transitionStatus).not.toHaveBeenCalled();
  });

  it('writes down and tells others what happened to the letter', async () => {
    const { receive, repository, auditLog, events } = setup();

    await expect(receive(ACTION_REQUIRED, 'Address not found')).resolves.toBe('processed');

    expect(repository.transitionStatus).toHaveBeenCalledWith(
      'letter-1',
      'submitted',
      'action_required',
      'Address not found',
    );
    expect(auditLog.log).toHaveBeenCalledWith({
      process: 'postal_letter.status',
      level: 'warn',
      message: 'Letter for invoice INV-1 is now action_required',
      invoiceId: 'doc-1',
      userId: 'user-1',
      context: {
        provider: 'pingen',
        externalId: 'ext-1',
        previousStatus: 'submitted',
        supplementary: false,
        status: 'action_required',
        reason: 'Address not found',
        documentEffect: 'released',
      },
    });
    expect(events.publishLetter).toHaveBeenCalledWith(
      'letter.action_required',
      expect.objectContaining({ id: 'letter-1', status: 'action_required' }),
      { previousStatus: 'submitted', documentEffect: 'released' },
    );
  });

  it.each([
    [SUBMITTED, ACTION_REQUIRED, 'open'],
    [SUBMITTED, CANCELLED, 'open'],
    [ACTION_REQUIRED, SENT, 'sent'],
    [ACTION_REQUIRED, DELIVERED, 'sent'],
    [SUBMITTED, SENT, 'as it was'],
    [SENT, DELIVERED, 'as it was'],
    [SENT, UNDELIVERABLE, 'as it was'],
  ])('a letter that goes from %s to %s leaves its document %s', async (from, to, effect) => {
    const { receive, source } = setup(letter(from));

    await expect(receive(to)).resolves.toBe('processed');

    expect(source.release.mock.calls).toEqual(effect === 'open' ? [['doc-1', claimedAt]] : []);
    expect(source.claim.mock.calls).toEqual(effect === 'sent' ? [['doc-1', claimedAt, 'letter']] : []);
  });

  it('leaves the document alone when the letter was posted in addition to an email', async () => {
    const { receive, source, auditLog } = setup(letter(SUBMITTED, { supplementary: true }));

    await expect(receive(ACTION_REQUIRED)).resolves.toBe('processed');

    expect(source.release).not.toHaveBeenCalled();
    expect(auditLog.log).toHaveBeenCalledWith(
      expect.objectContaining({ context: expect.objectContaining({ supplementary: true, documentEffect: null }) }),
    );
  });

  it.each([
    [DeliverableDocumentType.CREDIT_NOTE, { invoiceId: 'doc-1' }],
    [DeliverableDocumentType.OFFER, { offerId: 'doc-1' }],
    [DeliverableDocumentType.ORDER_CONFIRMATION, { offerId: 'doc-1' }],
    [DeliverableDocumentType.DUNNING_NOTICE, {}],
    [DeliverableDocumentType.SIGNED_DOCUMENT, { invoiceId: 'doc-1' }],
  ])('names %s in the audit log', async (documentType, reference) => {
    const { receive, auditLog } = setup(letter(SUBMITTED, { documentType }));

    await receive(SENT);

    const [[{ invoiceId, offerId }]] = auditLog.log.mock.calls;

    expect(JSON.parse(JSON.stringify({ invoiceId, offerId }))).toEqual(reference);
  });

  it('ignores repeated and late messages and those about another letter', async () => {
    await expect(setup(letter(DELIVERED)).receive(SENT)).resolves.toBe('ignored');

    const { receive, repository, source } = setup();

    await expect(receive(SENT, undefined, 'ext-2')).resolves.toBe('ignored');

    repository.transitionStatus.mockResolvedValue(false);
    await expect(receive(CANCELLED)).resolves.toBe('ignored');
    expect(source.release).not.toHaveBeenCalled();
  });
});
