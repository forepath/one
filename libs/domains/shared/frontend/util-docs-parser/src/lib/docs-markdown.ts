/**
 * Pure Markdown rules shared by the docs generator (`tools/docs`) and the docs app, so the generated navigation,
 * search index and link checks never disagree with what the browser renders. No Angular imports: the generator
 * bundles this file for Node.
 */

export interface DocsHeading {
  level: number;
  text: string;
  id: string;
}

/** Sidebar label comment of a docs file: `<!-- nav: Mahnwesen -->` (first one wins). */
const NAV_LABEL_PATTERN = /<!--\s*nav:\s*([\s\S]*?)\s*-->/i;
const HTML_COMMENT_PATTERN = /<!--[\s\S]*?-->/g;
const FENCE_PATTERN = /^\s{0,3}(`{3,}|~{3,})/;

/** Sidebar label from the file's `<!-- nav: … -->` comment, `null` when it has none. */
export function extractNavLabel(content: string): string | null {
  const label = content.match(NAV_LABEL_PATTERN)?.[1]?.replace(/\s+/g, ' ').trim();

  return label ? label : null;
}

/**
 * Navigation path of a docs file relative to its locale folder (`features/x.md` → `/docs/features/x`,
 * `features/README.md` → `/docs/features`, `README.md` → `/docs`).
 */
export function docsRoutePathForFile(file: string): string {
  const parts = file.replace(/\.md$/i, '').split('/').filter(Boolean);

  if (parts.length && parts[parts.length - 1].toLowerCase() === 'readme') {
    parts.pop();
  }

  return parts.length ? `/docs/${parts.join('/')}` : '/docs';
}

/**
 * Resolves a relative link target against the folder of the linking file, both relative to the locale folder
 * (`features` + `../security/x.md` → `security/x.md`). `null` when the target leaves the locale folder.
 */
export function resolveDocsRelativePath(baseDir: string, target: string): string | null {
  const segments = baseDir.split('/').filter((segment) => segment && segment !== '.');

  for (const segment of target.split('/')) {
    if (!segment || segment === '.') {
      continue;
    }

    if (segment === '..') {
      if (!segments.length) {
        return null;
      }

      segments.pop();
    } else {
      segments.push(segment);
    }
  }

  return segments.join('/');
}

/**
 * Content without HTML comments (the nav label and any editor notes). Repeats until nothing is left to remove, so
 * nested input (`<!<!---->--`) cannot leave a comment opener behind.
 */
export function stripHtmlComments(content: string): string {
  let previous: string;
  let current = content;

  do {
    previous = current;
    current = previous.replace(HTML_COMMENT_PATTERN, '');
  } while (current !== previous);

  return current;
}

/**
 * Anchor id of a heading text: lower case, letters (any script, so `Übersicht` keeps its umlaut) and digits,
 * underscores, hyphens; spaces become hyphens. ASCII headings get the same ids as before.
 */
export function slugifyHeading(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}_\s-]/gu, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .trim();
}

/** Lines of the content outside fenced code blocks (a `# comment` in a shell snippet is no heading). */
function linesOutsideCodeFences(content: string): string[] {
  const lines: string[] = [];
  let fence: string | null = null;

  for (const line of content.split(/\r?\n/)) {
    const fenceMatch = line.match(FENCE_PATTERN);

    if (fenceMatch) {
      const marker = fenceMatch[1];

      if (fence === null) {
        fence = marker;
      } else if (marker[0] === fence[0] && marker.length >= fence.length) {
        fence = null;
      }

      continue;
    }

    if (fence === null) {
      lines.push(line);
    }
  }

  return lines;
}

/** ATX headings (`#` … `######`) outside code fences, with the anchor id the docs app assigns to each. */
export function extractHeadings(content: string): DocsHeading[] {
  const headings: DocsHeading[] = [];

  for (const line of linesOutsideCodeFences(stripHtmlComments(content))) {
    const match = line.match(/^(#{1,6})\s+(.+)/);

    if (!match) {
      continue;
    }

    // Link syntax and a closing `#` sequence are not part of the heading text.
    const text = match[2]
      .replace(/\s+#+\s*$/, '')
      .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
      .trim();

    headings.push({ level: match[1].length, text, id: slugifyHeading(text) });
  }

  return headings;
}

/** Page title: the first H1, else a title from the file name (`cart-and-checkout.md` → `Cart And Checkout`). */
export function extractTitle(content: string, filePath: string): string {
  const h1 = extractHeadings(content).find((heading) => heading.level === 1);

  if (h1) {
    return h1.text;
  }

  return formatFileTitle((filePath.split('/').pop() || filePath).replace(/\.md$/i, ''));
}

/** Title from a file or folder name (`ai-agents` → `Ai Agents`); the fallback when a file has no nav label. */
export function formatFileTitle(name: string): string {
  return name
    .split(/[-_]/)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ');
}

/** First real paragraph (no heading, comment or front matter), without Markdown markup, at most 200 characters. */
export function extractSummary(content: string): string {
  const withoutFrontmatter = stripHtmlComments(content).replace(/^---[\s\S]*?---\s*/m, '');
  const parts = withoutFrontmatter.split(/\n\n+/).map((part) => part.trim());
  const firstPara = parts.find((part) => part && !part.startsWith('#') && part.length > 20);

  if (!firstPara) {
    return '';
  }

  return firstPara
    .replace(/[#*_`[\]]/g, '')
    .replace(/\n/g, ' ')
    .trim()
    .substring(0, 200);
}

/**
 * Locales of every docs page (`assets/docs/pages.json`), written by the generator. A page missing in a locale is
 * served by redirecting to the source locale; hreflang alternates and the sitemap list only the locales a page has.
 */
export interface DocsPageLocalesManifest {
  /** Locale every page exists in (the build's source locale). */
  sourceLocale: string;
  /** All locales of the build, source locale first. */
  locales: string[];
  /** Navigation path (`/docs/...`) → locales that have the page. */
  pages: Record<string, string[]>;
}

/** Validates a parsed `pages.json`; `null` for anything malformed. */
export function parseDocsPageLocalesManifest(raw: unknown): DocsPageLocalesManifest | null {
  const value = raw as Partial<DocsPageLocalesManifest> | null;

  if (
    !value ||
    typeof value.sourceLocale !== 'string' ||
    !Array.isArray(value.locales) ||
    !value.locales.every((locale) => typeof locale === 'string') ||
    !value.pages ||
    typeof value.pages !== 'object'
  ) {
    return null;
  }

  const pages: Record<string, string[]> = {};

  for (const [path, locales] of Object.entries(value.pages)) {
    if (path.startsWith('/docs') && Array.isArray(locales)) {
      pages[path] = locales.filter((locale): locale is string => typeof locale === 'string');
    }
  }

  return { sourceLocale: value.sourceLocale, locales: [...value.locales], pages };
}

/**
 * Where a request for `path` in `locale` must go instead: the source-locale URL when the page exists there but not
 * in `locale`, otherwise `null` (serve it; unknown pages render the not-found state).
 */
export function resolveDocsFallbackLocale(
  manifest: DocsPageLocalesManifest | null,
  path: string,
  locale: string,
): string | null {
  if (!manifest || locale === manifest.sourceLocale || !manifest.locales.includes(locale)) {
    return null;
  }

  const locales = manifest.pages[path];

  if (!locales || locales.includes(locale) || !locales.includes(manifest.sourceLocale)) {
    return null;
  }

  return manifest.sourceLocale;
}
