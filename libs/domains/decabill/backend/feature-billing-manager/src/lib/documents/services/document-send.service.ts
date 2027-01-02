import { createHash } from 'node:crypto';

import { FILES_API, type FilesApi } from '@decabill/files-api';
import { SIGNING_API, type SigningApi } from '@decabill/signing-api';
import { SEARCH_INDEX, type SearchIndexApi } from '@forepath/search-index-api';
import { getTenantIdOrDefault, normalizeOutputLanguage, type OutputLanguage } from '@forepath/shared/backend';
import { FileStorageScope, FileStorageService } from '@forepath/shared/backend/util-file-storage';
import {
  BadRequestException,
  Inject,
  Injectable,
  InternalServerErrorException,
  Logger,
  Optional,
} from '@nestjs/common';
import { DataSource } from 'typeorm';

import { mapDocumentToSearchDocument } from '../../search/documents/documents-search-document.utils';
import { BillingAuditLogService } from '../../services/billing-audit-log.service';
import { BillingOutputLanguageService } from '../../services/billing-output-language.service';
import {
  DEFAULT_DOCUMENT_EXPIRY_DAYS,
  DEFAULT_DOCUMENT_REMINDER_FIRST_DAYS,
  DEFAULT_DOCUMENT_REMINDER_INTERVAL_DAYS,
  DocumentBlockType,
  DocumentEventType,
  DocumentPartyAction,
  DocumentPartyStatus,
  DocumentStatus,
} from '../constants/document.constants';
import type { DocumentLinkEntity } from '../entities/document-link.entity';
import type { DocumentPartyEntity } from '../entities/document-party.entity';
import type { DocumentEntity } from '../entities/document.entity';
import { DocumentEventsRepository } from '../repositories/document-events.repository';
import { DocumentFieldsRepository } from '../repositories/document-fields.repository';
import { DocumentLinksRepository } from '../repositories/document-links.repository';
import { DocumentPartiesRepository } from '../repositories/document-parties.repository';
import { DocumentsRepository } from '../repositories/documents.repository';
import type { DocumentBlock, DocumentDefinition } from '../utils/document-definition.types';
import {
  collectDocumentFields,
  validateDocumentDefinition,
  type CollectedDocumentField,
} from '../utils/document-definition.validation';
import { parseVariables, substituteVariables } from '../utils/document-tokens.util';

import { DocumentNotificationsService } from './document-notifications.service';
import { DocumentRenderService, type RenderParty } from './document-render.service';
import { DocumentSigningService } from './document-signing.service';
import { DocumentSourcesService } from './document-sources.service';
import { DocumentVariablesService } from './document-variables.service';
import { DocumentBuildingBlockResolver } from './documents-admin-blocks.service';
import { activeParties, partyRuleErrors, partySendErrors } from './documents-admin-parties.service';

export const DOCUMENT_DEFAULT_EXPIRY_DAYS_KEY = 'DOCUMENT_DEFAULT_EXPIRY_DAYS';
export const DOCUMENT_REMINDER_FIRST_DAYS_KEY = 'DOCUMENT_REMINDER_FIRST_DAYS';
export const DOCUMENT_REMINDER_INTERVAL_DAYS_KEY = 'DOCUMENT_REMINDER_INTERVAL_DAYS';
export const DOCUMENT_ALLOW_PAPER_DEFAULT_KEY = 'DOCUMENT_ALLOW_PAPER_DEFAULT';

const DAY_MS = 24 * 60 * 60 * 1000;

/** Positive integer setting (tenant scoped through the settings resolution), else the fallback. */
export function documentIntSetting(key: string, fallback: number): number {
  const value = Number.parseInt(process.env[key] ?? '', 10);

  return Number.isFinite(value) && value > 0 ? value : fallback;
}

export function documentDefaultExpiryDays(): number {
  return documentIntSetting(DOCUMENT_DEFAULT_EXPIRY_DAYS_KEY, DEFAULT_DOCUMENT_EXPIRY_DAYS);
}

