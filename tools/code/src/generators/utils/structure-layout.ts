import type { Tree } from '@nx/devkit';

export interface StructurePart {
  scope: 'backend' | 'frontend' | 'shared';
  registration?: Record<'areas' | 'contributors', string>;
  folders: string[];
}

export interface StructureLayout {
  parts: Record<'backend' | 'console' | 'api', StructurePart>;
  partAliases: Record<string, 'backend' | 'console' | 'api'>;
  licenses?: {
    products: Record<string, string>;
    groups: Record<string, { spdx: string; text: string }>;
  };
  folders: Record<string, { contains: string; endings: string[]; folderPerItem?: boolean }>;
}

const LAYOUT_FILE = 'tools/structure/layout.json';

/** The same file that lint and the structure check read. */
export function readLayout(tree: Tree): StructureLayout {
  return JSON.parse(tree.read(LAYOUT_FILE, 'utf-8') ?? '{}') as StructureLayout;
}

export function partOf(layout: StructureLayout, partName: string): StructurePart | undefined {
  const key = layout.partAliases[partName] ?? partName;

  return Object.hasOwn(layout.parts, key) ? layout.parts[key as keyof StructureLayout['parts']] : undefined;
}

export interface LibraryPlace {
  root: string;
  domain: string;
  kind: 'areas' | 'contributors';
  key: string;
  partName: string;
}

const LIBRARY_ROOT = /^libs\/domains\/([^/]+)\/(areas|contributors)\/([^/]+)\/([^/]+)$/;

export function placeOf(root: string): LibraryPlace | undefined {
  const match = LIBRARY_ROOT.exec(root.replace(/\/$/, ''));

  return match
    ? { root: match[0], domain: match[1], kind: match[2] as LibraryPlace['kind'], key: match[3], partName: match[4] }
    : undefined;
}

export const isKebabCase = (name: string): boolean => /^[a-z][a-z0-9]*(-[a-z0-9]+)*$/.test(name);

export const toPascalCase = (name: string): string =>
  name
    .split(/[-.]/)
    .filter(Boolean)
    .map((word) => word[0].toUpperCase() + word.slice(1))
    .join('');

export const toConstantCase = (name: string): string => name.replace(/-/g, '_').toUpperCase();

/** `@decabill/offers`, `@decabill/offers-console`, `@agenstra/agents-manager`: one slash, because npm takes no more. */
export function packageNameOf({ domain, key, partName }: Pick<LibraryPlace, 'domain' | 'key' | 'partName'>): string {
  const owner = domain === 'shared' ? 'forepath' : domain;

  return `@${owner}/${key}${partName === 'backend' ? '' : `-${partName}`}`;
}
