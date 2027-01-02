import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const SOURCES = 'libs/domains/decabill/areas/output/backend/src/templates';
const NAME = 'postal-cover-page.template.html';

/** Handlebars source of the page with the address. */
export function readLetterCoverTemplate(): string {
  // Next to the bundle, next to the compiled library, or in the sources
  const path = [
    join(__dirname, 'templates', NAME),
    join(__dirname, '..', 'templates', NAME),
    resolve(process.cwd(), SOURCES, NAME),
  ].find(existsSync);

  if (!path) throw new Error(`Template of letters not found (${NAME})`);

  return readFileSync(path, 'utf-8');
}
