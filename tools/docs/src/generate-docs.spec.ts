import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

import { extractLinkTargets, generateDocs, readProjectLocales } from './generate-docs';

describe('readProjectLocales', () => {
  it('lists the source locale first, then the translations', () => {
    expect(readProjectLocales({ sourceLocale: 'en', locales: { de: 'x.xlf' } })).toEqual(['en', 'de']);
    expect(readProjectLocales(undefined)).toEqual([]);
  });
});

describe('extractLinkTargets', () => {
  it('finds inline and reference links outside code', () => {
    const content = [
      'See [a](./a.md#x "title") and `[b](./b.md)`.',
      '```',
      '[c](./c.md)',
      '```',
      '[ref]: ../d.md',
    ].join('\n');

    expect(extractLinkTargets(content)).toEqual(['./a.md#x', '../d.md']);
  });
});

describe('generateDocs', () => {
  let cwd: string;

  beforeEach(() => {
    cwd = mkdtempSync(join(tmpdir(), 'generate-docs-'));
  });

  afterEach(() => rmSync(cwd, { recursive: true, force: true }));

  function write(file: string, content: string): void {
    const path = join(cwd, 'docs', 'acme', file);

    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, content);
  }

  function readOutput<T>(file: string): T {
    return JSON.parse(readFileSync(join(cwd, 'out', 'assets', 'docs', file), 'utf8')) as T;
  }

  function writeSource(): void {
    write('en/README.md', '<!-- nav: Documentation -->\n\n# Acme Docs\n\nWelcome to the Acme documentation pages.');
    write(
      'en/features/README.md',
      '<!-- nav: Features -->\n\n# Features\n\nAll features of the product in one place.\n\n- [Billing](./billing.md#levels)',
    );
    write(
      'en/features/billing.md',
      '<!-- nav: Billing -->\n\n# Billing\n\nBilling explained in detail here.\n\n## Levels\n',
    );
    write('en/features/zebra.md', '# Zebra\n\nA page without a nav label comment.');
  }

  it('writes navigation, search index and page locales per locale, with source-locale fallbacks', async () => {
    writeSource();
    write(
      'de/README.md',
      '<!-- nav: Dokumentation -->\n\n# Acme-Dokumentation\n\nWillkommen in der Acme-Dokumentation.',
    );
    write(
      'de/features/README.md',
      '<!-- nav: Funktionen -->\n\n# Funktionen\n\nAlle Funktionen des Produkts an einem Ort.\n\n- [Abrechnung](./billing.md#levels)',
    );

    const result = await generateDocs({ cwd, contentRoot: 'acme', outputTemp: 'out', locales: ['en', 'de'] });

    expect(result.errors).toEqual([]);
    expect(result.warnings).toEqual([expect.stringContaining('de: 2 page(s) fall back to en')]);

    const pages = readOutput<{ sourceLocale: string; pages: Record<string, string[]> }>('pages.json');

    expect(pages.sourceLocale).toBe('en');
    expect(pages.pages).toEqual({
      '/docs': ['en', 'de'],
      '/docs/features': ['en', 'de'],
      '/docs/features/billing': ['en'],
      '/docs/features/zebra': ['en'],
    });

    const deNav = readOutput<{ sections: { title: string; path: string; children?: { title: string }[] }[] }>(
      'de/navigation.json',
    ).sections;

    expect(deNav.map((node) => node.title)).toEqual(['Funktionen', 'Dokumentation']);
    // Untranslated pages keep their source label; a page without a label falls back to its file name.
    expect(deNav[0].children?.map((node) => node.title)).toEqual(['Billing', 'Zebra']);

    const deIndex = readOutput<{ entries: { path: string; title: string; summary: string }[] }>('de/index.json');

    expect(deIndex.entries.map((entry) => entry.path)).toEqual(['/docs', '/docs/features']);
    expect(deIndex.entries[0]).toMatchObject({
      title: 'Acme-Dokumentation',
      summary: 'Willkommen in der Acme-Dokumentation.',
    });
    expect(readOutput<{ entries: unknown[] }>('en/index.json').entries).toHaveLength(4);
  });

  it('reports broken links, missing anchors and translations without a source page', async () => {
    writeSource();
    write('en/features/broken.md', '# Broken\n\n[x](./missing.md) [y](./billing.md#nope) [z](#here)\n\n## Here\n');
    write('de/features/README.md', '# Funktionen\n\n[Stufen](./billing.md#stufen) [Fremd](./orphan.md)');
    write('de/features/orphan.md', '# Waise\n');

    const result = await generateDocs({ cwd, contentRoot: 'acme', outputTemp: 'out', locales: ['en', 'de'] });

    expect(result.errors).toEqual(
      expect.arrayContaining([
        expect.stringContaining('en/features/broken.md: link target "./missing.md" does not exist'),
        expect.stringContaining('en/features/broken.md: anchor "#nope"'),
        expect.stringContaining('de/features/orphan.md has no en page'),
      ]),
    );
    // A link into an untranslated page is fine (it redirects to the source locale, whose anchors differ).
    expect(result.errors.join('\n')).not.toContain('#stufen');
    expect(result.errors.join('\n')).not.toContain('#here');
  });

  it('accepts links to untranslated non-Markdown assets of the source locale', async () => {
    writeSource();
    write('en/lifecycle.mmd', 'flowchart LR');
    write('de/features/README.md', '# Funktionen\n\n[Diagramm](../lifecycle.mmd) [Fehlt](../missing.mmd)');

    const result = await generateDocs({ cwd, contentRoot: 'acme', outputTemp: 'out', locales: ['en', 'de'] });

    expect(result.errors).toEqual([expect.stringContaining('de/features/README.md: link target "../missing.mmd"')]);
  });

  it('fails without a source locale folder', async () => {
    const result = await generateDocs({ cwd, contentRoot: 'acme', outputTemp: 'out', locales: ['en', 'de'] });

    expect(result.errors).toEqual([expect.stringContaining('Source locale folder missing')]);
  });
});
