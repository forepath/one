/** Archived artefacts of one language of a template version (each sealed, with its own Document ID). */
export interface TemplateVersionArtifact {
  pdfStorageKey: string;
  pdfStoredFileId: string;
  pdfDocumentId: string;
  jsonStorageKey: string;
  jsonStoredFileId: string;
  jsonDocumentId: string;
}
