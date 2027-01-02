import type { DocumentBranding } from '../types/document-branding.types';

/** Color of documents while none is set. The same as `brands/decabill/_palette.scss` of the console. */
export const DEFAULT_DOCUMENT_BRAND_COLOR = '#32a852';

export const DEFAULT_DOCUMENT_BRANDING: DocumentBranding = Object.freeze({
  accentColor: DEFAULT_DOCUMENT_BRAND_COLOR,
});