export function documentDefaultReminders(): { first: number; interval: number } {
  return {
    first: documentIntSetting(DOCUMENT_REMINDER_FIRST_DAYS_KEY, DEFAULT_DOCUMENT_REMINDER_FIRST_DAYS),
    interval: documentIntSetting(DOCUMENT_REMINDER_INTERVAL_DAYS_KEY, DEFAULT_DOCUMENT_REMINDER_INTERVAL_DAYS),
  };
}

export function documentAllowPaperDefault(): boolean {
  return (process.env[DOCUMENT_ALLOW_PAPER_DEFAULT_KEY] ?? '').trim().toLowerCase() === 'true';
}

/** Archive key of a document's files (`{tenant}/{number}/{number}-content.pdf`). */
export function documentContentStorageKey(tenantId: string, number: string): string {
  return `${tenantId}/${number}/${number}-content.pdf`;
}

/** Result of the send checks of a draft. */
export interface DocumentSendPreparation {
  problems: string[];
  /** Frozen definition: building block versions resolved, variables substituted (set when there are no problems). */
  frozen?: DocumentDefinition;
  fields: CollectedDocumentField[];
  /** Building block references with the latest published version (null = not published). */
  buildingBlocks: Array<{ blockId: string; buildingBlockId: string; version: number | null }>;
}

/** Parties the renderer prints (contract parties, names under signature lines). */
export function renderPartiesOf(definition: DocumentDefinition, parties: DocumentPartyEntity[]): RenderParty[] {
  const labels = new Map((definition.roles ?? []).map((role) => [role.key, role.label]));

  return activeParties(parties)
    .filter((party) => party.action === DocumentPartyAction.SIGN && party.roleKey)
    .map((party) => ({
      roleKey: party.roleKey as string,
      roleLabel: labels.get(party.roleKey as string) ?? (party.roleKey as string),
      name: party.name,
      company: party.company ?? null,
      addressLines: party.addressLines ?? null,
      email: party.email,
      kind: party.kind,
    }));
}

/**
 * Sending a draft: checks (definition, parties, building block translations, variables, uploaded PDFs, expiry),
 * freezes the definition, renders the content PDF every signer signs, seals and archives it (`documents/signed`,
 * printed Document ID), creates the field rows with their measured areas, moves the document to `in_progress`
 * and lets the signing service invite the first tier.
 */
@Injectable()
export class DocumentSendService {
  private readonly logger = new Logger(DocumentSendService.name);

  constructor(
    private readonly dataSource: DataSource,
    private readonly documents: DocumentsRepository,
    private readonly parties: DocumentPartiesRepository,
    private readonly links: DocumentLinksRepository,
    private readonly fields: DocumentFieldsRepository,
    private readonly events: DocumentEventsRepository,
    private readonly blocks: DocumentBuildingBlockResolver,
    private readonly variables: DocumentVariablesService,
    private readonly sources: DocumentSourcesService,
    private readonly render: DocumentRenderService,
    private readonly signing: DocumentSigningService,
    private readonly notifications: DocumentNotificationsService,
    @Inject(SIGNING_API) private readonly seal: SigningApi<Buffer>,
    @Inject(FILES_API) private readonly storedFiles: FilesApi,
    private readonly fileStorage: FileStorageService,
    private readonly auditLog: BillingAuditLogService,
    private readonly outputLanguage: BillingOutputLanguageService,
    @Optional() @Inject(SEARCH_INDEX) private readonly search?: SearchIndexApi,
  ) {}

  languageOf(document: Pick<DocumentEntity, 'language'>): OutputLanguage {
    return normalizeOutputLanguage(document.language) ?? this.outputLanguage.defaultLanguage();
  }

