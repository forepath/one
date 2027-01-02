import {
  DOCUMENT_LINK_TYPES,
  DOCUMENT_MAX_LINKS,
  type DocumentLinkTarget,
  DocumentLinkType,
  DocumentPartyKind,
  DocumentPartyStatus,
} from '@decabill/documents-api';
import { getTenantIdOrDefault } from '@forepath/shared/backend/util-http-context';
import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import type { EntityManager } from 'typeorm';

import type { DocumentLinkEntity } from '../entities/document-link.entity';
import type { DocumentPartyEntity } from '../entities/document-party.entity';
import { DocumentLinksRepository } from '../repositories/document-links.repository';

import { DocumentRecordsService } from './document-records.service';

interface LinkTarget extends DocumentLinkTarget {
  linkType: DocumentLinkType;
  targetId: string;
}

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
    private readonly records: DocumentRecordsService,
    private readonly links: DocumentLinksRepository,
  ) {}

  isLinkType(value: unknown): value is DocumentLinkType {
    return typeof value === 'string' && (DOCUMENT_LINK_TYPES as readonly string[]).includes(value);
  }

  /** The target, or null when it does not exist in the current tenant. */
  async findTarget(linkType: DocumentLinkType, targetId: string, manager?: EntityManager): Promise<LinkTarget | null> {
    if (!this.isLinkType(linkType)) {
      throw new BadRequestException('Unknown link type');
    }

    if (!UUID_PATTERN.test(targetId ?? '')) {
      return null;
    }

    const target = await this.records.findTarget(linkType, targetId, getTenantIdOrDefault(), manager);

    return target && { linkType, targetId, label: target.label ?? null, customerUserId: target.customerUserId ?? null };
  }

  /** Like {@link findTarget}, throwing 404 when the target is missing (or belongs to another tenant). */
  async assertTarget(linkType: DocumentLinkType, targetId: string, manager?: EntityManager): Promise<LinkTarget> {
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

  /** Customer of a document: a customer party, else the customer of a linked object. */
  async customerOf(
    parties: Array<Partial<DocumentPartyEntity>>,
    links: DocumentLinkEntity[],
    manager?: EntityManager,
  ): Promise<string | null> {
    const party = parties.find(
      (candidate) =>
        candidate.kind === DocumentPartyKind.CUSTOMER &&
        candidate.userId &&
        candidate.status !== DocumentPartyStatus.REPLACED,
    );

    return party?.userId ?? (await this.customerUserIdFromLinks(links, manager));
  }

  /** Ids of the documents linked to a target (the target itself is checked first: foreign ids answer 404). */
  async documentIdsForTarget(linkType: DocumentLinkType, targetId: string): Promise<string[]> {
    await this.assertTarget(linkType, targetId);

    return await this.links.documentIdsForTarget(linkType, targetId);
  }
}
