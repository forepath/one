import {
  DOCUMENT_LANGUAGES,
  type BuildingBlockContent,
  type DocumentBlock,
  type DocumentBlockType,
  type DocumentDefinition,
  type DocumentFieldType,
  type DocumentLanguage,
  type DocumentLocalized,
  type DocumentLocalizedRole,
  type InlineFieldToken,
  type TemplateBlock,
  type TemplateDefinition,
} from '@forepath/decabill/frontend/data-access-billing-console';

/**
 * Editor model of documents, templates and building blocks.
 *
 * The shared editor always works on the multi-language template shape ({@link TemplateDefinition}): a template edits
 * all its languages (language switch), a document is a template with exactly one language
 * ({@link documentToEditorDefinition} / {@link editorToDocumentDefinition} convert).
 */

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

export const DOCUMENT_FIELD_TYPE_VALUES: readonly DocumentFieldType[] = [
  'signature',
  'initials',
  'date',
  'location',
  'name',
  'text',
  'checkbox',
];

/** Colours of signing roles (fields, chips), by role position. */
export const DOCUMENT_ROLE_COLORS = ['#2563eb', '#16a34a', '#d97706', '#9333ea', '#dc2626', '#0891b2', '#db2777'];

export function documentLanguageLabel(language: string): string {
  switch (language) {
    case 'en':
      return $localize`:@@featureDocumentsEditor-languageEn:English`;
    case 'de':
      return $localize`:@@featureDocumentsEditor-languageDe:German`;
    default:
      return language.toUpperCase();
  }
}

export function documentFieldTypeLabel(type: DocumentFieldType): string {
  switch (type) {
    case 'signature':
      return $localize`:@@featureDocumentsEditor-fieldSignature:Signature`;
    case 'initials':
      return $localize`:@@featureDocumentsEditor-fieldInitials:Initials`;
    case 'date':
      return $localize`:@@featureDocumentsEditor-fieldDate:Date`;
    case 'location':
      return $localize`:@@featureDocumentsEditor-fieldLocation:Location`;
    case 'name':
      return $localize`:@@featureDocumentsEditor-fieldName:Name`;
    case 'text':
      return $localize`:@@featureDocumentsEditor-fieldText:Text`;
    case 'checkbox':
      return $localize`:@@featureDocumentsEditor-fieldCheckbox:Checkbox`;
  }
}

export function documentBlockTypeLabel(type: DocumentBlockType): string {
  switch (type) {
    case 'text':
      return $localize`:@@featureDocumentsEditor-blockText:Text`;
    case 'building_block':
      return $localize`:@@featureDocumentsEditor-blockBuildingBlock:Building block`;
    case 'page_break':
      return $localize`:@@featureDocumentsEditor-blockPageBreak:Page break`;
    case 'signature':
      return $localize`:@@featureDocumentsEditor-blockSignature:Signature row`;
    case 'contract_parties':
      return $localize`:@@featureDocumentsEditor-blockContractParties:Contract parties`;
    case 'pdf':
      return $localize`:@@featureDocumentsEditor-blockPdf:Uploaded PDF`;
  }
}

/** One line on what a block type is for (the "Add block" dialog). */
export function documentBlockTypeDescription(type: DocumentBlockType): string {
  switch (type) {
    case 'text':
      return $localize`:@@featureDocumentsEditor-blockTextHint:Free text with fields and placeholders for the parties.`;
    case 'building_block':
      return $localize`:@@featureDocumentsEditor-blockBuildingBlockHint:A published, reusable text from the building blocks.`;
    case 'page_break':
      return $localize`:@@featureDocumentsEditor-blockPageBreakHint:Starts a new page.`;
    case 'signature':
      return $localize`:@@featureDocumentsEditor-blockSignatureHint:Signature fields for the chosen signers.`;
    case 'contract_parties':
      return $localize`:@@featureDocumentsEditor-blockContractPartiesHint:Names and addresses of the contract parties.`;
    case 'pdf':
      return $localize`:@@featureDocumentsEditor-blockPdfHint:Pages of an uploaded PDF with fields placed on them.`;
  }
}

export function documentBlockTypeIcon(type: DocumentBlockType): string {
  switch (type) {
    case 'text':
      return 'text-paragraph';
    case 'building_block':
      return 'bricks';
    case 'page_break':
      return 'file-break';
    case 'signature':
      return 'pen';
    case 'contract_parties':
      return 'people';
    case 'pdf':
      return 'file-earmark-pdf';
  }
}

/** A new id for blocks, entries and fields (matches the field id pattern `[A-Za-z0-9_-]{1,40}`). */
export function newEditorId(prefix: string): string {
  const random = globalThis.crypto?.randomUUID?.().replace(/-/g, '') ?? Math.random().toString(36).slice(2);

  return `${prefix}_${random.slice(0, 10)}`;
}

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

