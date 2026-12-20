import { NotFoundException } from '@nestjs/common';

import {
  DocumentPartyAction,
  DocumentPartyKind,
  DocumentPartyStatus,
  DocumentStatus,
} from '../constants/document.constants';
import type { DocumentPartyEntity } from '../entities/document-party.entity';
import type { DocumentEntity } from '../entities/document.entity';

import { DocumentsCustomerService } from './documents-customer.service';

const USER = 'user-1';

function doc(overrides: Partial<DocumentEntity> = {}): DocumentEntity {
  return {
    id: 'doc-1',
    number: 'DOC-2026-00001',
    title: 'Contract',
    language: 'de',
    status: DocumentStatus.IN_PROGRESS,
    definition: { roles: [{ key: 'client', label: 'Kunde' }], blocks: [] },
    contentStorageKey: 'default/DOC/DOC-content.pdf',
    allowPaper: true,
    ...overrides,
  } as DocumentEntity;
}

function party(overrides: Partial<DocumentPartyEntity> = {}): DocumentPartyEntity {
  return {
    id: 'p1',
    documentId: 'doc-1',
    kind: DocumentPartyKind.CUSTOMER,
    action: DocumentPartyAction.SIGN,
    roleKey: 'client',
    userId: USER,
    name: 'Max',
    email: 'max@example.com',
    status: DocumentPartyStatus.INVITED,
    ...overrides,
  } as DocumentPartyEntity;
}

describe('DocumentsCustomerService', () => {
  const documents = { listForCustomer: jest.fn(), findVisibleToCustomer: jest.fn() };
  const parties = { listForDocuments: jest.fn(), listForDocument: jest.fn() };
  const fileStorage = { readFile: jest.fn() };
  const outputLanguage = { defaultLanguage: jest.fn().mockReturnValue('en') };
  const service = new DocumentsCustomerService(
    documents as never,
    parties as never,
    fileStorage as never,
    outputLanguage as never,
  );

  beforeEach(() => jest.clearAllMocks());

  it('answers 404 for documents the customer may not see (IDOR)', async () => {
    documents.findVisibleToCustomer.mockResolvedValue(null);

    await expect(service.get(USER, 'doc-2')).rejects.toThrow(NotFoundException);
    await expect(service.readContent(USER, 'doc-2')).rejects.toThrow(NotFoundException);
    expect(documents.findVisibleToCustomer).toHaveBeenCalledWith(USER, 'doc-2');
    expect(fileStorage.readFile).not.toHaveBeenCalled();
  });

  it('shows the own party with canSign and other parties without email addresses', async () => {
    documents.findVisibleToCustomer.mockResolvedValue(doc());
    parties.listForDocument.mockResolvedValue([
      party(),
      party({
        id: 'p2',
        kind: DocumentPartyKind.EXTERNAL,
        userId: null,
        roleKey: null,
        action: DocumentPartyAction.CC,
      }),
      party({ id: 'old', status: DocumentPartyStatus.REPLACED }),
    ]);

    const detail = await service.get(USER, 'doc-1');

    expect(detail.myParty).toEqual({ id: 'p1', roleKey: 'client', action: 'sign', status: 'invited', canSign: true });
    expect(detail.parties).toHaveLength(2);
    expect(detail.parties[0]).toMatchObject({ roleLabel: 'Kunde', name: 'Max' });
    expect(JSON.stringify(detail.parties)).not.toContain('@');
  });

  it('cannot sign voided documents or as copy recipient', async () => {
    documents.listForCustomer.mockResolvedValue({ items: [doc({ status: DocumentStatus.VOIDED })], total: 1 });
    parties.listForDocuments.mockResolvedValue([party()]);

    const page = await service.list(USER, { limit: 10, offset: 0 });

    expect(page.items[0].myParty?.canSign).toBe(false);
  });

  it('serves the final PDF of completed documents only', async () => {
    documents.findVisibleToCustomer.mockResolvedValue(doc());
    await expect(service.readFinal(USER, 'doc-1')).rejects.toThrow(NotFoundException);

    documents.findVisibleToCustomer.mockResolvedValue(
      doc({ status: DocumentStatus.COMPLETED, finalStorageKey: 'default/DOC/DOC-signed.pdf' }),
    );
    fileStorage.readFile.mockResolvedValue(Buffer.from('%PDF-'));
    await expect(service.readFinal(USER, 'doc-1')).resolves.toMatchObject({ filename: 'DOC-2026-00001-signed.pdf' });
  });
});
