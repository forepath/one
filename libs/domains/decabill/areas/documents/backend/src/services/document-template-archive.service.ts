import {
  type DocumentBlock,
  DocumentBlockType,
  type DocumentDefinition,
  type TemplateDefinition,
} from '@decabill/documents-api';
import { FILES_API, type FilesApi } from '@decabill/files-api';
import { SIGNING_API, type SigningApi } from '@decabill/signing-api';
import { FileStorageScope, FileStorageService } from '@forepath/shared/backend/util-file-storage';
import type { OutputLanguage } from '@forepath/shared/backend/util-i18n';
import { Inject, Injectable } from '@nestjs/common';

import { DOCUMENT_TEXTS } from '../constants/document-texts.constants';
import type { DocumentBuildingBlockVersionEntity } from '../entities/document-building-block-version.entity';
import { DocumentBuildingBlocksRepository } from '../repositories/document-building-blocks.repository';
import type { BuildingBlockMarkdownResolver } from '../types/document-render.types';
import type { TemplateArchiveInput } from '../types/document-templates.types';
import type { TemplateVersionArtifact } from '../types/template-version-artifacts.types';
import { resolveVersionMarkdown } from '../utils/building-block-versions.utils';
import { templateForLanguage } from '../utils/document-definition.utils';
import { templateArtifactKeys } from '../utils/template-responses.utils';

import { DocumentRenderService } from './rendering/document-render.service';

type BuildingBlockRef = Extract<DocumentBlock, { type: typeof DocumentBlockType.BUILDING_BLOCK }>;

/** Building blocks of templates and the files of their published versions: a sealed specimen and the definition. */
@Injectable()
export class DocumentTemplateArchiveService {
  constructor(
    private readonly buildingBlocks: DocumentBuildingBlocksRepository,
    private readonly render: DocumentRenderService,
    @Inject(FILES_API) private readonly storedFiles: FilesApi,
    private readonly fileStorage: FileStorageService,
    @Inject(SIGNING_API) private readonly platformSeal: SigningApi<Buffer>,
  ) {}

  /** Latest published version of each referenced building block; errors for unknown, unpublished or untranslated ones. */
  async pinBuildingBlocks(
    definition: TemplateDefinition,
  ): Promise<{ versions: Map<string, DocumentBuildingBlockVersionEntity>; errors: string[] }> {
    const refs = (definition.blocks ?? []).filter(
      (
        block,
      ): block is Extract<TemplateDefinition['blocks'][number], { type: typeof DocumentBlockType.BUILDING_BLOCK }> =>
        block?.type === DocumentBlockType.BUILDING_BLOCK && typeof block.buildingBlockId === 'string',
    );
    const ids = [...new Set(refs.map((ref) => ref.buildingBlockId))].filter((value) => /^[0-9a-f-]{36}$/i.test(value));
    const blocks = await this.buildingBlocks.listByIds(ids);
    const versionRows = await this.buildingBlocks.listVersionsByIds(
      blocks.map((block) => block.currentVersionId).filter((value): value is string => Boolean(value)),
    );
    const versionsById = new Map(versionRows.map((row) => [row.id, row]));
    const versions = new Map<string, DocumentBuildingBlockVersionEntity>();
    const errors: string[] = [];

    for (const ref of refs) {
      const block = blocks.find((entry) => entry.id === ref.buildingBlockId);
      const version = block?.currentVersionId ? versionsById.get(block.currentVersionId) : undefined;

      if (!block) {
        errors.push(`block "${ref.id}": building block not found`);
        continue;
      }

      if (!version) {
        errors.push(`block "${ref.id}": building block ${block.number} has no published version`);
        continue;
      }

      for (const language of definition.languages ?? []) {
        if (!(version.content.languages ?? []).includes(language)) {
          errors.push(`block "${ref.id}": building block ${block.number} has no ${language} variant`);
        }
      }

      versions.set(block.id, version);
    }

    return { versions, errors };
  }

  resolverFor(
    versions: Map<string, DocumentBuildingBlockVersionEntity>,
    language: OutputLanguage,
  ): BuildingBlockMarkdownResolver {
    return (block: BuildingBlockRef) => {
      const version = versions.get(block.buildingBlockId);

      return version ? resolveVersionMarkdown(version, language, block.roleMap ?? {}, block.id)?.markdown : undefined;
    };
  }

  /** Renders, seals and archives the specimen PDF and writes the definition JSON of one language. */
  async archiveLanguage(params: TemplateArchiveInput): Promise<TemplateVersionArtifact> {
    const { tenantId, template, definition, language, version, publishedAt, blockVersions } = params;
    const scope = FileStorageScope.documentTemplates;
    const keys = templateArtifactKeys(tenantId, template.number, version, language);
    const pdfReservation = await this.storedFiles.reserve(tenantId, scope, keys.pdf);
    const jsonReservation = await this.storedFiles.reserve(tenantId, scope, keys.json);
    const resolver = this.resolverFor(blockVersions, language);
    const rendered = await this.render.renderSpecimen(definition, language, resolver, {
      documentIdShort: pdfReservation.shas.short,
      number: `${template.number} v${version}`,
      specimenNotice: DOCUMENT_TEXTS.translate(language, 'documentRender.specimenNotice', {
        number: template.number,
        version,
      }),
      strictSources: true,
    });
    const sealed = await this.platformSeal.sealOrThrow(rendered.pdf, {
      tenantId,
      documentId: pdfReservation.shas.short,
      reason: `Template specimen ${template.number} v${version} (${language})`,
    });

    await this.fileStorage.writeFile(scope, keys.pdf, sealed);

    const pdfRow = await this.storedFiles.registerFromBuffer({
      tenantId,
      scope,
      storageKey: keys.pdf,
      content: sealed,
    });
    const single = templateForLanguage(definition, language);
    const frozen: DocumentDefinition = {
      roles: single.roles,
      blocks: single.blocks.map((block) => {
        if (block.type !== DocumentBlockType.BUILDING_BLOCK) return block;

        const blockVersion = blockVersions.get(block.buildingBlockId);
        const resolved = blockVersion
          ? resolveVersionMarkdown(blockVersion, language, block.roleMap ?? {}, block.id)
          : null;

        return resolved
          ? { ...block, versionId: resolved.versionId, version: resolved.version, markdown: resolved.markdown }
          : block;
      }),
    };
    const json = Buffer.from(
      `${JSON.stringify(
        {
          kind: 'decabill.document_template_version',
          schemaVersion: 1,
          documentId: jsonReservation.shas.short,
          specimenDocumentId: pdfReservation.shas.short,
          template: { id: template.id, number: template.number, name: template.name, version },
          language,
          publishedAt: publishedAt.toISOString(),
          title: definition.title?.[language] ?? '',
          buildingBlockVersions: params.pinned,
          definition: frozen,
          pageCount: rendered.pageCount,
        },
        null,
        2,
      )}\n`,
      'utf8',
    );

    await this.fileStorage.writeFile(scope, keys.json, json);

    const jsonRow = await this.storedFiles.registerFromBuffer({
      tenantId,
      scope,
      storageKey: keys.json,
      content: json,
    });

    return {
      pdfStorageKey: keys.pdf,
      pdfStoredFileId: pdfRow.id,
      pdfDocumentId: pdfReservation.shas.short,
      jsonStorageKey: keys.json,
      jsonStoredFileId: jsonRow.id,
      jsonDocumentId: jsonReservation.shas.short,
    };
  }
}
