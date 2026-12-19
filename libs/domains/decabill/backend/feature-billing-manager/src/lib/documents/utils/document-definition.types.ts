import type { OutputLanguage } from '@forepath/shared/backend';

import type { DocumentBlockType, DocumentFieldType } from '../constants/document.constants';

/**
 * Content model of documents, templates and building blocks.
 *
 * - A document is ONE language: blocks carry plain content.
 * - Templates and building blocks hold one variant per language (`Localized<T>`); fields and roles must be identical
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

export type Localized<T> = Partial<Record<OutputLanguage, T>>;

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

/** Blocks of a single-language document (drafts and frozen snapshots). */
export type DocumentBlock =
  | { id: string; type: DocumentBlockType.TEXT; markdown: string }
  | {
      id: string;
      type: DocumentBlockType.BUILDING_BLOCK;
      buildingBlockId: string;
      /** Block role placeholder -> document role. */
      roleMap: Record<string, string>;
      /** Set when frozen (send): the exact version and its resolved, role-mapped markdown. */
      versionId?: string;
      version?: number;
      markdown?: string;
    }
  | { id: string; type: DocumentBlockType.PAGE_BREAK }
  | { id: string; type: DocumentBlockType.SIGNATURE; roles: string[] }
  | { id: string; type: DocumentBlockType.CONTRACT_PARTIES; title?: string; entries: ContractPartyEntry[] }
  | {
      id: string;
      type: DocumentBlockType.PDF;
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
  | { id: string; type: DocumentBlockType.TEXT; markdown: Localized<string> }
  | { id: string; type: DocumentBlockType.BUILDING_BLOCK; buildingBlockId: string; roleMap: Record<string, string> }
  | { id: string; type: DocumentBlockType.PAGE_BREAK }
  | { id: string; type: DocumentBlockType.SIGNATURE; roles: string[] }
  | {
      id: string;
      type: DocumentBlockType.CONTRACT_PARTIES;
      title?: Localized<string>;
      entries: Array<{ id: string; label: Localized<string>; source: ContractPartySource }>;
    }
  | {
      id: string;
      type: DocumentBlockType.PDF;
      /** One uploaded PDF per language (same page count and field layout). */
      files: Localized<{ storedFileId: string; pageCount: number }>;
      fields: PdfFieldDefinition[];
    };

export interface TemplateDefinition {
  languages: OutputLanguage[];
  /** Document title per language. */
  title: Localized<string>;
  roles: Array<{ key: string; label: Localized<string> }>;
  blocks: TemplateBlock[];
}

/** Content of a building block version: per language a title and markdown (with role placeholder fields). */
export interface BuildingBlockContent {
  languages: OutputLanguage[];
  title: Localized<string>;
  markdown: Localized<string>;
  /** Role placeholders the block's fields use (`a`, `b`, ...), mapped where the block is used. */
  roles: Array<{ key: string; label: Localized<string> }>;
}

/** An inline field token found in markdown. */
export interface InlineFieldToken {
  type: DocumentFieldType;
  role: string;
  id: string;
  required: boolean;
}
