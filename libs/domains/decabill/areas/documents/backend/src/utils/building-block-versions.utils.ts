import type { BuildingBlockContent } from '@decabill/documents-api';
import type { OutputLanguage } from '@forepath/shared/backend/util-i18n';

import type { DocumentBuildingBlockVersionEntity } from '../entities/document-building-block-version.entity';
import type { ResolvedBuildingBlockMarkdown } from '../types/document-building-blocks.types';

import { validateBuildingBlockContent } from './document-definition.utils';
import { mapBuildingBlockFields } from './document-tokens.utils';

/** Everything that blocks publishing: the shared validation plus a non-empty text in every language. */
export function buildingBlockPublishErrors(content: BuildingBlockContent): string[] {
  const errors = validateBuildingBlockContent(content);

  for (const language of content?.languages ?? []) {
    const markdown = content.markdown?.[language];

    if (typeof markdown === 'string' && !markdown.trim()) {
      errors.push(`text (${language}) is required`);
    }
  }

  return errors;
}

/** Role-mapped, prefixed markdown of a version in one language (`null` when the language is missing). */
export function resolveVersionMarkdown(
  version: Pick<DocumentBuildingBlockVersionEntity, 'id' | 'version' | 'content'>,
  language: OutputLanguage,
  roleMap: Record<string, string>,
  blockInstanceId: string,
): ResolvedBuildingBlockMarkdown | null {
  const markdown = version.content?.markdown?.[language];

  if (typeof markdown !== 'string' || !(version.content.languages ?? []).includes(language)) {
    return null;
  }

  return {
    markdown: mapBuildingBlockFields(markdown, roleMap ?? {}, blockInstanceId),
    versionId: version.id,
    version: version.version,
    title: version.content.title?.[language] ?? '',
  };
}
