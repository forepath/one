import { existsSync } from 'node:fs';
import * as fs from 'node:fs/promises';
import * as path from 'node:path';

import {
  docsRoutePathForFile,
  type DocsPageLocalesManifest,
  extractHeadings,
  extractNavLabel,
  extractSummary,
  extractTitle,
  formatFileTitle,
  stripHtmlComments,
} from '@forepath/shared/frontend/util-docs-parser/markdown';

/** Same shape as `NavigationNode` of `util-docs-parser` (the docs app reads it from `navigation.json`). */
export interface GeneratedNavigationNode {
  title: string;
  path: string;
  file: string;
  children?: GeneratedNavigationNode[];
}

export interface GeneratedSearchIndexEntry {
  path: string;
  title: string;
  summary: string;
  content: string;
  headings: string[];
}

export interface GenerateDocsOptions {
  /** Repository root. */
  cwd: string;
  /** Product folder under `docs/` (`agenstra`). */
  contentRoot: string;
  /** Output folder for the generated JSON (`dist/apps/agenstra/frontend-docs-temp`); `assets/docs/` goes below it. */
  outputTemp: string;
  /** Build locales, source locale first. */
  locales: readonly string[];
}

export interface GenerateDocsResult {
  errors: string[];
  warnings: string[];
  summaries: string[];
}

/** A locale's Markdown files: path relative to `docs/<root>/<locale>/` → content. */
type LocaleFiles = Map<string, string>;

/** The `i18n` block of an Angular app's `project.json`. */
export interface ProjectI18nConfig {
  sourceLocale?: string | { code?: string };
  locales?: Record<string, unknown>;
}

/** Locales of a localized build, source locale first (the same list `tools/seo` and the servers use). */
export function readProjectLocales(i18n: unknown): string[] {
  const config = i18n as ProjectI18nConfig | undefined;

  if (!config) {
    return [];
  }

  const source = typeof config.sourceLocale === 'string' ? config.sourceLocale : config.sourceLocale?.code;
  const locales = [source, ...Object.keys(config.locales ?? {})]
    .filter((locale): locale is string => typeof locale === 'string' && locale.length > 0)
    .map((locale) => locale.toLowerCase());

  return [...new Set(locales)];
}

function isReadme(file: string): boolean {
  return (file.split('/').pop() ?? '').toLowerCase() === 'readme.md';
}

async function scanMarkdownFiles(dir: string, basePath = ''): Promise<string[]> {
  const files: string[] = [];
  const entries = await fs.readdir(dir, { withFileTypes: true });

  for (const entry of entries) {
    const relativePath = basePath ? `${basePath}/${entry.name}` : entry.name;

    if (entry.isDirectory()) {
      files.push(...(await scanMarkdownFiles(path.join(dir, entry.name), relativePath)));
    } else if (entry.isFile() && entry.name.toLowerCase().endsWith('.md')) {
      files.push(relativePath);
    }
  }

  return files.sort();
}

async function readLocaleFiles(localeRoot: string): Promise<LocaleFiles | null> {
  try {
    await fs.access(localeRoot);
  } catch {
    return null;
  }

  const files: LocaleFiles = new Map();

  for (const file of await scanMarkdownFiles(localeRoot)) {
    files.set(file, await fs.readFile(path.join(localeRoot, file), 'utf8'));
  }

  return files;
}

/** Sidebar label of a file: its `<!-- nav: … -->` comment, else the title from the file or folder name. */
function fileLabel(file: string, content: string | undefined): string {
  const label = content === undefined ? null : extractNavLabel(content);

  if (label) {
    return label;
  }

  const parts = file.split('/');

  if (isReadme(file)) {
    return formatFileTitle(parts[parts.length - 2] ?? 'Documentation');
  }

  return formatFileTitle((parts[parts.length - 1] ?? file).replace(/\.md$/i, ''));
}

/**
 * Navigation tree of one locale. `files` lists every page the locale shows (its own plus source-locale fallbacks);
 * `contentOf` returns the content the label comes from (the locale's file, else the source file).
 */
export function buildNavigationTree(
  files: readonly string[],
  contentOf: (file: string) => string | undefined,
  locale: string,
): GeneratedNavigationNode[] {
  const tree: GeneratedNavigationNode[] = [];
  const folders = new Map<string, GeneratedNavigationNode>();

  for (const file of [...files].sort()) {
    const segments = file.split('/').slice(0, -1);
    let siblings = tree;
    let folderPath = '';

    for (const segment of segments) {
      folderPath = folderPath ? `${folderPath}/${segment}` : segment;

      let folder = folders.get(folderPath);

      if (!folder) {
        const readme = `${folderPath}/README.md`;

        folder = {
          title: fileLabel(readme, contentOf(readme)),
          path: docsRoutePathForFile(readme),
          file: readme,
          children: [],
        };
        folders.set(folderPath, folder);
        siblings.push(folder);
      }

      siblings = folder.children ?? [];
    }

    // A folder README is the folder node itself; every other file is a link below its folder.
    if (isReadme(file) && segments.length > 0) {
      continue;
    }

    siblings.push({ title: fileLabel(file, contentOf(file)), path: docsRoutePathForFile(file), file });
  }

  sortNavigationNodes(tree, locale);

  return tree;
}

