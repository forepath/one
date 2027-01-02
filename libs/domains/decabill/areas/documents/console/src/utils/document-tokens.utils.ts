import type { DocumentFieldType, InlineFieldToken } from '@decabill/documents-api';

import { DOCUMENT_FIELD_TYPE_VALUES } from '../constants/document-editor.constants';
import type { EditorTokenRange } from '../types/document-editor.types';

/** `[[type:role:id]]`, optional fields end with `?`. */
const FIELD_TOKEN = /\[\[([a-z]+):([a-z][a-z0-9_]{0,31}):([A-Za-z0-9_-]{1,40})(\?)?\]\]/g;
/** `{{namespace.path}}` (same pattern as the billing manager; the `.` separators keep the repetition linear). */
// eslint-disable-next-line security/detect-unsafe-regex
const VARIABLE_TOKEN = /\{\{\s*([a-z][a-zA-Z0-9]*(?:\.[a-zA-Z][a-zA-Z0-9]*)+)\s*\}\}/g;
/** A token as the markdown serializer may write it (`\[\[text:client:f\_1]]`). */
const ESCAPED_FIELD_TOKEN = /\\?\[\\?\[((?:\\.|[^\]\\\n]){1,90}?)\\?\]\\?\]/g;
const ESCAPED_VARIABLE_TOKEN = /\\?\{\\?\{((?:\\.|[^}\\\n]){1,90}?)\\?\}\\?\}/g;
/** Exactly one token (validation of an unescaped candidate). */
const FIELD_TOKEN_EXACT = /^\[\[[a-z]+:[a-z][a-z0-9_]{0,31}:[A-Za-z0-9_-]{1,40}\??\]\]$/;
// eslint-disable-next-line security/detect-unsafe-regex
const VARIABLE_TOKEN_EXACT = /^\{\{[a-z][a-zA-Z0-9]*(?:\.[a-zA-Z0-9]+){1,8}\}\}$/;

export function fieldToken(token: InlineFieldToken): string {
  return `[[${token.type}:${token.role}:${token.id}${token.required ? '' : '?'}]]`;
}

export function variableToken(name: string): string {
  return `{{${name}}}`;
}

export function parseFieldTokens(markdown: string): InlineFieldToken[] {
  return [...markdown.matchAll(FIELD_TOKEN)]
    .filter((match) => (DOCUMENT_FIELD_TYPE_VALUES as readonly string[]).includes(match[1]))
    .map((match) => ({ type: match[1] as DocumentFieldType, role: match[2], id: match[3], required: !match[4] }));
}

export function parseVariables(markdown: string): string[] {
  return [...new Set([...markdown.matchAll(VARIABLE_TOKEN)].map((match) => match[1]))];
}

/** The field and variable tokens of a text (offsets into `text`), in order. */
export function findTokenRanges(text: string): EditorTokenRange[] {
  const ranges: EditorTokenRange[] = [];

  for (const match of text.matchAll(FIELD_TOKEN)) {
    ranges.push({
      from: match.index ?? 0,
      to: (match.index ?? 0) + match[0].length,
      kind: 'field',
      type: match[1],
      role: match[2],
      required: !match[4],
    });
  }

  for (const match of text.matchAll(VARIABLE_TOKEN)) {
    ranges.push({ from: match.index ?? 0, to: (match.index ?? 0) + match[0].length, kind: 'variable', name: match[1] });
  }

  return ranges.sort((a, b) => a.from - b.from);
}

/**
 * Undoes the markdown serializer's escaping inside tokens (`\[\[text:client:f\_1]]` -> `[[text:client:f_1]]`), so the
 * stored markdown keeps tokens verbatim. Text that is no token stays as written.
 */
export function normalizeEditorMarkdown(markdown: string): string {
  const unescape = (value: string): string => value.replace(/\\(.)/g, '$1');

  return markdown
    .replace(ESCAPED_FIELD_TOKEN, (raw, inner: string) => {
      const token = `[[${unescape(inner)}]]`;

      return FIELD_TOKEN_EXACT.test(token) ? token : raw;
    })
    .replace(ESCAPED_VARIABLE_TOKEN, (raw, inner: string) => {
      const token = `{{${unescape(inner).trim()}}}`;

      return VARIABLE_TOKEN_EXACT.test(token) ? token : raw;
    });
}

/**
 * Maps a building block's role placeholders to document roles and prefixes its field ids with the block id (same as
 * the billing manager when it resolves a building block).
 */
export function mapBuildingBlockFields(markdown: string, roleMap: Record<string, string>, blockId: string): string {
  return markdown.replace(FIELD_TOKEN, (token, type: string, role: string, id: string, optional?: string) => {
    const mapped = roleMap[role];

    return mapped ? `[[${type}:${mapped}:${blockId}_${id}${optional ?? ''}]]` : token;
  });
}
