import { BadRequestException, NotFoundException } from '@nestjs/common';

import { DOCUMENT_LINK_TYPES, DOCUMENT_MAX_LINKS, DocumentLinkType } from '../constants/document.constants';
import type { DocumentLinkEntity } from '../entities/document-link.entity';

import { DocumentLinksService } from './document-links.service';

const TARGET = '11111111-1111-4111-8111-111111111111';
const DOC_ID = '22222222-2222-4222-8222-222222222222';
/** Owning table and tenant scoping expected per link type. */
const EXPECTED: Record<DocumentLinkType, { table: string; tenant: string }> = {
  [DocumentLinkType.CUSTOMER_PROFILE]: { table: 'billing_customer_profiles', tenant: 'u.tenant_id = $2' },
  [DocumentLinkType.SUPPLIER_PROFILE]: { table: 'billing_supplier_profiles', tenant: 's.tenant_id = $2' },
  [DocumentLinkType.EMPLOYEE_PROFILE]: { table: 'billing_employee_profiles', tenant: 'e.tenant_id = $2' },
  [DocumentLinkType.OFFER]: { table: 'billing_offers', tenant: 'u.tenant_id = $2' },
  [DocumentLinkType.SUBSCRIPTION]: { table: 'billing_subscriptions', tenant: 'u.tenant_id = $2' },
  [DocumentLinkType.ARTICLE_ORDER]: { table: 'billing_article_orders', tenant: 'o.tenant_id = $2' },
  [DocumentLinkType.SHIPMENT]: { table: 'billing_shipments', tenant: 's.tenant_id = $2' },
  [DocumentLinkType.INVOICE]: { table: 'billing_invoices', tenant: 'u.tenant_id = $2' },
  [DocumentLinkType.PROJECT]: { table: 'billing_projects', tenant: 'u.tenant_id = $2' },
  [DocumentLinkType.PROJECT_TICKET]: { table: 'billing_project_tickets', tenant: 'u.tenant_id = $2' },
  [DocumentLinkType.SUPPLIER_CONTRACT]: { table: 'billing_supplier_contracts', tenant: 's.tenant_id = $2' },
  [DocumentLinkType.CUSTOMER_REFERENCE]: { table: 'billing_customer_references', tenant: 'r.tenant_id = $2' },
  [DocumentLinkType.VEHICLE]: { table: 'billing_vehicles', tenant: 'v.tenant_id = $2' },
  [DocumentLinkType.INVENTORY_LENDING]: { table: 'billing_inventory_lendings', tenant: 'l.tenant_id = $2' },
};

describe('DocumentLinksService', () => {
  const query = jest.fn();
  const dataSource = { manager: { query } };
  const links = {
    listForDocument: jest.fn(),
    countForDocument: jest.fn(),
    create: jest.fn(),
    findOne: jest.fn(),
    delete: jest.fn(),
    documentIdsForTarget: jest.fn(),
  };
  const service = new DocumentLinksService(dataSource as never, links as never);

  beforeEach(() => {
    jest.clearAllMocks();
    links.listForDocument.mockResolvedValue([]);
    links.countForDocument.mockResolvedValue(0);
  });

  it.each(DOCUMENT_LINK_TYPES)('looks up %s in its owning table within the tenant', async (linkType) => {
    query.mockResolvedValue([{ id: TARGET, label: 'N-1', customer_user_id: 'cust-1' }]);

    const target = await service.findTarget(linkType, TARGET);
    const [sql, params] = query.mock.calls[0] as [string, unknown[]];

    expect(sql).toContain(`FROM ${EXPECTED[linkType].table}`);
    expect(sql).toContain(EXPECTED[linkType].tenant);
    expect(params).toEqual([TARGET, 'default']);
    expect(target).toEqual({ linkType, targetId: TARGET, label: 'N-1', customerUserId: 'cust-1' });
  });

  it('answers 404 for missing or foreign targets and skips non-uuid ids', async () => {
    query.mockResolvedValue([]);
    await expect(service.assertTarget(DocumentLinkType.OFFER, TARGET)).rejects.toThrow(NotFoundException);

    await expect(service.findTarget(DocumentLinkType.OFFER, 'x; DROP TABLE')).resolves.toBeNull();
    expect(query).toHaveBeenCalledTimes(1);
  });

  it('rejects unknown link types', async () => {
    await expect(service.findTarget('nope' as DocumentLinkType, TARGET)).rejects.toThrow(BadRequestException);
  });

  it('adds checked links, idempotent and limited', async () => {
    query.mockResolvedValue([{ id: TARGET, label: null, customer_user_id: null }]);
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
    query.mockImplementation(async (sql: string) =>
      sql.includes('billing_offers')
        ? [{ id: TARGET, label: 'O-1', customer_user_id: 'from-offer' }]
        : [{ id: TARGET, label: 'x', customer_user_id: null }],
    );

    const result = await service.customerUserIdFromLinks([
      { linkType: DocumentLinkType.VEHICLE, targetId: TARGET },
      { linkType: DocumentLinkType.PROJECT, targetId: TARGET },
      { linkType: DocumentLinkType.OFFER, targetId: TARGET },
    ] as DocumentLinkEntity[]);

    expect(result).toBe('from-offer');
    // Vehicles never belong to a customer and are not queried.
    expect(query.mock.calls.some(([sql]) => String(sql).includes('billing_vehicles'))).toBe(false);
  });

  it('checks the target before listing its documents', async () => {
    query.mockResolvedValue([]);
    await expect(service.documentIdsForTarget(DocumentLinkType.OFFER, TARGET)).rejects.toThrow(NotFoundException);
    expect(links.documentIdsForTarget).not.toHaveBeenCalled();

    query.mockResolvedValue([{ id: TARGET, label: null, customer_user_id: null }]);
    links.documentIdsForTarget.mockResolvedValue([DOC_ID]);
    await expect(service.documentIdsForTarget(DocumentLinkType.OFFER, TARGET)).resolves.toEqual([DOC_ID]);
  });

  it('removes only links of the document', async () => {
    links.findOne.mockResolvedValue(null);
    await expect(service.removeLink(DOC_ID, 'other')).rejects.toThrow(NotFoundException);
    expect(links.delete).not.toHaveBeenCalled();
  });
});