/** A token in plain text (the editor renders it as a chip). */
export interface EditorTokenRange {
  from: number;
  to: number;
  kind: 'field' | 'variable';
  /** Field role (fields only). */
  role?: string;
  /** Field type (fields only). */
  type?: string;
  /** Variable name (variables only). */
  name?: string;
  required?: boolean;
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
  const unescape = (value: string) => value.replace(/\\(.)/g, '$1');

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

/** Colour of a role (by its position in the role list; unknown roles are grey). */
export function documentRoleColor(role: string, roles: readonly { key: string }[]): string {
  const index = roles.findIndex((entry) => entry.key === role);

  return index < 0 ? '#6b7280' : DOCUMENT_ROLE_COLORS[index % DOCUMENT_ROLE_COLORS.length];
}

/** Role key from a label (`Service provider` -> `service_provider`), unique among `taken`. */
export function documentRoleKey(label: string, taken: readonly string[]): string {
  const base =
    label
      .toLowerCase()
      .normalize('NFKD')
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^[^a-z]+/, '')
      .replace(/_+$/, '')
      .slice(0, 28) || 'role';
  let key = base;
  let counter = 2;

  while (taken.includes(key)) {
    key = `${base}_${counter++}`;
  }

  return key;
}

export function localizedValue<T>(value: DocumentLocalized<T> | undefined, language: DocumentLanguage): T | undefined {
  return value?.[language];
}

export function withLocalized<T>(
  value: DocumentLocalized<T> | undefined,
  language: DocumentLanguage,
  next: T,
): DocumentLocalized<T> {
  return { ...(value ?? {}), [language]: next };
}

/** A new block of a template (localized values filled for every language). */
export function newTemplateBlock(type: DocumentBlockType, languages: readonly DocumentLanguage[]): TemplateBlock {
  const each = <T>(value: T): DocumentLocalized<T> =>
    Object.fromEntries(languages.map((language) => [language, value])) as DocumentLocalized<T>;

  switch (type) {
    case 'text':
      return { id: newEditorId('b'), type, markdown: each('') };
    case 'building_block':
      return { id: newEditorId('b'), type, buildingBlockId: '', roleMap: {} };
    case 'page_break':
      return { id: newEditorId('b'), type };
    case 'signature':
      return { id: newEditorId('b'), type, roles: [] };
    case 'contract_parties':
      return { id: newEditorId('b'), type, title: each(''), entries: [] };
    case 'pdf':
      return { id: newEditorId('b'), type, files: {}, fields: [] };
  }
}

function copyLocalized<T>(
  value: DocumentLocalized<T> | undefined,
  from: DocumentLanguage | undefined,
  to: DocumentLanguage,
  fallback: T,
): DocumentLocalized<T> {
  const source = from ? value?.[from] : undefined;

  return { ...(value ?? {}), [to]: value?.[to] ?? source ?? fallback };
}

function sortedLanguages(languages: readonly DocumentLanguage[]): DocumentLanguage[] {
  return DOCUMENT_LANGUAGES.filter((language) => languages.includes(language));
}

/**
 * Adds a language to a template: every localized value starts as a copy of `from` (the structure, fields and roles
 * stay identical; the texts are translated afterwards). Uploaded PDFs need their own file per language.
 */
export function addTemplateLanguage(
  definition: TemplateDefinition,
  language: DocumentLanguage,
  from: DocumentLanguage | undefined = definition.languages[0],
): TemplateDefinition {
  if (definition.languages.includes(language)) return definition;

  return {
    ...definition,
    languages: sortedLanguages([...definition.languages, language]),
    title: copyLocalized(definition.title, from, language, ''),
    roles: definition.roles.map((role) => ({ ...role, label: copyLocalized(role.label, from, language, role.key) })),
    blocks: definition.blocks.map((block): TemplateBlock => {
      switch (block.type) {
        case 'text':
          return { ...block, markdown: copyLocalized(block.markdown, from, language, '') };
        case 'contract_parties':
          return {
            ...block,
            title: copyLocalized(block.title, from, language, ''),
            entries: block.entries.map((entry) => ({
              ...entry,
              label: copyLocalized(entry.label, from, language, ''),
            })),
          };
        default:
          return block;
      }
    }),
  };
}

function withoutLanguage<T>(value: DocumentLocalized<T> | undefined, language: DocumentLanguage): DocumentLocalized<T> {
  const next = { ...(value ?? {}) };

  delete next[language];

  return next;
}

/** Removes a language and all its texts / files (the last language stays). */
export function removeTemplateLanguage(definition: TemplateDefinition, language: DocumentLanguage): TemplateDefinition {
  if (!definition.languages.includes(language) || definition.languages.length <= 1) return definition;

  return {
    ...definition,
    languages: definition.languages.filter((entry) => entry !== language),
    title: withoutLanguage(definition.title, language),
    roles: definition.roles.map((role) => ({ ...role, label: withoutLanguage(role.label, language) })),
    blocks: definition.blocks.map((block): TemplateBlock => {
      switch (block.type) {
        case 'text':
          return { ...block, markdown: withoutLanguage(block.markdown, language) };
        case 'contract_parties':
          return {
            ...block,
            title: withoutLanguage(block.title, language),
            entries: block.entries.map((entry) => ({ ...entry, label: withoutLanguage(entry.label, language) })),
          };
        case 'pdf':
          return { ...block, files: withoutLanguage(block.files, language) };
        default:
          return block;
      }
    }),
  };
}

