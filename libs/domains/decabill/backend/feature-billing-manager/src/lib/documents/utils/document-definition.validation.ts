import { OUTPUT_LANGUAGES, type OutputLanguage } from '@forepath/shared/backend';

import {
  DOCUMENT_FIELD_ID_PATTERN,
  DOCUMENT_MAX_BLOCKS,
  DOCUMENT_MAX_FIELDS,
  DOCUMENT_MAX_PARTIES,
  DOCUMENT_ROLE_KEY_PATTERN,
  DOCUMENT_TEXT_BLOCK_MAX_LENGTH,
  DOCUMENT_TITLE_MAX_LENGTH,
  DocumentBlockType,
  DocumentFieldType,
} from '../constants/document.constants';

import type {
  BuildingBlockContent,
  ContractPartySource,
  DocumentBlock,
  DocumentDefinition,
  PdfFieldDefinition,
  TemplateDefinition,
} from './document-definition.types';
import {
  fieldSignature,
  findInvalidFieldTokens,
  isDocumentFieldType,
  isDocumentVariable,
  parseFieldTokens,
  parseVariables,
} from './document-tokens.util';

const BLOCK_ID_PATTERN = /^[A-Za-z0-9_-]{1,40}$/;
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_CONTRACT_PARTY_ENTRIES = 10;
const MAX_LABEL_LENGTH = 100;
const MAX_LINE_LENGTH = 200;
const MAX_ADDRESS_LINES = 6;

/** A field of a document with the block it comes from. */
export interface CollectedDocumentField {
  id: string;
  type: DocumentFieldType;
  role: string;
  required: boolean;
  blockId: string;
  /** Set for fields drawn on uploaded PDF pages. */
  pdf?: Pick<PdfFieldDefinition, 'page' | 'x' | 'y' | 'w' | 'h'>;
}

/** Id of the signature field a signature block creates for a role. */
export function signatureBlockFieldId(blockId: string, role: string): string {
  return `sig_${blockId}_${role}`;
}

function isText(value: unknown, max: number): value is string {
  return typeof value === 'string' && value.trim().length > 0 && value.length <= max;
}

function checkMarkdown(markdown: unknown, where: string, roles: Set<string>, errors: string[]): void {
  if (typeof markdown !== 'string' || markdown.length > DOCUMENT_TEXT_BLOCK_MAX_LENGTH) {
    errors.push(`${where}: text is required and must be at most ${DOCUMENT_TEXT_BLOCK_MAX_LENGTH} characters`);

    return;
  }

  for (const token of findInvalidFieldTokens(markdown)) {
    errors.push(`${where}: unknown field type in ${token}`);
  }

  for (const token of parseFieldTokens(markdown)) {
    if (!roles.has(token.role)) {
      errors.push(`${where}: field ${token.id} uses unknown role "${token.role}"`);
    }
  }

  for (const variable of parseVariables(markdown)) {
    if (!isDocumentVariable(variable)) {
      errors.push(`${where}: unknown variable {{${variable}}}`);
    }
  }
}

function checkContractPartySource(
  source: ContractPartySource | undefined,
  where: string,
  roles: Set<string>,
  errors: string[],
): void {
  if (!source || typeof source !== 'object') {
    errors.push(`${where}: source is required`);

    return;
  }

  if (source.type === 'role') {
    if (!roles.has(source.role)) errors.push(`${where}: unknown role "${source.role}"`);
  } else if (source.type === 'custom') {
    if (!isText(source.name, MAX_LINE_LENGTH)) errors.push(`${where}: name is required`);

    const lines = source.addressLines ?? [];

    if (
      !Array.isArray(lines) ||
      lines.length > MAX_ADDRESS_LINES ||
      lines.some((line) => typeof line !== 'string' || line.length > MAX_LINE_LENGTH)
    ) {
      errors.push(`${where}: at most ${MAX_ADDRESS_LINES} address lines of ${MAX_LINE_LENGTH} characters`);
    }

    for (const key of ['company', 'email', 'note'] as const) {
      const value = source[key];

      if (value !== undefined && (typeof value !== 'string' || value.length > MAX_LINE_LENGTH)) {
        errors.push(`${where}: ${key} must be at most ${MAX_LINE_LENGTH} characters`);
      }
    }
  } else if (source.type !== 'issuer') {
    errors.push(`${where}: unknown source`);
  }
}

