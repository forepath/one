/** What a folder may not use, from `tools/structure/layout.json`. */
export interface MayNotUse {
  folders?: string[];
  names?: string[];
  why: string;
}

export interface Place {
  domain: string;
  kind: 'areas' | 'contributors';
  key: string;
  partName: string;
  part: string;
  inside?: string;
}

interface LayoutModule {
  layout: {
    classFolders: string[];
    constantFolders: string[];
    mayNotUse: Record<string, MayNotUse>;
    methodNames: {
      emptyWords: string[];
      allowedFolders: string[];
      nullableWords: string[];
      nullableFolders: string[];
    };
  };
  locate(file: string): Place | undefined;
  checkPlace(file: string): string | undefined;
  classNameFor(name: string): string;
}

// Plain JavaScript, because the structure check runs without a build.
// eslint-disable-next-line @typescript-eslint/no-require-imports
export const structure = require('../../../structure/lib/layout.cjs') as LayoutModule;

export interface CheckedFile {
  /** First folder below `src/`, empty for files at the top level. */
  folder: string;
  name: string;
}

/** Folder and name of a source file of an area or contributor. Tests are left out. */
export function checkedFile(filename: string): CheckedFile | undefined {
  const inside = structure.locate(filename)?.inside;

  if (!inside || inside.endsWith('.spec.ts')) {
    return undefined;
  }

  const segments = inside.split('/');

  return { folder: segments.length > 1 ? segments[0] : '', name: segments[segments.length - 1] };
}
