import { existsSync, readFileSync } from 'node:fs';
import { basename, posix } from 'node:path';

import { AST_NODE_TYPES, type TSESTree } from '@typescript-eslint/utils';

/** Test hosts in specs and stories may keep inline templates; they are not shipped components. */
const EXEMPT_FILE = /\.(spec|stories)\.[cm]?[jt]sx?$/;
const COMPONENT_FILE = /^(.+)\.component\.ts$/;

export function isExemptFile(filename: string): boolean {
  return EXEMPT_FILE.test(filename);
}

/** `<name>` of `<name>.component.ts`, or null when the file does not follow the naming. */
export function componentNameFromFile(filename: string): string | null {
  return COMPONENT_FILE.exec(basename(filename))?.[1] ?? null;
}

/** Local identifiers bound to `Component` from `@angular/core` (handles `import { Component as Cmp }`). */
export function collectComponentImport(node: TSESTree.ImportDeclaration, localNames: Set<string>): void {
  if (node.source.value !== '@angular/core') {
    return;
  }

  for (const specifier of node.specifiers) {
    if (
      specifier.type === AST_NODE_TYPES.ImportSpecifier &&
      specifier.imported.type === AST_NODE_TYPES.Identifier &&
      specifier.imported.name === 'Component'
    ) {
      localNames.add(specifier.local.name);
    }
  }
}

/** The metadata object of an `@Component({...})` decorator, or null for any other decorator. */
export function componentMetadata(node: TSESTree.Decorator, localNames: Set<string>): TSESTree.ObjectExpression | null {
  const expression = node.expression;

  if (
    expression.type !== AST_NODE_TYPES.CallExpression ||
    expression.callee.type !== AST_NODE_TYPES.Identifier ||
    !localNames.has(expression.callee.name)
  ) {
    return null;
  }

  const [metadata] = expression.arguments;

  return metadata?.type === AST_NODE_TYPES.ObjectExpression ? metadata : null;
}

export function metadataProperties(metadata: TSESTree.ObjectExpression): Map<string, TSESTree.Property> {
  const properties = new Map<string, TSESTree.Property>();

  for (const property of metadata.properties) {
    if (property.type !== AST_NODE_TYPES.Property || property.computed) {
      continue;
    }

    if (property.key.type === AST_NODE_TYPES.Identifier) {
      properties.set(property.key.name, property);
    } else if (property.key.type === AST_NODE_TYPES.Literal && typeof property.key.value === 'string') {
      properties.set(property.key.value, property);
    }
  }

  return properties;
}

/** Value of a string literal or a template literal without expressions; null otherwise. */
export function staticString(node: TSESTree.Node): string | null {
  if (node.type === AST_NODE_TYPES.Literal && typeof node.value === 'string') {
    return node.value;
  }

  if (node.type === AST_NODE_TYPES.TemplateLiteral && node.expressions.length === 0) {
    return node.quasis[0]?.value.cooked ?? null;
  }

  return null;
}

/** True when a relative resource URL points at `fileName` in the component's own folder. */
export function pointsAtOwnFile(url: string, fileName: string): boolean {
  return posix.join('.', url) === fileName;
}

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

/** True for empty or comment-only template/stylesheet content. The content is only tested, never evaluated. */
export function isBlankContent(content: string, kind: 'html' | 'style'): boolean {
  const withoutComments =
    kind === 'html'
      ? removeAll(content, /<!--[\s\S]*?-->/g)
      : removeAll(removeAll(content, /\/\*[\s\S]*?\*\//g), /(^|\s)\/\/.*$/gm, '$1');

  return withoutComments.trim() === '';
}

/** Empty or comment-only file. */
export function isBlankFile(path: string): boolean {
  if (!existsSync(path)) {
    return false;
  }

  return isBlankContent(readFileSync(path, 'utf8'), path.endsWith('.html') ? 'html' : 'style');
}
