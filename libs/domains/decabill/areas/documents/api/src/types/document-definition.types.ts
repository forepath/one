import type { DOCUMENT_LANGUAGES, DocumentBlockType, DocumentFieldType } from '../constants/documents.constants';

export type DocumentLanguage = (typeof DOCUMENT_LANGUAGES)[number];

/**
 * Content model of documents, templates and building blocks.
 *
 * - A document is ONE language: blocks carry plain content.
 * - Templates and building blocks hold one variant per language (`DocumentLocalized<T>`); fields and roles must be identical
 *   in every variant (validated on publish).
 *
 * Text content is markdown. Inline fields are tokens `[[<type>:<role>:<fieldId>]]` (optional fields end with `?`:
 * `[[text:client:f_ref?]]`); variables are `{{customer.company}}` from an allowlist. Building blocks use their own
 * role placeholders, mapped to document roles where the block is used (`roleMap`).
 */

/** Signing role of a document or template (`client`, `contractor`, ...). */
export interface DocumentRoleDefinition {
  /** Stable key (`^[a-z][a-z0-9_]{0,31}$`), used by fields and signature blocks. */
  key: string;
  /** Display label (template roles: per language). */
  label: string;
}

export type DocumentLocalized<T> = Partial<Record<DocumentLanguage, T>>;

/** Where a field is in a PDF: 0 to 1 of the page, from its upper left corner. The first page is 1. */
export interface DocumentFieldArea {
  page: number;
  x: number;
  y: number;
  w: number;
  h: number;
}

/** One field placed on an uploaded PDF page (coordinates normalized to 0..1 of the page, origin top left). */
export interface PdfFieldDefinition {
  id: string;
  type: DocumentFieldType;
  role: string;
  required: boolean;
  page: number;
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Source of one contract party entry. */
export type ContractPartySource =
  /** The party filling this role (name, company and address from its profile or the signer's entered details). */
  | { type: 'role'; role: string }
  /** The company of the instance (billing issuer settings). */
  | { type: 'issuer' }
  /** Typed details. */
  | {
      type: 'custom';
      name: string;
      company?: string;
      addressLines?: string[];
      email?: string;
      /** Free extra line (register number, VAT ID, ...). */
      note?: string;
    };

export interface ContractPartyEntry {
  id: string;
  /** Designation printed above the details ("Client", "Contractor"). */
  label: string;
  source: ContractPartySource;
}

/** The same in a template, with one label per language. */
export interface TemplateContractPartyEntry {
  id: string;
  label: DocumentLocalized<string>;
  source: ContractPartySource;
}

/** Role of a template, or a placeholder for one in a building block. */
export interface DocumentLocalizedRole {
  key: string;
  label: DocumentLocalized<string>;
}

/** One uploaded PDF. */
export interface DocumentPdfFile {
  storedFileId: string;
  pageCount: number;
}

/** Blocks of a single-language document (drafts and frozen snapshots). */
export type DocumentBlock =
  | { id: string; type: typeof DocumentBlockType.TEXT; markdown: string }
  | {
      id: string;
      type: typeof DocumentBlockType.BUILDING_BLOCK;
      buildingBlockId: string;
      /** Block role placeholder -> document role. */
      roleMap: Record<string, string>;
      /** Set when frozen (send): the exact version and its resolved, role-mapped markdown. */
      versionId?: string;
      version?: number;
      markdown?: string;
    }
  | { id: string; type: typeof DocumentBlockType.PAGE_BREAK }
  | { id: string; type: typeof DocumentBlockType.SIGNATURE; roles: string[] }
  | { id: string; type: typeof DocumentBlockType.CONTRACT_PARTIES; title?: string; entries: ContractPartyEntry[] }
  | {
      id: string;
      type: typeof DocumentBlockType.PDF;
      /** Registry id of the uploaded source PDF (scope documentSources). */
      storedFileId: string;
      pageCount: number;
      fields: PdfFieldDefinition[];
    };

export interface DocumentDefinition {
  roles: DocumentRoleDefinition[];
  blocks: DocumentBlock[];
}

/** Blocks of a multi-language template. */
export type TemplateBlock =
  | { id: string; type: typeof DocumentBlockType.TEXT; markdown: DocumentLocalized<string> }
  | {
      id: string;
      type: typeof DocumentBlockType.BUILDING_BLOCK;
      buildingBlockId: string;
      roleMap: Record<string, string>;
    }
  | { id: string; type: typeof DocumentBlockType.PAGE_BREAK }
  | { id: string; type: typeof DocumentBlockType.SIGNATURE; roles: string[] }
  | {
      id: string;
      type: typeof DocumentBlockType.CONTRACT_PARTIES;
      title?: DocumentLocalized<string>;
      entries: TemplateContractPartyEntry[];
    }
  | {
      id: string;
      type: typeof DocumentBlockType.PDF;
      /** One uploaded PDF per language (same page count and field layout). */
      files: DocumentLocalized<DocumentPdfFile>;
      fields: PdfFieldDefinition[];
    };

export interface TemplateDefinition {
  languages: DocumentLanguage[];
  /** Document title per language. */
  title: DocumentLocalized<string>;
  roles: DocumentLocalizedRole[];
  blocks: TemplateBlock[];
}

/** Content of a building block version: per language a title and markdown (with role placeholder fields). */
export interface BuildingBlockContent {
  languages: DocumentLanguage[];
  title: DocumentLocalized<string>;
  markdown: DocumentLocalized<string>;
  /** Role placeholders the block's fields use (`a`, `b`, ...), mapped where the block is used. */
  roles: DocumentLocalizedRole[];
}

/** An inline field token found in markdown. */
export interface InlineFieldToken {
  type: DocumentFieldType;
  role: string;
  id: string;
  required: boolean;
}