/** Folders first, then links, each alphabetically in the locale's collation. */
function sortNavigationNodes(nodes: GeneratedNavigationNode[], locale: string): void {
  const collator = new Intl.Collator(locale);
  const byTitle = (a: GeneratedNavigationNode, b: GeneratedNavigationNode) => collator.compare(a.title, b.title);
  const categories = nodes.filter((node) => node.children !== undefined && node.children.length > 0).sort(byTitle);
  const links = nodes.filter((node) => !(node.children !== undefined && node.children.length > 0)).sort(byTitle);

  nodes.length = 0;
  nodes.push(...categories, ...links);

  for (const node of nodes) {
    if (node.children?.length) {
      sortNavigationNodes(node.children, locale);
    }
  }
}

/** Plain text of a page for the search index (no code, links reduced to their text, no comments). */
export function extractSearchableContent(content: string): string {
  return stripHtmlComments(content)
    .replace(/```[\s\S]*?```/g, '')
    .replace(/`[^`]+`/g, '')
    .replace(/!\[([^\]]*)\]\([^)]+\)/g, '')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/^#+\s+/gm, '')
    .replace(/^---[\s\S]*?---\s*/m, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Link targets of a page outside code fences and inline code (`[text](target)` and `[ref]: target`). */
export function extractLinkTargets(content: string): string[] {
  const targets: string[] = [];
  let inFence = false;

  for (const rawLine of stripHtmlComments(content).split(/\r?\n/)) {
    if (/^\s{0,3}(`{3,}|~{3,})/.test(rawLine)) {
      inFence = !inFence;
      continue;
    }

    if (inFence) {
      continue;
    }

    const line = rawLine.replace(/`[^`]*`/g, '');

    // Only the target start matters (an optional title follows after whitespace).
    for (const match of line.matchAll(/\]\( *<?([^)\s>]+)/g)) {
      targets.push(match[1]);
    }

    const reference = line.match(/^ {0,3}\[[^\]]+\]: *<?([^\s>]+)/);

    if (reference) {
      targets.push(reference[1]);
    }
  }

  return targets;
}

/**
 * Broken in-docs links of one locale: relative links that stay inside `docs/<root>/<locale>/` must hit a page of
 * the locale (or, for a translation, a source page it falls back to) and an existing heading anchor. Links leaving
 * the locale folder (repository files, other products) are not checked.
 */
export function checkLocaleLinks(
  locale: string,
  files: LocaleFiles,
  sourceFiles: LocaleFiles,
  isSourceLocale: boolean,
  otherFileExists: (relativePath: string) => boolean,
): string[] {
  const errors: string[] = [];
  const anchorsOf = new Map<string, Set<string>>();
  const anchors = (file: string, content: string) => {
    let ids = anchorsOf.get(file);

    if (!ids) {
      ids = new Set(extractHeadings(content).map((heading) => heading.id));
      anchorsOf.set(file, ids);
    }

    return ids;
  };

  for (const [file, content] of files) {
    const dir = path.posix.dirname(file);

    for (const target of extractLinkTargets(content)) {
      if (/^[a-z][a-z0-9+.-]*:/i.test(target) || target.startsWith('/') || target.startsWith('//')) {
        continue;
      }

      const [rawPath, rawAnchor] = target.split('#', 2) as [string, string | undefined];
      const anchor = rawAnchor === undefined ? null : decodeURIComponent(rawAnchor);
      let targetFile = file;

      if (rawPath) {
        const resolved = path.posix.normalize(path.posix.join(dir === '.' ? '' : dir, decodeURIComponent(rawPath)));

        if (resolved.startsWith('../') || resolved === '..') {
          continue;
        }

        if (!resolved.toLowerCase().endsWith('.md')) {
          const asFolder = `${resolved.replace(/\/+$/, '')}/README.md`.replace(/^\.\//, '');

          if (files.has(asFolder) || (!isSourceLocale && sourceFiles.has(asFolder))) {
            targetFile = asFolder;
          } else if (otherFileExists(resolved)) {
            continue;
          } else {
            errors.push(`${locale}/${file}: link target "${target}" does not exist`);
            continue;
          }
        } else {
          targetFile = resolved;
        }
      }

      const targetContent = files.get(targetFile);

      if (targetContent === undefined) {
        if (!isSourceLocale && sourceFiles.has(targetFile)) {
          // Untranslated target: the page redirects to the source locale, whose anchors differ.
          continue;
        }

        errors.push(`${locale}/${file}: link target "${target}" does not exist`);
        continue;
      }

      if (anchor && !anchors(targetFile, targetContent).has(anchor)) {
        errors.push(`${locale}/${file}: anchor "#${anchor}" not found in ${locale}/${targetFile}`);
      }
    }
  }

  return errors;
}

/** Generates `assets/docs/<locale>/{navigation,index}.json` and `assets/docs/pages.json` for one product. */
export async function generateDocs(options: GenerateDocsOptions): Promise<GenerateDocsResult> {
  const { cwd, contentRoot, outputTemp, locales } = options;
  const result: GenerateDocsResult = { errors: [], warnings: [], summaries: [] };
  const [sourceLocale] = locales;
  const docsRoot = path.resolve(cwd, 'docs', contentRoot);
  const outputDir = path.resolve(cwd, outputTemp, 'assets', 'docs');

  if (!sourceLocale) {
    result.errors.push('No locales given');

    return result;
  }

  const filesByLocale = new Map<string, LocaleFiles>();

  for (const locale of locales) {
    const files = await readLocaleFiles(path.join(docsRoot, locale));

    if (files) {
      filesByLocale.set(locale, files);
    } else if (locale === sourceLocale) {
      result.errors.push(`Source locale folder missing: docs/${contentRoot}/${locale}`);

      return result;
    } else {
      result.warnings.push(
        `No docs/${contentRoot}/${locale} folder: every ${locale} page falls back to ${sourceLocale}`,
      );
    }
  }

  const sourceFiles = filesByLocale.get(sourceLocale) ?? new Map<string, string>();
  const pages: DocsPageLocalesManifest['pages'] = {};

  for (const file of sourceFiles.keys()) {
    pages[docsRoutePathForFile(file)] = [sourceLocale];
  }

  // Stale generated files of removed locales must not survive in the output.
  await fs.rm(outputDir, { recursive: true, force: true });

  for (const locale of locales) {
    const files = filesByLocale.get(locale) ?? new Map<string, string>();
    const isSource = locale === sourceLocale;

    for (const file of files.keys()) {
      if (!isSource && !sourceFiles.has(file)) {
        result.errors.push(
          `${locale}/${file} has no ${sourceLocale} page (docs/${contentRoot}/${sourceLocale}/${file})`,
        );
      } else if (!isSource) {
        pages[docsRoutePathForFile(file)]?.push(locale);
      }
    }

    const missing = isSource ? [] : [...sourceFiles.keys()].filter((file) => !files.has(file));

    if (missing.length) {
      result.warnings.push(`${locale}: ${missing.length} page(s) fall back to ${sourceLocale}: ${missing.join(', ')}`);
    }

    result.errors.push(
      // Non-Markdown assets (diagram sources, …) need no translation: the source-locale file counts.
      ...checkLocaleLinks(
        locale,
        files,
        sourceFiles,
        isSource,
        (relativePath) =>
          existsSync(path.join(docsRoot, locale, relativePath)) ||
          existsSync(path.join(docsRoot, sourceLocale, relativePath)),
      ),
    );

    const navigation = buildNavigationTree(
      [...files.keys(), ...missing],
      (file) => files.get(file) ?? sourceFiles.get(file),
      locale,
    );
    const entries: GeneratedSearchIndexEntry[] = [...files.entries()].map(([file, content]) => ({
      path: docsRoutePathForFile(file),
      title: extractTitle(content, file),
      summary: extractSummary(content),
      content: extractSearchableContent(content),
      headings: extractHeadings(content).map((heading) => heading.text),
    }));
    const localeDir = path.join(outputDir, locale);

    await fs.mkdir(localeDir, { recursive: true });
    await fs.writeFile(path.join(localeDir, 'navigation.json'), JSON.stringify({ sections: navigation }, null, 2));
    await fs.writeFile(path.join(localeDir, 'index.json'), JSON.stringify({ entries }, null, 2));
    result.summaries.push(`${contentRoot}/${locale}: ${entries.length} page(s), ${navigation.length} root section(s)`);
  }

  const manifest: DocsPageLocalesManifest = { sourceLocale, locales: [...locales], pages };

  await fs.writeFile(path.join(outputDir, 'pages.json'), JSON.stringify(manifest, null, 2));

  return result;
}