  /** Runs every send check without changing anything (also shown on draft details). */
  async prepare(
    document: DocumentEntity,
    context: { parties?: DocumentPartyEntity[]; links?: DocumentLinkEntity[]; now?: Date } = {},
  ): Promise<DocumentSendPreparation> {
    const language = this.languageOf(document);
    const definition = document.definition;
    const parties = context.parties ?? (await this.parties.listForDocument(document.id));
    const links = context.links ?? (await this.links.listForDocument(document.id));
    const resolved = await this.blocks.resolve(definition, language);
    const problems: string[] = [];

    for (const problem of resolved.problems) {
      problems.push(
        problem.problem === 'not_published'
          ? `block "${problem.blockId}": the building block has no published version`
          : `block "${problem.blockId}": the building block has no ${language} text`,
      );
    }

    const buildingBlocks = (definition.blocks ?? [])
      .filter((block) => block.type === DocumentBlockType.BUILDING_BLOCK)
      .map((block) => {
        const reference = block as Extract<DocumentBlock, { type: DocumentBlockType.BUILDING_BLOCK }>;

        return {
          blockId: reference.id,
          buildingBlockId: reference.buildingBlockId,
          version: resolved.versionFor(reference)?.version ?? null,
        };
      });

    problems.push(...validateDocumentDefinition(definition, resolved.markdownFor));

    if (problems.length) {
      return { problems, fields: [], buildingBlocks };
    }

    const fields = collectDocumentFields(definition, resolved.markdownFor);

    problems.push(...partyRuleErrors(definition, parties), ...partySendErrors(fields, parties));
    problems.push(
      ...(await this.sources.validateSources(
        (definition.blocks ?? []).flatMap((block) =>
          block.type === DocumentBlockType.PDF
            ? [{ blockId: block.id, storedFileId: block.storedFileId, pageCount: block.pageCount }]
            : [],
        ),
      )),
    );

    if (!definition.blocks?.length) problems.push('the document has no content');

    const now = context.now ?? new Date();

    if (document.expiresAt && new Date(document.expiresAt).getTime() <= now.getTime()) {
      problems.push('the expiry date lies in the past');
    }

    const values = await this.variables.resolve(document, { parties, links, date: now });
    const frozenBlocks = (definition.blocks ?? []).map((block): DocumentBlock => {
      if (block.type === DocumentBlockType.TEXT) {
        return { ...block, markdown: substituteVariables(block.markdown, values) };
      }

      if (block.type === DocumentBlockType.BUILDING_BLOCK) {
        const version = resolved.versionFor(block);

        return {
          ...block,
          versionId: version?.versionId,
          version: version?.version,
          markdown: substituteVariables(resolved.markdownFor(block) ?? '', values),
        };
      }

      return JSON.parse(JSON.stringify(block)) as DocumentBlock;
    });
    const used = new Set(
      (definition.blocks ?? []).flatMap((block) =>
        block.type === DocumentBlockType.TEXT
          ? parseVariables(block.markdown)
          : block.type === DocumentBlockType.BUILDING_BLOCK
            ? parseVariables(resolved.markdownFor(block) ?? '')
            : [],
      ),
    );

    for (const name of used) {
      if (values[name] === undefined) problems.push(`variable {{${name}}} has no value (link the matching object)`);
    }

    return {
      problems,
      fields,
      buildingBlocks,
      ...(problems.length ? {} : { frozen: { roles: definition.roles, blocks: frozenBlocks } }),
    };
  }