/** Adds a language to a building block (copy of `from`). */
export function addBuildingBlockLanguage(
  content: BuildingBlockContent,
  language: DocumentLanguage,
  from: DocumentLanguage | undefined = content.languages[0],
): BuildingBlockContent {
  if (content.languages.includes(language)) return content;

  return {
    ...content,
    languages: sortedLanguages([...content.languages, language]),
    title: copyLocalized(content.title, from, language, ''),
    markdown: copyLocalized(content.markdown, from, language, ''),
    roles: content.roles.map((role) => ({ ...role, label: copyLocalized(role.label, from, language, role.key) })),
  };
}

export function removeBuildingBlockLanguage(
  content: BuildingBlockContent,
  language: DocumentLanguage,
): BuildingBlockContent {
  if (!content.languages.includes(language) || content.languages.length <= 1) return content;

  return {
    ...content,
    languages: content.languages.filter((entry) => entry !== language),
    title: withoutLanguage(content.title, language),
    markdown: withoutLanguage(content.markdown, language),
    roles: content.roles.map((role) => ({ ...role, label: withoutLanguage(role.label, language) })),
  };
}

/** An empty template in one language. */
export function emptyTemplateDefinition(language: DocumentLanguage): TemplateDefinition {
  return { languages: [language], title: { [language]: '' }, roles: [], blocks: [] };
}

/** An empty building block in one language. */
export function emptyBuildingBlockContent(language: DocumentLanguage): BuildingBlockContent {
  return { languages: [language], title: { [language]: '' }, markdown: { [language]: '' }, roles: [] };
}

/** Role label in a language (falls back to the key). */
export function roleLabel(role: DocumentLocalizedRole, language: DocumentLanguage): string {
  return role.label[language]?.trim() || role.key;
}

/** A single-language document as editor definition (one language). */
export function documentToEditorDefinition(
  definition: DocumentDefinition,
  language: DocumentLanguage,
  title = '',
): TemplateDefinition {
  return {
    languages: [language],
    title: { [language]: title },
    roles: definition.roles.map((role) => ({ key: role.key, label: { [language]: role.label } })),
    blocks: definition.blocks.map((block): TemplateBlock => {
      switch (block.type) {
        case 'text':
          return { ...block, markdown: { [language]: block.markdown } };
        case 'building_block':
          return { id: block.id, type: block.type, buildingBlockId: block.buildingBlockId, roleMap: block.roleMap };
        case 'contract_parties':
          return {
            ...block,
            title: block.title === undefined ? undefined : { [language]: block.title },
            entries: block.entries.map((entry) => ({ ...entry, label: { [language]: entry.label } })),
          };
        case 'pdf':
          return {
            id: block.id,
            type: block.type,
            files: { [language]: { storedFileId: block.storedFileId, pageCount: block.pageCount } },
            fields: block.fields,
          };
        default:
          return block;
      }
    }),
  };
}

/** The editor definition back as a single-language document (blocks without content in `language` are kept empty). */
export function editorToDocumentDefinition(
  definition: TemplateDefinition,
  language: DocumentLanguage,
): { title: string; definition: DocumentDefinition } {
  return {
    title: definition.title[language] ?? '',
    definition: {
      roles: definition.roles.map((role) => ({ key: role.key, label: roleLabel(role, language) })),
      blocks: definition.blocks.map((block): DocumentBlock => {
        switch (block.type) {
          case 'text':
            return { ...block, markdown: block.markdown[language] ?? '' };
          case 'contract_parties':
            return {
              ...block,
              title: block.title?.[language],
              entries: block.entries.map((entry) => ({ ...entry, label: entry.label[language] ?? '' })),
            };

          case 'pdf': {
            const file = block.files[language];

            return {
              id: block.id,
              type: block.type,
              storedFileId: file?.storedFileId ?? '',
              pageCount: file?.pageCount ?? 0,
              fields: block.fields,
            };
          }

          default:
            return block;
        }
      }),
    },
  };
}

/** Role keys used by a block (fields, signature rows, role parties, mapped building block roles). */
export function rolesUsedByBlock(block: TemplateBlock): string[] {
  switch (block.type) {
    case 'text':
      return [
        ...new Set(
          Object.values(block.markdown).flatMap((markdown) => parseFieldTokens(markdown ?? '').map((t) => t.role)),
        ),
      ];
    case 'building_block':
      return [...new Set(Object.values(block.roleMap).filter(Boolean))];
    case 'signature':
      return block.roles;
    case 'contract_parties':
      return block.entries.flatMap((entry) => (entry.source.type === 'role' ? [entry.source.role] : []));
    case 'pdf':
      return [...new Set(block.fields.map((field) => field.role))];
    default:
      return [];
  }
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
