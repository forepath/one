import { OUTPUT_LANGUAGES, type OutputLanguage } from '@forepath/shared/backend';
import { BadRequestException } from '@nestjs/common';

import { DOCUMENT_MAX_BLOCKS, DOCUMENT_MAX_PARTIES } from '../constants/document.constants';
import type { BuildingBlockContent, Localized, TemplateDefinition } from '../utils/document-definition.types';

/** Upper bound of a stored draft (serialized JSON). Publishing validates the content itself. */
export const DOCUMENT_DRAFT_MAX_BYTES = 512 * 1024;

const MAX_STRING = 60_000;

function isLanguage(value: unknown): value is OutputLanguage {
  return typeof value === 'string' && (OUTPUT_LANGUAGES as readonly string[]).includes(value);
}

function languagesOf(value: unknown, errors: string[]): OutputLanguage[] {
  if (!Array.isArray(value) || !value.length || !value.every(isLanguage)) {
    errors.push(`languages must be a non-empty subset of ${OUTPUT_LANGUAGES.join(', ')}`);

    return [];
  }

  return [...new Set(value)];
}

/** Keeps the string values of the listed languages (drafts may still be incomplete). */
function localizedStrings(
  value: unknown,
  languages: OutputLanguage[],
  where: string,
  errors: string[],
): Localized<string> {
  const result: Localized<string> = {};

  if (value === undefined || value === null) {
    return result;
  }

  if (typeof value !== 'object' || Array.isArray(value)) {
    errors.push(`${where} must be an object keyed by language`);

    return result;
  }

  for (const language of languages) {
    const text = (value as Record<string, unknown>)[language];

    if (text === undefined || text === null) continue;

    if (typeof text !== 'string' || text.length > MAX_STRING) {
      errors.push(`${where} (${language}) must be text of at most ${MAX_STRING} characters`);
      continue;
    }

    result[language] = text;
  }

  return result;
}

function assertSize(value: unknown, errors: string[]): void {
  if (Buffer.byteLength(JSON.stringify(value ?? null), 'utf8') > DOCUMENT_DRAFT_MAX_BYTES) {
    errors.push(`content is larger than ${DOCUMENT_DRAFT_MAX_BYTES / 1024} KiB`);
  }
}

function fail(errors: string[]): never {
  throw new BadRequestException({ message: 'Invalid draft', errors });
}

/**
 * Normalizes a building block draft: known keys only, valid languages, strings per language. Incomplete drafts pass
 * (publishing runs the full validation).
 */
export function normalizeBuildingBlockDraft(content: unknown): BuildingBlockContent {
  const errors: string[] = [];

  if (!content || typeof content !== 'object' || Array.isArray(content)) {
    fail(['content must be an object']);
  }

  const raw = content as Record<string, unknown>;

  assertSize(raw, errors);

  const languages = languagesOf(raw['languages'], errors);
  const rolesRaw = raw['roles'] ?? [];

  if (!Array.isArray(rolesRaw) || rolesRaw.length > DOCUMENT_MAX_PARTIES) {
    errors.push(`roles must be a list of at most ${DOCUMENT_MAX_PARTIES} entries`);
  }

  const roles = (Array.isArray(rolesRaw) ? rolesRaw : []).map((role, index) => {
    const entry = (role ?? {}) as Record<string, unknown>;

    if (typeof entry['key'] !== 'string' || entry['key'].length > 32) {
      errors.push(`role ${index + 1}: key is required`);
    }

    return {
      key: String(entry['key'] ?? ''),
      label: localizedStrings(entry['label'], languages, `role ${index + 1} label`, errors),
    };
  });
  const normalized: BuildingBlockContent = {
    languages,
    title: localizedStrings(raw['title'], languages, 'title', errors),
    markdown: localizedStrings(raw['markdown'], languages, 'text', errors),
    roles,
  };

  if (errors.length) fail(errors);

  return normalized;
}

/**
 * Normalizes a template draft: valid languages, lists of blocks and roles within the limits, size cap. The blocks are
 * stored as given (publishing validates every block and language).
 */
export function normalizeTemplateDraft(definition: unknown): TemplateDefinition {
  const errors: string[] = [];

  if (!definition || typeof definition !== 'object' || Array.isArray(definition)) {
    fail(['definition must be an object']);
  }

  const raw = definition as Record<string, unknown>;

  assertSize(raw, errors);

  const languages = languagesOf(raw['languages'], errors);
  const rolesRaw = raw['roles'] ?? [];
  const blocksRaw = raw['blocks'] ?? [];

  if (!Array.isArray(rolesRaw) || rolesRaw.length > DOCUMENT_MAX_PARTIES) {
    errors.push(`roles must be a list of at most ${DOCUMENT_MAX_PARTIES} entries`);
  }

  if (!Array.isArray(blocksRaw) || blocksRaw.length > DOCUMENT_MAX_BLOCKS) {
    errors.push(`blocks must be a list of at most ${DOCUMENT_MAX_BLOCKS} entries`);
  }

  if (
    Array.isArray(blocksRaw) &&
    blocksRaw.some((block) => !block || typeof block !== 'object' || Array.isArray(block))
  ) {
    errors.push('every block must be an object');
  }

  const roles = (Array.isArray(rolesRaw) ? rolesRaw : []).map((role, index) => {
    const entry = (role ?? {}) as Record<string, unknown>;

    if (typeof entry['key'] !== 'string' || entry['key'].length > 32) {
      errors.push(`role ${index + 1}: key is required`);
    }

    return {
      key: String(entry['key'] ?? ''),
      label: localizedStrings(entry['label'], languages, `role ${index + 1} label`, errors),
    };
  });
  const normalized: TemplateDefinition = {
    languages,
    title: localizedStrings(raw['title'], languages, 'title', errors),
    roles,
    blocks: (Array.isArray(blocksRaw) ? blocksRaw : []) as TemplateDefinition['blocks'],
  };

  if (errors.length) fail(errors);

  return normalized;
}
