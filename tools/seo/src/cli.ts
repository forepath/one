/**
 * Writes `sitemap.xml` into every locale folder of a built landing page or docs site.
 *
 *   node tmp/seo/seo.cjs sitemap --kind=landing --project=apps/agenstra/frontend-landingpage/project.json \
 *     --origin=https://agenstra.com --dist=dist/apps/agenstra/frontend-landingpage
 *
 * Landing pages list their prerendered routes (`prerendered-routes.json`), docs sites the pages of their generated
 * page locale manifest (`assets/docs/pages.json`, each page only in the locales it has content in). Run after
 * `postbuild` copied `browser/` into `server/browser/`, so both trees get the file.
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import {
  buildSitemapXml,
  collectDocsPages,
  collectPrerenderedPaths,
  type ProjectI18nConfig,
  readProjectLocales,
} from './sitemap';

type SitemapKind = 'landing' | 'docs';

function readArg(args: readonly string[], name: string): string {
  const prefix = `--${name}=`;
  const value = args.find((arg) => arg.startsWith(prefix))?.slice(prefix.length);

  if (!value) {
    throw new Error(`Missing --${name}=…`);
  }

  return value;
}

function readJson(path: string): unknown {
  return JSON.parse(readFileSync(path, 'utf8'));
}

function runSitemap(args: readonly string[]): void {
  const kind = readArg(args, 'kind') as SitemapKind;
  const projectJsonPath = readArg(args, 'project');
  const origin = readArg(args, 'origin');
  const dist = readArg(args, 'dist');

  if (kind !== 'landing' && kind !== 'docs') {
    throw new Error(`Unknown --kind=${kind} (landing | docs)`);
  }

  const project = readJson(projectJsonPath) as { i18n?: ProjectI18nConfig };
  const locales = readProjectLocales(project.i18n);

  if (!locales.length) {
    throw new Error(`${projectJsonPath} declares no i18n locales`);
  }

  const docsPages =
    kind === 'docs'
      ? collectDocsPages(readJson(join(dist, 'browser', locales[0], 'assets', 'docs', 'pages.json')), locales)
      : [];
  const paths =
    kind === 'landing'
      ? collectPrerenderedPaths(readJson(join(dist, 'prerendered-routes.json')), locales)
      : docsPages.map((page) => page.path);
  const docsLocales = new Map(docsPages.map((page) => [page.path, page.locales]));

  if (!paths.length) {
    throw new Error(`No pages found for the ${kind} sitemap in ${dist}`);
  }

  const xml = buildSitemapXml(origin, paths, locales, (path) => docsLocales.get(path) ?? locales);
  const targets = locales
    .flatMap((locale) => [join(dist, 'browser', locale), join(dist, 'server', 'browser', locale)])
    .filter((dir) => existsSync(dir));

  if (!targets.length) {
    throw new Error(`No locale output folders under ${dist}`);
  }

  for (const dir of targets) {
    writeFileSync(join(dir, 'sitemap.xml'), xml);
  }

  console.log(`sitemap.xml: ${paths.length} page(s) x ${locales.length} locale(s) -> ${targets.join(', ')}`);
}

function main(argv: readonly string[]): void {
  const [command, ...args] = argv;

  if (command !== 'sitemap') {
    throw new Error(`Unknown command "${command ?? ''}" (sitemap)`);
  }

  runSitemap(args);
}

try {
  main(process.argv.slice(2));
} catch (error: unknown) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
}
