/** The package has no types of its own. Only what is used here. */
declare module 'semver' {
  interface SemVer {
    readonly version: string;
  }

  export function coerce(version: string, options?: { includePrerelease?: boolean }): SemVer | null;
  export function compare(left: string | SemVer, right: string | SemVer): -1 | 0 | 1;
}
