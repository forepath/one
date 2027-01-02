import {
  DOCUMENT_LINK_TYPES,
  DOCUMENT_MAX_LINKS,
  DocumentLinkType,
  DocumentPartyKind,
  DocumentPartyStatus,
} from '@decabill/documents-api';
import { BadRequestException, NotFoundException } from '@nestjs/common';

import type { DocumentLinkEntity } from '../entities/document-link.entity';

import { DocumentLinksService } from './document-links.service';

const TARGET = '11111111-1111-4111-8111-111111111111';
const DOC_ID = '22222222-2222-4222-8222-222222222222';

describe('DocumentLinksService', () => {
  const findTarget = jest.fn();
  const links = {
    listForDocument: jest.fn(),
    countForDocument: jest.fn(),
    create: jest.fn(),
    findOne: jest.fn(),
    delete: jest.fn(),
    documentIdsForTarget: jest.fn(),
  };
  const service = new DocumentLinksService({ findTarget } as never, links as never);

  beforeEach(() => {
    jest.clearAllMocks();
    links.listForDocument.mockResolvedValue([]);
    links.countForDocument.mockResolvedValue(0);
  });

  it.each(DOCUMENT_LINK_TYPES)('looks up %s within the tenant', async (linkType) => {
    findTarget.mockResolvedValue({ label: 'N-1', customerUserId: 'cust-1' });

    await expect(service.findTarget(linkType, TARGET)).resolves.toEqual({
      linkType,
      targetId: TARGET,
      label: 'N-1',
      customerUserId: 'cust-1',
    });
    expect(findTarget).toHaveBeenCalledWith(linkType, TARGET, 'default', undefined);
  });

  it('answers 404 for missing or foreign targets and skips non-uuid ids', async () => {
    findTarget.mockResolvedValue(null);
    await expect(service.assertTarget(DocumentLinkType.OFFER, TARGET)).rejects.toThrow(NotFoundException);

    await expect(service.findTarget(DocumentLinkType.OFFER, 'x; DROP TABLE')).resolves.toBeNull();
    expect(findTarget).toHaveBeenCalledTimes(1);
  });

  it('rejects unknown link types', async () => {
    await expect(service.findTarget('nope' as DocumentLinkType, TARGET)).rejects.toThrow(BadRequestException);
  });

  it('adds checked links, idempotent and limited', async () => {
    findTarget.mockResolvedValue({ label: null, customerUserId: null });
    links.create.mockResolvedValue({ id: 'link-1' });

    await service.addLink(DOC_ID, DocumentLinkType.VEHICLE, TARGET, 'admin');
    expect(links.create).toHaveBeenCalledWith(
      { documentId: DOC_ID, linkType: DocumentLinkType.VEHICLE, targetId: TARGET, createdByUserId: 'admin' },
      undefined,
    );

    const existing = { id: 'link-1', linkType: DocumentLinkType.VEHICLE, targetId: TARGET };

    links.listForDocument.mockResolvedValue([existing]);
    await expect(service.addLink(DOC_ID, DocumentLinkType.VEHICLE, TARGET, 'admin')).resolves.toBe(existing);

    links.listForDocument.mockResolvedValue([]);
    links.countForDocument.mockResolvedValue(DOCUMENT_MAX_LINKS);
    await expect(service.addLink(DOC_ID, DocumentLinkType.OFFER, TARGET, 'admin')).rejects.toThrow(BadRequestException);
  });

  it('derives the customer from the most specific customer-owned link', async () => {
    findTarget.mockImplementation(async (linkType: DocumentLinkType) => ({
      label: 'x',
      customerUserId: linkType === DocumentLinkType.OFFER ? 'from-offer' : null,
    }));

    const result = await service.customerUserIdFromLinks([
      { linkType: DocumentLinkType.VEHICLE, targetId: TARGET },
      { linkType: DocumentLinkType.PROJECT, targetId: TARGET },
      { linkType: DocumentLinkType.OFFER, targetId: TARGET },
    ] as DocumentLinkEntity[]);

    expect(result).toBe('from-offer');
    // Vehicles never belong to a customer and are not queried.
    expect(findTarget.mock.calls.map(([linkType]) => linkType)).not.toContain(DocumentLinkType.VEHICLE);
  });

  it('checks the target before listing its documents', async () => {
    findTarget.mockResolvedValue(null);
    await expect(service.documentIdsForTarget(DocumentLinkType.OFFER, TARGET)).rejects.toThrow(NotFoundException);
    expect(links.documentIdsForTarget).not.toHaveBeenCalled();

    findTarget.mockResolvedValue({ label: null, customerUserId: null });
    links.documentIdsForTarget.mockResolvedValue([DOC_ID]);
    await expect(service.documentIdsForTarget(DocumentLinkType.OFFER, TARGET)).resolves.toEqual([DOC_ID]);
  });

  it('removes only links of the document', async () => {
    links.findOne.mockResolvedValue(null);
    await expect(service.removeLink(DOC_ID, 'other')).rejects.toThrow(NotFoundException);
    expect(links.delete).not.toHaveBeenCalled();
  });

  it('finds the customer through the current party, otherwise through the links', async () => {
    const customer = { kind: DocumentPartyKind.CUSTOMER, userId: 'cust-2', status: DocumentPartyStatus.PENDING };
    const offer = { linkType: DocumentLinkType.OFFER, targetId: TARGET } as DocumentLinkEntity;

    findTarget.mockResolvedValue({ label: 'N-1', customerUserId: 'cust-1' });

    await expect(service.customerOf([customer], [offer])).resolves.toBe('cust-2');
    await expect(service.customerOf([{ ...customer, status: DocumentPartyStatus.REPLACED }], [offer])).resolves.toBe(
      'cust-1',
    );
    await expect(service.customerOf([], [])).resolves.toBeNull();
  });
});
