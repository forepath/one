import { DOCUMENT_FIELD_TYPES, type DocumentFieldType } from '../constants/document.constants';

import type { InlineFieldToken } from './document-definition.types';

/** `[[type:role:id]]`, optional fields end with `?`. */
const FIELD_TOKEN = /\[\[([a-z]+):([a-z][a-z0-9_]{0,31}):([A-Za-z0-9_-]{1,40})(\?)?\]\]/g;
/** `{{namespace.path}}` candidates (flat pattern; the path shape is checked by `isVariablePath`). */
const VARIABLE_TOKEN = /\{\{\s*([a-z][a-zA-Z0-9.]{0,200})\s*\}\}/g;
const VARIABLE_HEAD = /^[a-z][a-zA-Z0-9]*$/;
const VARIABLE_SEGMENT = /^[a-zA-Z][a-zA-Z0-9]*$/;

/** `namespace.path` with at least two segments, each starting with a letter (the namespace in lower case). */
export function isVariablePath(name: string): boolean {
  const [head, ...rest] = name.split('.');

  return rest.length > 0 && VARIABLE_HEAD.test(head) && rest.every((segment) => VARIABLE_SEGMENT.test(segment));
}

/** Replaces each `{{namespace.path}}` token; text that only looks like a token stays unchanged. */
export function replaceVariableTokens(markdown: string, replace: (name: string, token: string) => string): string {
  return markdown.replace(VARIABLE_TOKEN, (token, name: string) =>
    isVariablePath(name) ? replace(name, token) : token,
  );
}

/**
 * Variables documents may use. Values are resolved from the document's links, parties and the issuer; unknown
 * variables are rejected on save, unresolved ones block sending.
 */
export const DOCUMENT_VARIABLES = [
  'document.number',
  'document.title',
  'document.date',
  'issuer.name',
  'issuer.address',
  'issuer.vatId',
  'issuer.email',
  'customer.name',
  'customer.company',
  'customer.number',
  'customer.address',
  'customer.email',
  'customer.vatId',
  'offer.number',
  'offer.date',
  'offer.total',
  'subscription.number',
  'subscription.plan',
  'subscription.startDate',
  'order.number',
  'order.date',
  'project.name',
  'project.number',
  'invoice.number',
  'invoice.date',
  'invoice.total',
  'supplier.name',
  'supplier.number',
  'employee.name',
  'employee.number',
  'vehicle.licensePlate',
  'reference.value',
] as const;

export type DocumentVariable = (typeof DOCUMENT_VARIABLES)[number];

export function isDocumentFieldType(value: string): value is DocumentFieldType {
  return (DOCUMENT_FIELD_TYPES as readonly string[]).includes(value);
}

/** Inline field tokens of a markdown text, in order. Unknown types are reported by {@link findInvalidFieldTokens}. */
export function parseFieldTokens(markdown: string): InlineFieldToken[] {
  const tokens: InlineFieldToken[] = [];

  for (const match of markdown.matchAll(FIELD_TOKEN)) {
    if (isDocumentFieldType(match[1])) {
      tokens.push({ type: match[1], role: match[2], id: match[3], required: !match[4] });
    }
  }

  return tokens;
}

/** Field tokens with an unknown type (`[[foo:client:x]]`). */
export function findInvalidFieldTokens(markdown: string): string[] {
  return [...markdown.matchAll(FIELD_TOKEN)].filter((match) => !isDocumentFieldType(match[1])).map((m) => m[0]);
}

/** Variables used in a markdown text (deduplicated, in order). */
export function parseVariables(markdown: string): string[] {
  return [
    ...new Set([...markdown.matchAll(VARIABLE_TOKEN)].map((match) => match[1]).filter((name) => isVariablePath(name))),
  ];
}

export function isDocumentVariable(name: string): name is DocumentVariable {
  return (DOCUMENT_VARIABLES as readonly string[]).includes(name);
}

/**
 * Maps a building block's role placeholders to document roles and prefixes its field ids with the block id (one
 * building block may be used several times in a document).
 */
export function mapBuildingBlockFields(markdown: string, roleMap: Record<string, string>, blockId: string): string {
  return markdown.replace(FIELD_TOKEN, (token, type: string, role: string, id: string, optional?: string) => {
    const mapped = roleMap[role];

    return mapped ? `[[${type}:${mapped}:${blockId}_${id}${optional ?? ''}]]` : token;
  });
}

/**
 * Replaces variables with their values (plain text; markdown special characters are escaped so a value can never
 * inject formatting or links). Missing values are left as `{{name}}`.
 */
export function substituteVariables(markdown: string, values: Partial<Record<string, string>>): string {
  return replaceVariableTokens(markdown, (name, token) => {
    const value = values[name];

    return value === undefined || value === null ? token : escapeMarkdownText(value);
  });
}

/** Escapes markdown control characters (values inserted into markdown stay literal text). */
export function escapeMarkdownText(value: string): string {
  return value.replace(/[\\`*_{}[\]()#+\-.!|<>~]/g, (char) => `\\${char}`).replace(/\r?\n/g, '  \n');
}

/** The field tokens' identity used to compare language variants (type, role, id, required). */
export function fieldSignature(tokens: InlineFieldToken[]): string {
  return tokens
    .map((token) => `${token.type}:${token.role}:${token.id}:${token.required ? 1 : 0}`)
    .sort()
    .join('|');
}
