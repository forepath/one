import {
  type DocumentBlock,
  DocumentBlockType,
  type DocumentDefinition,
  type DocumentFieldArea,
  type DocumentPartyKind,
} from '@decabill/documents-api';
import type { OutputLanguage } from '@forepath/shared/backend/util-i18n';

/** Party data the renderer prints (contract parties, signature lines). */
export interface RenderParty {
  roleKey: string;
  roleLabel: string;
  name: string;
  company?: string | null;
  addressLines?: string[] | null;
  email?: string | null;
  kind: DocumentPartyKind;
}

export interface DocumentRenderInput {
  definition: DocumentDefinition;
  language: OutputLanguage;
  title: string;
  number?: string;
  parties: RenderParty[];
  /** Template specimen: variables as placeholders, field boxes with role labels. */
  specimen?: boolean;
  /** Printed Document ID of the archived file. */
  documentIdShort?: string;
  /** Specimens: note printed under the title (which template / version). */
  specimenNotice?: string;
  /**
   * Specimens print a placeholder for a missing uploaded PDF (draft previews); `strictSources` fails instead
   * (publishing). Documents always fail.
   */
  strictSources?: boolean;
}

export interface DocumentRenderResult {
  pdf: Buffer;
  pageCount: number;
  /** Field id -> areas on the content PDF pages (normalized 0..1, origin top left, `page` 1-based). */
  fieldAreas: Record<string, DocumentFieldArea[]>;
}

/** Building block markdown of a block reference (already role-mapped and prefixed), `undefined` when unavailable. */
export type BuildingBlockMarkdownResolver = (
  block: Extract<DocumentBlock, { type: typeof DocumentBlockType.BUILDING_BLOCK }>,
) => string | undefined;

export interface SpecimenRenderOptions {
  documentIdShort?: string;
  specimenNotice?: string;
  number?: string;
  /** Fail on missing uploaded PDFs instead of printing a placeholder (publishing). */
  strictSources?: boolean;
}

export type HtmlSegment = { kind: 'html'; blocks: DocumentBlock[] };

export type PdfSegment = { kind: 'pdf'; block: Extract<DocumentBlock, { type: typeof DocumentBlockType.PDF }> };

export interface PartyEntryView {
  label: string;
  placeholder?: string;
  name?: string;
  company?: string;
  lines?: string[];
  note?: string;
  vatId?: string;
  email?: string;
}

export interface BlockView {
  html?: string;
  pageBreak?: boolean;
  signatures?: Array<{ href: string; roleLabel: string; name?: string; company?: string; boxLabel?: string }>;
  parties?: { title?: string; entries: PartyEntryView[] };
}
