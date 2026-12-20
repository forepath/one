import { getTenantIdOrDefault } from '@forepath/shared/backend';
import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { DataSource, EntityManager } from 'typeorm';

import { DOCUMENT_LINK_TYPES, DOCUMENT_MAX_LINKS, DocumentLinkType } from '../constants/document.constants';
import type { DocumentLinkEntity } from '../entities/document-link.entity';
import { DocumentLinksRepository } from '../repositories/document-links.repository';

/** A link target as found in its owning table (tenant checked). */
export interface DocumentLinkTarget {
  linkType: DocumentLinkType;
  targetId: string;
  /** Human readable reference (number, name, license plate, ...). */
  label: string | null;
  /** Customer account the target belongs to (customer owned objects), else null. */
  customerUserId: string | null;
}

/**
 * Lookup per link type: `$1` = target id, `$2` = tenant id. Returns `id`, `label` and `customer_user_id`. Tables
 * without a tenant column are scoped through their owning user / supplier / project.
 */
const TARGET_QUERIES: Record<DocumentLinkType, string> = {
  [DocumentLinkType.CUSTOMER_PROFILE]: `
    SELECT p.id, p.customer_number AS label, p.user_id AS customer_user_id
    FROM billing_customer_profiles p INNER JOIN users u ON u.id = p.user_id
    WHERE p.id = $1 AND u.tenant_id = $2`,
  [DocumentLinkType.SUPPLIER_PROFILE]: `
    SELECT s.id, s.supplier_number AS label, NULL::uuid AS customer_user_id
    FROM billing_supplier_profiles s
    WHERE s.id = $1 AND s.tenant_id = $2`,
  [DocumentLinkType.EMPLOYEE_PROFILE]: `
    SELECT e.id, e.employee_number AS label, NULL::uuid AS customer_user_id
    FROM billing_employee_profiles e
    WHERE e.id = $1 AND e.tenant_id = $2`,
  [DocumentLinkType.OFFER]: `
    SELECT o.id, o.offer_number AS label, o.user_id AS customer_user_id
    FROM billing_offers o INNER JOIN users u ON u.id = o.user_id
    WHERE o.id = $1 AND u.tenant_id = $2`,
  [DocumentLinkType.SUBSCRIPTION]: `
    SELECT s.id, s.number AS label, s.user_id AS customer_user_id
    FROM billing_subscriptions s INNER JOIN users u ON u.id = s.user_id
    WHERE s.id = $1 AND u.tenant_id = $2`,
  [DocumentLinkType.ARTICLE_ORDER]: `
    SELECT o.id, o.order_number AS label, o.user_id AS customer_user_id
    FROM billing_article_orders o
    WHERE o.id = $1 AND o.tenant_id = $2`,
  [DocumentLinkType.SHIPMENT]: `
    SELECT s.id, s.shipment_number AS label, s.user_id AS customer_user_id
    FROM billing_shipments s
    WHERE s.id = $1 AND s.tenant_id = $2`,
  [DocumentLinkType.INVOICE]: `
    SELECT i.id, i.invoice_number AS label, i.user_id AS customer_user_id
    FROM billing_invoices i INNER JOIN users u ON u.id = i.user_id
    WHERE i.id = $1 AND u.tenant_id = $2`,
  [DocumentLinkType.PROJECT]: `
    SELECT p.id, p.name AS label, p.user_id AS customer_user_id
    FROM billing_projects p INNER JOIN users u ON u.id = p.user_id
    WHERE p.id = $1 AND u.tenant_id = $2`,
  [DocumentLinkType.PROJECT_TICKET]: `
    SELECT t.id, t.title AS label, p.user_id AS customer_user_id
    FROM billing_project_tickets t
    INNER JOIN billing_projects p ON p.id = t.project_id
    INNER JOIN users u ON u.id = p.user_id
    WHERE t.id = $1 AND u.tenant_id = $2`,
  [DocumentLinkType.SUPPLIER_CONTRACT]: `
    SELECT c.id, c.contract_number AS label, NULL::uuid AS customer_user_id
    FROM billing_supplier_contracts c INNER JOIN billing_supplier_profiles s ON s.id = c.supplier_id
    WHERE c.id = $1 AND s.tenant_id = $2`,
  [DocumentLinkType.CUSTOMER_REFERENCE]: `
    SELECT r.id, r.value AS label, r.user_id AS customer_user_id
    FROM billing_customer_references r
    WHERE r.id = $1 AND r.tenant_id = $2`,
  [DocumentLinkType.VEHICLE]: `
    SELECT v.id, v.license_plate AS label, NULL::uuid AS customer_user_id
    FROM billing_vehicles v
    WHERE v.id = $1 AND v.tenant_id = $2`,
  [DocumentLinkType.INVENTORY_LENDING]: `
    SELECT l.id, l.document_number AS label,
      CASE WHEN l.borrower_kind = 'customer' THEN l.borrower_user_id ELSE NULL END AS customer_user_id
    FROM billing_inventory_lendings l
    WHERE l.id = $1 AND l.tenant_id = $2`,
};
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** Link order used to derive the customer a document belongs to (most specific first). */
const CUSTOMER_LINK_PRIORITY: readonly DocumentLinkType[] = [
  DocumentLinkType.CUSTOMER_PROFILE,
  DocumentLinkType.OFFER,
  DocumentLinkType.SUBSCRIPTION,
  DocumentLinkType.ARTICLE_ORDER,
  DocumentLinkType.INVOICE,
  DocumentLinkType.PROJECT,
  DocumentLinkType.PROJECT_TICKET,
  DocumentLinkType.SHIPMENT,
  DocumentLinkType.CUSTOMER_REFERENCE,
  DocumentLinkType.INVENTORY_LENDING,
];

