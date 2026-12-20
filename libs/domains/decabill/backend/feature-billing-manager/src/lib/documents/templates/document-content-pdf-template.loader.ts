import * as fs from 'fs';
import * as path from 'path';

const TEMPLATE_FILE_NAME = 'document-content-pdf.template.html';
let cachedTemplate: string | undefined;

/** Handlebars template of the content PDF of signable documents and template specimens. */
export function loadDocumentContentPdfTemplate(): string {
  if (cachedTemplate !== undefined) {
    return cachedTemplate;
  }

  cachedTemplate = fs.readFileSync(resolveDocumentContentPdfTemplatePath(), 'utf-8');

  return cachedTemplate;
}

function resolveDocumentContentPdfTemplatePath(): string {
  const candidates = [
    path.join(__dirname, 'templates', TEMPLATE_FILE_NAME),
    path.join(__dirname, TEMPLATE_FILE_NAME),
    path.join(__dirname, '..', 'templates', TEMPLATE_FILE_NAME),
    path.join(process.cwd(), 'templates', TEMPLATE_FILE_NAME),
    path.resolve(
      process.cwd(),
      'libs/domains/decabill/backend/feature-billing-manager/src/lib/documents/templates',
      TEMPLATE_FILE_NAME,
    ),
  ];

  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) {
      return candidate;
    }
  }

  throw new Error(`Document content PDF template not found (${TEMPLATE_FILE_NAME})`);
}

/** @internal Test helper to reset memoized template between test cases. */
export function resetDocumentContentPdfTemplateCacheForTests(): void {
  cachedTemplate = undefined;
}
