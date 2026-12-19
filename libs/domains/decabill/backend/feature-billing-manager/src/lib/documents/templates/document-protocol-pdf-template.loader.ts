import * as fs from 'fs';
import * as path from 'path';

const TEMPLATE_FILE_NAME = 'document-protocol-pdf.template.html';
let cachedTemplate: string | undefined;

/** Handlebars template of the protocol pages (certificate of completion) of signed documents. */
export function loadDocumentProtocolPdfTemplate(): string {
  if (cachedTemplate !== undefined) {
    return cachedTemplate;
  }

  cachedTemplate = fs.readFileSync(resolveDocumentProtocolPdfTemplatePath(), 'utf-8');

  return cachedTemplate;
}

function resolveDocumentProtocolPdfTemplatePath(): string {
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

  throw new Error(`Document protocol PDF template not found (${TEMPLATE_FILE_NAME})`);
}

/** @internal Test helper to reset memoized template between test cases. */
export function resetDocumentProtocolPdfTemplateCacheForTests(): void {
  cachedTemplate = undefined;
}
