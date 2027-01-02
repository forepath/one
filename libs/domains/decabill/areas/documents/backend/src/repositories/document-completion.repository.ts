import { DocumentStatus } from '@decabill/documents-api';
import { getTenantIdOrDefault } from '@forepath/shared/backend/util-http-context';
import { Injectable, Optional } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, IsNull, LessThan, Repository } from 'typeorm';

import { DOCUMENT_COMPLETION_STALE_MS } from '../constants/document-completion.constants';
import { DocumentBuildingBlockEntity } from '../entities/document-building-block.entity';
import { DocumentFieldEntity } from '../entities/document-field.entity';
import { DocumentPartyEntity } from '../entities/document-party.entity';
import { DocumentSignatureEntity } from '../entities/document-signature.entity';
import { DocumentTemplateVersionEntity } from '../entities/document-template-version.entity';
import { DocumentTemplateEntity } from '../entities/document-template.entity';
import { DocumentEntity } from '../entities/document.entity';

type DocumentKey = Pick<DocumentEntity, 'id' | 'tenantId'>;

/** What is read and written while a document that everybody signed is completed. */
@Injectable()
export class DocumentCompletionRepository {
  constructor(
    @InjectRepository(DocumentEntity) private readonly documents: Repository<DocumentEntity>,
    @InjectRepository(DocumentPartyEntity) private readonly parties: Repository<DocumentPartyEntity>,
    @InjectRepository(DocumentFieldEntity) private readonly fields: Repository<DocumentFieldEntity>,
    @InjectRepository(DocumentSignatureEntity) private readonly signatures: Repository<DocumentSignatureEntity>,
    @Optional()
    @InjectRepository(DocumentTemplateEntity)
    private readonly templates?: Repository<DocumentTemplateEntity>,
    @Optional()
    @InjectRepository(DocumentTemplateVersionEntity)
    private readonly templateVersions?: Repository<DocumentTemplateVersionEntity>,
    @Optional()
    @InjectRepository(DocumentBuildingBlockEntity)
    private readonly buildingBlocks?: Repository<DocumentBuildingBlockEntity>,
  ) {}

  async findDocument({ id, tenantId }: DocumentKey): Promise<DocumentEntity | null> {
    return await this.documents.findOne({ where: { id, tenantId } });
  }

  async listParties({ id, tenantId }: DocumentKey): Promise<DocumentPartyEntity[]> {
    return await this.parties.find({ where: { tenantId, documentId: id } });
  }

  async listFields({ id, tenantId }: DocumentKey): Promise<DocumentFieldEntity[]> {
    return await this.fields.find({ where: { tenantId, documentId: id } });
  }

  async listSignatures({ id, tenantId }: DocumentKey): Promise<DocumentSignatureEntity[]> {
    return await this.signatures.find({ where: { tenantId, documentId: id } });
  }

  /** Documents that nobody completes at the moment although everybody signed. */
  async listStuckIds(now: Date): Promise<string[]> {
    const base = { tenantId: getTenantIdOrDefault(), status: DocumentStatus.COMPLETING };
    const rows = await this.documents.find({
      where: [
        { ...base, completionClaimedAt: IsNull() },
        { ...base, completionClaimedAt: LessThan(new Date(now.getTime() - DOCUMENT_COMPLETION_STALE_MS)) },
      ],
      select: { id: true },
      order: { updatedAt: 'ASC' },
      take: 100,
    });

    return rows.map((row) => row.id);
  }

  /**
   * Claims the completion: from `in_progress`, or a `completing` document that is unclaimed (the signing transaction
   * moved it there) or whose claim is stale. Atomic: of concurrent runs (inline and retry job) exactly one wins.
   */
  async claim(document: DocumentKey): Promise<Date | null> {
    const claimedAt = new Date();
    const staleBefore = new Date(claimedAt.getTime() - DOCUMENT_COMPLETION_STALE_MS);
    const base = { id: document.id, tenantId: document.tenantId };
    const claimable = [
      { ...base, status: DocumentStatus.IN_PROGRESS },
      { ...base, status: DocumentStatus.COMPLETING, completionClaimedAt: IsNull() },
      { ...base, status: DocumentStatus.COMPLETING, completionClaimedAt: LessThan(staleBefore) },
    ];

    for (const where of claimable) {
      const result = await this.documents.update(where, {
        status: DocumentStatus.COMPLETING,
        completionClaimedAt: claimedAt,
      });

      if (result.affected) {
        return claimedAt;
      }
    }

    return null;
  }

  /** `false` when another run has taken over the claim in the meantime. */
  async finish({ id, tenantId }: DocumentKey, claimedAt: Date, result: Partial<DocumentEntity>): Promise<boolean> {
    const { affected } = await this.documents.update(
      { id, tenantId, status: DocumentStatus.COMPLETING, completionClaimedAt: claimedAt },
      result as never,
    );

    return Boolean(affected);
  }

  /** The published version of a template together with its template. */
  async findTemplateVersion(
    versionId: string,
    tenantId: string,
  ): Promise<{ template: DocumentTemplateEntity; version: DocumentTemplateVersionEntity } | null> {
    const version = await this.templateVersions?.findOne({ where: { id: versionId, tenantId } });
    const template = version ? await this.templates?.findOne({ where: { id: version.templateId, tenantId } }) : null;

    return template && version ? { template, version } : null;
  }

  async listBuildingBlocks(ids: readonly string[], tenantId: string): Promise<DocumentBuildingBlockEntity[]> {
    return (await this.buildingBlocks?.find({ where: { tenantId, id: In([...ids]) } })) ?? [];
  }
}
