import { type DocumentFieldType } from '@decabill/documents-api';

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

/** Path of the pdf.js worker (copied by the console build from node_modules/pdfjs-dist/build). */
export const PDFJS_WORKER_SRC = '/assets/pdfjs/pdf.worker.min.mjs';

/** Default size of a field placed by a click (fractions of the page width / height). */
export const PDF_FIELD_DEFAULT_SIZE: Record<DocumentFieldType, { w: number; h: number }> = {
  signature: { w: 0.3, h: 0.06 },
  initials: { w: 0.1, h: 0.045 },
  date: { w: 0.2, h: 0.03 },
  location: { w: 0.25, h: 0.03 },
  name: { w: 0.3, h: 0.03 },
  text: { w: 0.3, h: 0.03 },
  checkbox: { w: 0.03, h: 0.021 },
};
