/**
 * Generates the navigation, search index and page locale manifest of a docs site from `docs/<contentRoot>/<locale>/`.
 *
 *   node tmp/docs/generate-docs.cjs --contentRoot=agenstra --outputTemp=dist/apps/agenstra/frontend-docs-temp \
 *     --project=apps/agenstra/frontend-docs/project.json
 *
 * The locales come from the app's `project.json` `i18n` block (source locale first), the same list the build emits.
 * Fails on broken in-docs links or anchors and on translated pages without a source-locale page.
 */
import { readFileSync } from 'node:fs';

import { generateDocs, readProjectLocales } from './generate-docs';

function readArg(args: readonly string[], name: string): string {
  const prefix = `--${name}=`;
  const value = args.find((arg) => arg.startsWith(prefix))?.slice(prefix.length);

  if (!value) {
    throw new Error(`Missing --${name}=…`);
  }

  return value;
}

async function main(args: readonly string[]): Promise<void> {
  const contentRoot = readArg(args, 'contentRoot');
  const outputTemp = readArg(args, 'outputTemp');
  const projectJsonPath = readArg(args, 'project');
  const project = JSON.parse(readFileSync(projectJsonPath, 'utf8')) as { i18n?: unknown };
  const locales = readProjectLocales(project.i18n);

  if (!locales.length) {
    throw new Error(`${projectJsonPath} declares no i18n locales`);
  }

  const result = await generateDocs({ cwd: process.cwd(), contentRoot, outputTemp, locales });

  for (const warning of result.warnings) {
    console.warn(`warning: ${warning}`);
  }

  if (result.errors.length) {
    throw new Error(
      `Docs check failed for ${contentRoot}:\n${result.errors.map((error) => `  - ${error}`).join('\n')}`,
    );
  }

  for (const summary of result.summaries) {
    console.log(summary);
  }
}

main(process.argv.slice(2)).catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
});