function checkPdfFields(
  fields: PdfFieldDefinition[],
  pageCount: number,
  where: string,
  roles: Set<string>,
  errors: string[],
): void {
  if (!Array.isArray(fields)) {
    errors.push(`${where}: fields must be a list`);

    return;
  }

  for (const field of fields) {
    const label = `${where}, field ${field?.id}`;

    if (!DOCUMENT_FIELD_ID_PATTERN.test(field?.id ?? '')) errors.push(`${label}: invalid id`);

    if (!isDocumentFieldType(field?.type)) errors.push(`${label}: unknown type`);

    if (!roles.has(field?.role)) errors.push(`${label}: unknown role "${field?.role}"`);

    if (!Number.isInteger(field?.page) || field.page < 1 || field.page > pageCount)
      errors.push(`${label}: page out of range`);

    const inside = [field?.x, field?.y, field?.w, field?.h].every((n) => typeof n === 'number' && Number.isFinite(n));

    if (
      !inside ||
      field.x < 0 ||
      field.y < 0 ||
      field.w <= 0 ||
      field.h <= 0 ||
      field.x + field.w > 1.0001 ||
      field.y + field.h > 1.0001
    ) {
      errors.push(`${label}: area must lie within the page`);
    }
  }
}

function checkRoles(roles: Array<{ key: string }>, errors: string[]): Set<string> {
  const keys = new Set<string>();

  if (!Array.isArray(roles) || roles.length > DOCUMENT_MAX_PARTIES) {
    errors.push(`at most ${DOCUMENT_MAX_PARTIES} roles`);

    return keys;
  }

  for (const role of roles) {
    if (!DOCUMENT_ROLE_KEY_PATTERN.test(role?.key ?? '')) errors.push(`role "${role?.key}": invalid key`);
    else if (keys.has(role.key)) errors.push(`role "${role.key}": duplicate`);
    else keys.add(role.key);
  }

  return keys;
}

function checkBlockShell(blocks: unknown[], errors: string[]): void {
  if (!Array.isArray(blocks) || blocks.length > DOCUMENT_MAX_BLOCKS) {
    errors.push(`at most ${DOCUMENT_MAX_BLOCKS} blocks`);
  }

  const ids = new Set<string>();

  for (const block of (Array.isArray(blocks) ? blocks : []) as Array<{ id?: string }>) {
    if (!BLOCK_ID_PATTERN.test(block?.id ?? '')) errors.push(`block "${block?.id}": invalid id`);
    else if (ids.has(block.id as string)) errors.push(`block "${block.id}": duplicate id`);
    else ids.add(block.id as string);
  }
}

/**
 * Validates a single-language document definition. `buildingBlockMarkdown` resolves the markdown of building block
 * references (already role-mapped), so their fields are checked too. Returns readable errors (empty = valid).
 */
