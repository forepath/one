import type { Tree } from '@nx/devkit';
import { visitNotIgnoredFiles } from '@nx/devkit';
import { posix } from 'node:path';

const STYLE_EXTENSIONS = ['scss', 'css', 'sass', 'less'];

/** Removes matches until none are left, so nested leftovers such as `<!-<!-- -->-` cannot survive one pass. */
function removeAll(text: string, pattern: RegExp, replacement = ''): string {
  let previous: string;
  let current = text;

  do {
    previous = current;
    current = current.replace(pattern, replacement);
  } while (current !== previous);

  return current;
}

/** Empty or comment-only stylesheet/template content (only tested, never evaluated). */
function isBlank(content: string): boolean {
  const withoutComments = removeAll(
    removeAll(removeAll(content, /<!--[\s\S]*?-->/g), /\/\*[\s\S]*?\*\//g),
    /(^|\s)\/\/.*$/gm,
    '$1',
  );

  return withoutComments.trim() === '';
}

/**
 * Brings Angular components emitted by the Nx generators in line with the workspace lint rules
 * (tools/eslint-rules: angular-component-files / angular-component-folder):
 * `<name>.ts` becomes `<name>.component.ts` (with its template, stylesheet and spec), empty stylesheets are
 * deleted together with their `styleUrl`, and relative imports of renamed files are updated.
 */
export function applyAngularComponentConventions(tree: Tree, projectRoot: string): void {
  const renames = new Map<string, string>();

  visitNotIgnoredFiles(tree, projectRoot, (file) => {
    if (!file.endsWith('.ts') || /\.(spec|stories|component)\.ts$/.test(file) || file.endsWith('.d.ts')) {
      return;
    }

    if (!/@Component\(/.test(tree.read(file, 'utf-8') ?? '')) {
      return;
    }

    const base = file.slice(0, -'.ts'.length);

    renames.set(base, `${base}.component`);
  });

  for (const [base, target] of renames) {
    const name = posix.basename(base);
    let source = tree.read(`${base}.ts`, 'utf-8') ?? '';

    for (const extension of ['html', ...STYLE_EXTENSIONS]) {
      const from = `${base}.${extension}`;

      if (!tree.exists(from)) {
        continue;
      }

      const isStyle = extension !== 'html';
      const content = tree.read(from, 'utf-8') ?? '';
      const url = new RegExp(`(['"])\\./${name}\\.${extension}\\1`);

      tree.delete(from);

      if (isStyle && isBlank(content)) {
        source = source.replace(
          new RegExp(`\\n\\s*styleUrls?:\\s*\\[?\\s*(['"])\\./${name}\\.${extension}\\1\\s*\\]?,?`),
          '',
        );
        continue;
      }

      const targetExtension = isStyle ? 'scss' : extension;

      tree.write(`${target}.${targetExtension}`, content);
      source = source.replace(url, `'./${name}.component.${targetExtension}'`);
    }

    tree.delete(`${base}.ts`);
    tree.write(`${target}.ts`, source);

    if (tree.exists(`${base}.spec.ts`)) {
      tree.rename(`${base}.spec.ts`, `${target}.spec.ts`);
    }
  }

  if (renames.size === 0) {
    return;
  }

  visitNotIgnoredFiles(tree, projectRoot, (file) => {
    if (!/\.[cm]?ts$/.test(file)) {
      return;
    }

    const content = tree.read(file, 'utf-8') ?? '';
    const updated = content.replace(
      /(from\s+|import\(\s*|jest\.mock\(\s*)(['"])(\.{1,2}\/[^'"]+)\2/g,
      (match, prefix, quote, spec) => {
        const resolved = posix.join(posix.dirname(file), spec);

        return renames.has(resolved) ? `${prefix}${quote}${spec}.component${quote}` : match;
      },
    );

    if (updated !== content) {
      tree.write(file, updated);
    }
  });
}

/**
 * Nx emits Angular ESLint configs without the workspace overrides; add them so the Angular projects get the
 * same rules as the existing ones (eslint.overrides.mjs default export plus its `angular` export).
 */
export function applyWorkspaceEslintOverrides(tree: Tree, projectRoot: string): void {
  const configPath = `${projectRoot}/eslint.config.mjs`;
  const config = tree.read(configPath, 'utf-8');

  if (!config || config.includes('eslint.overrides.mjs')) {
    return;
  }

  const baseImport = /import (\w+) from '((?:\.\.\/)+)eslint\.config\.mjs';\n/.exec(config);

  if (!baseImport) {
    return;
  }

  const [statement, baseName, relativeRoot] = baseImport;
  const isAngular = config.includes("flat/angular'") || config.includes('flat/angular"');
  const overridesImport = isAngular
    ? `import overridesConfig, {\n  angular as angularOverridesConfig,\n} from '${relativeRoot}eslint.overrides.mjs';\n`
    : `import overridesConfig from '${relativeRoot}eslint.overrides.mjs';\n`;
  let updated = config
    .replace(statement, statement + overridesImport)
    .replace(`...${baseName},`, `...${baseName},\n  ...overridesConfig,`);

  if (isAngular) {
    const end = updated.lastIndexOf('];');

    updated = `${updated.slice(0, end)}  ...angularOverridesConfig,\n${updated.slice(end)}`;
  }

  tree.write(configPath, updated);
}
