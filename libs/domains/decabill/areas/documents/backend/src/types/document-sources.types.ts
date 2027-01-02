import type { PdfFieldDefinition } from '@decabill/documents-api';

export interface UploadedDocumentSourceFile {
  buffer?: Buffer;
  size?: number;
  originalname?: string;
}

/** A signature field found in the uploaded PDF (suggested as a field; the original signature is dropped). */
export type SuggestedPdfField = Omit<PdfFieldDefinition, 'id' | 'role' | 'required'> & { name: string | null };

export interface DocumentSourceUploadResult {
  storedFileId: string;
  pageCount: number;
  fileName: string;
  /** Existing signature fields (normalized, origin top left) the editor offers as signature fields. */
  suggestedFields: SuggestedPdfField[];
}
