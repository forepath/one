import { type DocumentTemplateListItem, type DocumentTemplateVersionResponse } from '@decabill/documents-api';
import type { OutputLanguage } from '@forepath/shared/backend/util-i18n';

import type { DocumentTemplateVersionEntity } from '../entities/document-template-version.entity';
import type { DocumentTemplateEntity } from '../entities/document-template.entity';
import type { TemplateVersionArtifact } from '../types/template-version-artifacts.types';

function iso(value: Date | null | undefined): string | null {
  return value ? value.toISOString() : null;
}

/** Archive keys of one language of a template version (`{tenant}/TPL-000001/v3/TPL-000001-v3-de.pdf|.json`). */
export function templateArtifactKeys(
  tenantId: string,
  number: string,
  version: number,
  language: OutputLanguage,
): { pdf: string; json: string } {
  const base = `${tenantId}/${number}/v${version}/${number}-v${version}-${language}`;

  return { pdf: `${base}.pdf`, json: `${base}.json` };
}

export function mapTemplateListItem(
  template: DocumentTemplateEntity,
  current?: DocumentTemplateVersionEntity | null,
): DocumentTemplateListItem {
  return {
    id: template.id,
    number: template.number,
    name: template.name,
    description: template.description ?? null,
    languages: template.draftDefinition?.languages ?? [],
    currentVersion: template.currentVersion,
    currentVersionId: template.currentVersionId ?? null,
    publishedLanguages: current?.definition?.languages ?? [],
    hasUnpublishedChanges: template.hasUnpublishedChanges,
    createdAt: template.createdAt?.toISOString(),
    updatedAt: template.updatedAt?.toISOString(),
    archivedAt: iso(template.archivedAt),
  };
}

export function mapTemplateVersion(
  version: DocumentTemplateVersionEntity,
  template: Pick<DocumentTemplateEntity, 'number'>,
): DocumentTemplateVersionResponse {
  return {
    id: version.id,
    templateId: version.templateId,
    number: template.number,
    version: version.version,
    languages: version.definition?.languages ?? [],
    definition: version.definition,
    buildingBlockVersions: version.buildingBlockVersions ?? {},
    artifacts: Object.entries(version.artifacts ?? {})
      .filter((entry): entry is [OutputLanguage, TemplateVersionArtifact] => Boolean(entry[1]))
      .map(([language, artifact]) => ({
        language,
        specimenDocumentId: artifact.pdfDocumentId,
        specimenStoredFileId: artifact.pdfStoredFileId,
        definitionDocumentId: artifact.jsonDocumentId,
        definitionStoredFileId: artifact.jsonStoredFileId,
      })),
    publishedByUserId: version.publishedByUserId ?? null,
    publishedAt: version.publishedAt?.toISOString(),
  };
}