/**
 * Links of documents to business objects: every target is looked up in its owning table within the current tenant
 * (unknown or foreign ids are reported as not found), and the customer owning the target is derived for visibility
 * and notification routing.
 */
@Injectable()
export class DocumentLinksService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly links: DocumentLinksRepository,
  ) {}

  isLinkType(value: unknown): value is DocumentLinkType {
    return typeof value === 'string' && (DOCUMENT_LINK_TYPES as readonly string[]).includes(value);
  }

  /** The target, or null when it does not exist in the current tenant. */
  async findTarget(
    linkType: DocumentLinkType,
    targetId: string,
    manager?: EntityManager,
  ): Promise<DocumentLinkTarget | null> {
    if (!this.isLinkType(linkType)) {
      throw new BadRequestException('Unknown link type');
    }

    if (!UUID_PATTERN.test(targetId ?? '')) {
      return null;
    }

    const rows = (await (manager ?? this.dataSource.manager).query(TARGET_QUERIES[linkType], [
      targetId,
      getTenantIdOrDefault(),
    ])) as Array<{ id: string; label: string | null; customer_user_id: string | null }>;
    const row = rows?.[0];

    if (!row) {
      return null;
    }

    return {
      linkType,
      targetId: row.id,
      label: row.label ?? null,
      customerUserId: row.customer_user_id ?? null,
    };
  }

  /** Like {@link findTarget}, throwing 404 when the target is missing (or belongs to another tenant). */
  async assertTarget(
    linkType: DocumentLinkType,
    targetId: string,
    manager?: EntityManager,
  ): Promise<DocumentLinkTarget> {
    const target = await this.findTarget(linkType, targetId, manager);

    if (!target) {
      throw new NotFoundException(`Link target ${linkType} ${targetId} not found`);
    }

    return target;
  }

  /** Adds a link (idempotent: an existing identical link is returned as is). */
  async addLink(
    documentId: string,
    linkType: DocumentLinkType,
    targetId: string,
    userId: string | null | undefined,
    manager?: EntityManager,
  ): Promise<DocumentLinkEntity> {
    await this.assertTarget(linkType, targetId, manager);

    const existing = (await this.links.listForDocument(documentId, manager)).find(
      (link) => link.linkType === linkType && link.targetId === targetId,
    );

    if (existing) {
      return existing;
    }

    if ((await this.links.countForDocument(documentId, manager)) >= DOCUMENT_MAX_LINKS) {
      throw new BadRequestException(`A document can have at most ${DOCUMENT_MAX_LINKS} links`);
    }

    return await this.links.create({ documentId, linkType, targetId, createdByUserId: userId ?? null }, manager);
  }

  async removeLink(documentId: string, linkId: string, manager?: EntityManager): Promise<DocumentLinkEntity> {
    const link = await this.links.findOne(documentId, linkId, manager);

    if (!link) {
      throw new NotFoundException(`Link with ID ${linkId} not found`);
    }

    await this.links.delete(documentId, linkId, manager);

    return link;
  }

  async listForDocument(documentId: string, manager?: EntityManager): Promise<DocumentLinkEntity[]> {
    return await this.links.listForDocument(documentId, manager);
  }

  /** Links with their target labels (targets deleted meanwhile have no label). */
  async describeLinks(
    links: DocumentLinkEntity[],
    manager?: EntityManager,
  ): Promise<Array<DocumentLinkEntity & { label: string | null; customerUserId: string | null }>> {
    return await Promise.all(
      links.map(async (link) => {
        const target = await this.findTarget(link.linkType, link.targetId, manager);

        return Object.assign(link, { label: target?.label ?? null, customerUserId: target?.customerUserId ?? null });
      }),
    );
  }

  /** Customer of the linked objects (most specific link first), else null. */
  async customerUserIdFromLinks(links: DocumentLinkEntity[], manager?: EntityManager): Promise<string | null> {
    const ordered = [...links]
      .filter((link) => CUSTOMER_LINK_PRIORITY.includes(link.linkType))
      .sort((a, b) => CUSTOMER_LINK_PRIORITY.indexOf(a.linkType) - CUSTOMER_LINK_PRIORITY.indexOf(b.linkType));

    for (const link of ordered) {
      const target = await this.findTarget(link.linkType, link.targetId, manager);

      if (target?.customerUserId) {
        return target.customerUserId;
      }
    }

    return null;
  }

  /** Ids of the documents linked to a target (the target itself is checked first: foreign ids answer 404). */
  async documentIdsForTarget(linkType: DocumentLinkType, targetId: string): Promise<string[]> {
    await this.assertTarget(linkType, targetId);

    return await this.links.documentIdsForTarget(linkType, targetId);
  }
}
