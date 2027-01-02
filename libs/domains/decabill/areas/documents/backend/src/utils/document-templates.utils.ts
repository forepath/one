import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const SOURCES = 'libs/domains/decabill/areas/documents/backend/src/templates';
const contents = new Map<string, Buffer>();
const readTemplate = (name: string): Buffer => {
  const known = contents.get(name);

  if (known) return known;

  // Next to the bundle, next to the compiled library, or in the sources
  const path = [
    join(__dirname, 'templates', name),
    join(__dirname, '..', 'templates', name),
    resolve(process.cwd(), SOURCES, name),
  ].find(existsSync);

  if (!path) throw new Error(`Template of documents not found (${name})`);

  const content = readFileSync(path);

  contents.set(name, content);

  return content;
};

/** Handlebars source of the pages that people read and sign. */
export const readDocumentContentTemplate = (): string =>
  readTemplate('document-content-pdf.template.html').toString('utf-8');

/** Handlebars source of the pages with the signature protocol. */
export const readDocumentProtocolTemplate = (): string =>
  readTemplate('document-protocol-pdf.template.html').toString('utf-8');

/** Unicode font (Liberation Sans, SIL OFL) for signatures and values of fields. */
export const readDocumentStampFont = (): Buffer => readTemplate(join('fonts', 'liberation-sans-regular.ttf'));