  async send(id: string, adminUserId?: string): Promise<DocumentEntity> {
    const tenantId = getTenantIdOrDefault();
    const sent = await this.dataSource.transaction(async (manager) => {
      const document = await this.documents.lockByIdOrThrow(id, manager);

      if (document.status !== DocumentStatus.DRAFT) {
        throw new BadRequestException('Only drafts can be sent');
      }

      const parties = await this.parties.listForDocument(id, manager);
      const links = await this.links.listForDocument(id, manager);
      const now = new Date();
      const preparation = await this.prepare(document, { parties, links, now });

      if (preparation.problems.length || !preparation.frozen) {
        throw new BadRequestException({ message: 'The document cannot be sent', errors: preparation.problems });
      }

      const frozen = preparation.frozen;
      const language = this.languageOf(document);
      const storageKey = documentContentStorageKey(tenantId, document.number);
      const reserved = await this.storedFiles.reserve(tenantId, FileStorageScope.documentsSigned, storageKey);
      const rendered = await this.render.renderContent({
        definition: frozen,
        language,
        title: document.title,
        number: document.number,
        parties: renderPartiesOf(frozen, parties),
        documentIdShort: reserved.shas.short,
      });
      const missing = preparation.fields.filter((field) => !rendered.fieldAreas[field.id]?.length);

      if (missing.length) {
        throw new InternalServerErrorException(
          `The rendered document misses the fields ${missing.map((field) => field.id).join(', ')}`,
        );
      }

      const content = await this.seal.sealOrThrow(rendered.pdf, {
        tenantId,
        documentId: reserved.shas.short,
        reason: `Content of ${document.number}`,
      });

      await this.fileStorage.writeFile(FileStorageScope.documentsSigned, storageKey, content);

      const stored = await this.storedFiles.registerFromBuffer({
        tenantId,
        scope: FileStorageScope.documentsSigned,
        storageKey,
        content,
      });

      await this.fields.createMany(
        id,
        preparation.fields.map((field) => ({
          fieldKey: field.id,
          type: field.type,
          roleKey: field.role,
          required: field.required,
          blockId: field.blockId,
          areas: rendered.fieldAreas[field.id],
          value: null,
          filledAt: null,
        })),
        manager,
      );

      for (const party of activeParties(parties)) {
        if (party.status !== DocumentPartyStatus.PENDING) {
          await this.parties.update(party.id, { status: DocumentPartyStatus.PENDING }, manager);
        }
      }

      const expiresAt = document.expiresAt
        ? new Date(document.expiresAt)
        : new Date(now.getTime() + documentDefaultExpiryDays() * DAY_MS);
      const firstReminder =
        document.reminderFirstDays !== null && document.reminderFirstDays !== undefined
          ? new Date(now.getTime() + document.reminderFirstDays * DAY_MS)
          : null;
      const updated = await this.documents.update(
        id,
        {
          status: DocumentStatus.IN_PROGRESS,
          frozenDefinition: frozen,
          contentStorageKey: storageKey,
          contentStoredFileId: stored.id,
          contentSha256: createHash('sha256').update(content).digest('hex'),
          contentPageCount: rendered.pageCount,
          sentAt: now,
          expiresAt,
          nextReminderAt: firstReminder && firstReminder < expiresAt ? firstReminder : null,
        },
        manager,
      );

      await this.events.append(
        {
          documentId: id,
          type: DocumentEventType.SENT,
          actorUserId: adminUserId ?? null,
          details: {
            contentSha256: updated.contentSha256,
            documentId: reserved.shas.short,
            pageCount: rendered.pageCount,
            buildingBlocks: preparation.buildingBlocks,
            templateVersionId: document.templateVersionId ?? null,
          },
        },
        manager,
      );

      return updated;
    });

    await this.auditLog.log({
      process: 'document.send',
      level: 'info',
      message: `Sent document ${sent.number}`,
      userId: sent.customerUserId ?? undefined,
      context: { adminUserId, documentId: sent.id, number: sent.number, contentSha256: sent.contentSha256 },
    });
    await this.notifications.sent(sent);
    this.search?.scheduleUpsert('documents', mapDocumentToSearchDocument(sent));

    try {
      await this.signing.startSigning(sent.id);
    } catch (error) {
      // The document is frozen and archived; invitations can be sent again (resend) and reminders follow.
      this.logger.error(`Could not invite the first signers of ${sent.number}: ${(error as Error).message}`);
      await this.auditLog.log({
        process: 'document.send',
        level: 'error',
        message: `Inviting the first signers of ${sent.number} failed`,
        userId: sent.customerUserId ?? undefined,
        context: { adminUserId, documentId: sent.id, error: (error as Error).message },
      });
    }

    return (await this.documents.findById(sent.id)) ?? sent;
  }
}