export function validateDocumentDefinition(
  definition: DocumentDefinition,
  buildingBlockMarkdown: (
    block: Extract<DocumentBlock, { type: DocumentBlockType.BUILDING_BLOCK }>,
  ) => string | undefined = () => undefined,
): string[] {
  const errors: string[] = [];

  if (!definition || typeof definition !== 'object') {
    return ['definition is required'];
  }

  const roles = checkRoles(definition.roles, errors);

  checkBlockShell(definition.blocks, errors);

  for (const block of definition.blocks ?? []) {
    const where = `block "${block?.id}"`;

    switch (block?.type) {
      case DocumentBlockType.TEXT:
        checkMarkdown(block.markdown, where, roles, errors);
        break;

      case DocumentBlockType.BUILDING_BLOCK: {
        if (!UUID_PATTERN.test(block.buildingBlockId ?? '')) errors.push(`${where}: building block is required`);

        for (const target of Object.values(block.roleMap ?? {})) {
          if (!roles.has(target)) errors.push(`${where}: role map targets unknown role "${target}"`);
        }

        const markdown = buildingBlockMarkdown(block);

        if (markdown !== undefined) checkMarkdown(markdown, where, roles, errors);

        break;
      }

      case DocumentBlockType.PAGE_BREAK:
        break;
      case DocumentBlockType.SIGNATURE:
        if (!Array.isArray(block.roles) || !block.roles.length) errors.push(`${where}: at least one role`);
        else if (block.roles.some((role) => !roles.has(role))) errors.push(`${where}: unknown role`);
        else if (new Set(block.roles).size !== block.roles.length) errors.push(`${where}: duplicate role`);

        break;
      case DocumentBlockType.CONTRACT_PARTIES:
        if (
          block.title !== undefined &&
          (typeof block.title !== 'string' || block.title.length > DOCUMENT_TITLE_MAX_LENGTH)
        ) {
          errors.push(`${where}: title too long`);
        }

        if (
          !Array.isArray(block.entries) ||
          !block.entries.length ||
          block.entries.length > MAX_CONTRACT_PARTY_ENTRIES
        ) {
          errors.push(`${where}: 1 to ${MAX_CONTRACT_PARTY_ENTRIES} parties`);
          break;
        }

        for (const entry of block.entries) {
          if (!isText(entry?.label, MAX_LABEL_LENGTH)) errors.push(`${where}: party label is required`);

          checkContractPartySource(entry?.source, `${where}, party "${entry?.label}"`, roles, errors);
        }

        break;
      case DocumentBlockType.PDF:
        if (!UUID_PATTERN.test(block.storedFileId ?? '')) errors.push(`${where}: uploaded PDF is required`);

        if (!Number.isInteger(block.pageCount) || block.pageCount < 1) errors.push(`${where}: invalid page count`);

        checkPdfFields(block.fields, block.pageCount, where, roles, errors);
        break;
      default:
        errors.push(`${where}: unknown block type`);
    }
  }

  if (!errors.length) {
    const fields = collectDocumentFields(definition, buildingBlockMarkdown);
    const ids = new Set<string>();

    if (fields.length > DOCUMENT_MAX_FIELDS) errors.push(`at most ${DOCUMENT_MAX_FIELDS} fields`);

    for (const field of fields) {
      if (ids.has(field.id)) errors.push(`field "${field.id}": duplicate id`);

      ids.add(field.id);
    }
  }

  return errors;
}

/** Every field of a document (inline tokens, signature blocks, PDF fields) in reading order. */
export function collectDocumentFields(
  definition: DocumentDefinition,
  buildingBlockMarkdown: (
    block: Extract<DocumentBlock, { type: DocumentBlockType.BUILDING_BLOCK }>,
  ) => string | undefined = () => undefined,
): CollectedDocumentField[] {
  const fields: CollectedDocumentField[] = [];

  for (const block of definition.blocks ?? []) {
    if (block.type === DocumentBlockType.TEXT || block.type === DocumentBlockType.BUILDING_BLOCK) {
      const markdown =
        block.type === DocumentBlockType.TEXT ? block.markdown : (block.markdown ?? buildingBlockMarkdown(block));

      for (const token of parseFieldTokens(markdown ?? '')) {
        fields.push({ id: token.id, type: token.type, role: token.role, required: token.required, blockId: block.id });
      }
    } else if (block.type === DocumentBlockType.SIGNATURE) {
      for (const role of block.roles) {
        fields.push({
          id: signatureBlockFieldId(block.id, role),
          type: DocumentFieldType.SIGNATURE,
          role,
          required: true,
          blockId: block.id,
        });
      }
    } else if (block.type === DocumentBlockType.PDF) {
      for (const field of block.fields) {
        fields.push({
          id: field.id,
          type: field.type,
          role: field.role,
          required: field.required,
          blockId: block.id,
          pdf: { page: field.page, x: field.x, y: field.y, w: field.w, h: field.h },
        });
      }
    }
  }

  return fields;
}

