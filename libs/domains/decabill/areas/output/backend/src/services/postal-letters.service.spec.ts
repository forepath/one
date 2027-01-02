import { DeliverableDocumentType } from '@decabill/output-api';
import { PostalProviderError } from '@forepath/decabill/backend/util-contributor-host';
import { runWithTenantId } from '@forepath/shared/backend/util-http-context';
import { BadRequestException } from '@nestjs/common';

import { OUTPUT_SETTINGS } from '../constants/output.settings';
import { createTestDocuments } from '../testing/output-kinds.testing';
import { createTestPostalProvider } from '../testing/postal-provider.testing';
import type { PostalLetterRequest } from '../types/letters.types';
import { toLetterKey } from '../utils/letters.utils';

import { PostalLettersService } from './postal-letters.service';

describe('PostalLettersService', () => {
  const claimedAt = new Date('2026-11-25T09:00:00Z');
  const request: PostalLetterRequest = {
    documentType: DeliverableDocumentType.INVOICE,
    documentId: 'inv-1',
    documentNumber: 'INV/2026 1',
    documentDate: null,
    userId: 'user-1',
    pdfs: [Buffer.from('%PDF')],
    claimedAt,
    adminUserId: 'admin-1',
    supplementary: false,
  };
  const address = { company: 'Acme', addressLine1: 'Hauptstr. 1', postalCode: '10115', city: 'Berlin', country: 'DE' };
  const setup = (settings: Record<string, unknown> = {}) => {
    const provider = createTestPostalProvider();
    const providers = { findDefault: jest.fn((): unknown => provider) };
    const pdfs = { build: jest.fn(async () => ({ pdf: Buffer.from('%PDF'), pageCount: 3 })) };
    const { documents, source } = createTestDocuments();
    const repository = { create: jest.fn(async (letter: object) => ({ id: 'letter-1', ...letter })) };
    const events = { publishLetter: jest.fn() };
    const customers = { findByUserId: jest.fn(async (): Promise<object> => address) };
    const auditLog = { log: jest.fn() };
    const service = new PostalLettersService(
      providers as never,
      pdfs as never,
      documents,
      repository as never,
      events as never,
      customers as never,
      { assertConfigured: jest.fn(), getConfig: () => ({ name: 'Issuer' }) } as never,
      auditLog as never,
      { ...OUTPUT_SETTINGS.values, ...settings },
    );
    const dispatch = (patch: Partial<PostalLetterRequest> = {}) =>
      runWithTenantId('tenant-a', () => service.dispatch({ ...request, ...patch }));

    return { provider, providers, pdfs, source, repository, events, customers, auditLog, service, dispatch };
  };

  it('needs a postal service and a complete address', async () => {
    const { service, providers, customers } = setup();

    providers.findDefault.mockReturnValueOnce(null);
    await expect(service.prepare('user-1')).rejects.toThrow(/not configured/);

    customers.findByUserId.mockResolvedValueOnce({ company: 'Acme' });
    await expect(service.prepare('user-1')).rejects.toThrow(/no complete postal address/);
  });

  it('builds the letter, posts it and keeps it with the tenant', async () => {
    const { dispatch, provider, pdfs, events, auditLog } = setup();
    const saved = await dispatch();

    expect(pdfs.build).toHaveBeenCalledWith(
      expect.objectContaining({
        pdfs: request.pdfs,
        coverPage: true,
        addressPosition: 'left',
        duplex: false,
        documentType: 'invoice',
        language: 'en',
        returnAddress: true,
      }),
    );
    expect(provider.sendLetter).toHaveBeenCalledWith(
      expect.objectContaining({
        fileName: 'INV_2026_1.pdf',
        idempotencyKey: toLetterKey('invoice', 'inv-1', claimedAt),
      }),
    );
    expect(saved).toMatchObject({ tenantId: 'tenant-a', externalId: 'ext-1', status: 'submitted', claimedAt });
    expect(auditLog.log).toHaveBeenCalledWith(
      expect.objectContaining({
        process: 'postal_letter.submit',
        message: 'Submitted invoice INV/2026 1 as a letter via Pingen',
        invoiceId: 'inv-1',
      }),
    );
    expect(events.publishLetter).toHaveBeenCalledWith('letter.submitted', saved);
  });

  it('follows the settings for the cover page and the address', async () => {
    const { dispatch, pdfs } = setup({ postalCoverPage: false, postalAddressPosition: 'right' });

    await dispatch();

    expect(pdfs.build).toHaveBeenCalledWith(expect.objectContaining({ coverPage: false, addressPosition: 'right' }));
  });

  it('writes the letter in the language of its document', async () => {
    const { dispatch, source, pdfs } = setup();

    source.getLetterCover.mockResolvedValue({ customerReference: 'PO-7', language: 'de' });

    await expect(dispatch()).resolves.toMatchObject({ language: 'de' });
    expect(pdfs.build).toHaveBeenCalledWith(expect.objectContaining({ language: 'de', customerReference: 'PO-7' }));
  });

  it('posts the letter without the reference when that cannot be read', async () => {
    const { dispatch, source, pdfs } = setup();

    source.getLetterCover.mockRejectedValue(new Error('down'));

    await expect(dispatch()).resolves.toMatchObject({ externalId: 'ext-1' });
    expect(pdfs.build).toHaveBeenCalledWith(expect.objectContaining({ language: 'en', customerReference: null }));
  });

  it('tries again after a failure but not after a refusal', async () => {
    const { dispatch, provider, repository } = setup();

    provider.sendLetter.mockRejectedValueOnce(new PostalProviderError('invalid', false));
    await expect(dispatch()).rejects.toBeInstanceOf(BadRequestException);

    provider.sendLetter.mockRejectedValueOnce(new PostalProviderError('timeout', true));
    await expect(dispatch()).rejects.toEqual(new Error('The letter could not be submitted to Pingen: timeout'));
    expect(repository.create).not.toHaveBeenCalled();
  });
});
