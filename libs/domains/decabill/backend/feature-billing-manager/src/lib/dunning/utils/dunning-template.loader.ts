import * as fs from 'fs';
import * as path from 'path';

const cache = new Map<string, string>();

/** Loads a template from `lib/templates` (dev: source tree; build: copied to `templates/` next to the bundle). */
export function loadDunningTemplate(fileName: string): string {
  const cached = cache.get(fileName);

  if (cached !== undefined) {
    return cached;
  }

  const candidates = [
    path.join(__dirname, 'templates', fileName),
    path.join(__dirname, fileName),
    path.join(__dirname, '..', 'templates', fileName),
    path.join(__dirname, '..', '..', 'templates', fileName),
    path.resolve(process.cwd(), 'libs/domains/decabill/backend/feature-billing-manager/src/lib/templates', fileName),
  ];
  const found = candidates.find((candidate) => fs.existsSync(candidate));

  if (!found) {
    throw new Error(`Dunning template not found (${fileName})`);
  }

  const content = fs.readFileSync(found, 'utf-8');

  cache.set(fileName, content);

  return content;
}