function checkLanguages(languages: OutputLanguage[], errors: string[]): OutputLanguage[] {
  if (
    !Array.isArray(languages) ||
    !languages.length ||
    languages.some((l) => !(OUTPUT_LANGUAGES as readonly string[]).includes(l))
  ) {
    errors.push(`languages must be a non-empty subset of ${OUTPUT_LANGUAGES.join(', ')}`);

    return [];
  }

  return [...new Set(languages)];
}

/** Validates a multi-language template: every language complete, identical fields and roles in every variant. */
export function validateTemplateDefinition(definition: TemplateDefinition): string[] {
  const errors: string[] = [];
  const languages = checkLanguages(definition?.languages, errors);

  for (const language of languages) {
    if (!isText(definition.title?.[language], DOCUMENT_TITLE_MAX_LENGTH))
      errors.push(`title (${language}) is required`);
  }

  for (const role of definition?.roles ?? []) {
    for (const language of languages) {
      if (!isText(role?.label?.[language], MAX_LABEL_LENGTH))
        errors.push(`role "${role?.key}": label (${language}) is required`);
    }
  }

  for (const language of languages) {
    for (const error of validateDocumentDefinition(templateForLanguage(definition, language))) {
      errors.push(`${language}: ${error}`);
    }
  }

  for (const block of definition?.blocks ?? []) {
    if (block.type === DocumentBlockType.TEXT && languages.length > 1) {
      const signatures = new Set(
        languages.map((language) => fieldSignature(parseFieldTokens(block.markdown?.[language] ?? ''))),
      );

      if (signatures.size > 1) errors.push(`block "${block.id}": fields differ between languages`);
    }
  }

  return [...new Set(errors)];
}

/** The single-language document definition of a template in one language (building blocks stay references). */
export function templateForLanguage(definition: TemplateDefinition, language: OutputLanguage): DocumentDefinition {
  return {
    roles: (definition.roles ?? []).map((role) => ({ key: role.key, label: role.label?.[language] ?? '' })),
    blocks: (definition.blocks ?? []).map((block): DocumentBlock => {
      switch (block.type) {
        case DocumentBlockType.TEXT:
          return { id: block.id, type: block.type, markdown: block.markdown?.[language] ?? '' };
        case DocumentBlockType.CONTRACT_PARTIES:
          return {
            id: block.id,
            type: block.type,
            ...(block.title?.[language] ? { title: block.title[language] } : {}),
            entries: (block.entries ?? []).map((entry) => ({
              id: entry.id,
              label: entry.label?.[language] ?? '',
              source: entry.source,
            })),
          };

        case DocumentBlockType.PDF: {
          const file = block.files?.[language];

          return {
            id: block.id,
            type: block.type,
            storedFileId: file?.storedFileId ?? '',
            pageCount: file?.pageCount ?? 0,
            fields: block.fields,
          };
        }

        default:
          return block as DocumentBlock;
      }
    }),
  };
}

/** Validates building block content: complete in every language, identical fields in every variant. */
export function validateBuildingBlockContent(content: BuildingBlockContent): string[] {
  const errors: string[] = [];
  const languages = checkLanguages(content?.languages, errors);
  const roles = checkRoles(content?.roles ?? [], errors);
  const signatures = new Set<string>();

  for (const language of languages) {
    if (!isText(content.title?.[language], DOCUMENT_TITLE_MAX_LENGTH)) errors.push(`title (${language}) is required`);

    for (const role of content.roles ?? []) {
      if (!isText(role?.label?.[language], MAX_LABEL_LENGTH))
        errors.push(`role "${role?.key}": label (${language}) is required`);
    }

    checkMarkdown(content.markdown?.[language], `text (${language})`, roles, errors);
    signatures.add(fieldSignature(parseFieldTokens(content.markdown?.[language] ?? '')));
  }

  if (signatures.size > 1) errors.push('fields differ between languages');

  return errors;
}
