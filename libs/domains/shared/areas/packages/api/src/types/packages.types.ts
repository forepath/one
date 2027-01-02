/**
 * `loaded`: it runs. `waiting`: nobody has confirmed it yet, so it does not run. `failed`: it could not be loaded.
 */
export type InstalledPackageState = 'loaded' | 'waiting' | 'failed';

/**
 * `signed`: by a trusted key and unchanged. `unknown`: by a key that is not trusted. `unsigned`: no signature.
 * `changed`: the files are not those that were signed.
 */
export type InstalledPackageSignature = 'signed' | 'unknown' | 'unsigned' | 'changed';

/** A contributor package that the operator has installed next to the application. */
export interface InstalledPackage {
  /** Key of its contributor, or `null` when the package does not say it. */
  key: string | null;
  /** npm name. */
  name: string;
  displayName: string;
  version: string | null;
  publisher: string | null;
  state: InstalledPackageState;
  signature: InstalledPackageSignature | null;
  /** Signed by the makers of this product. It comes from the checked signature, never from the package itself. */
  isOfficial: boolean;
  /** An administrator should look at it: it waits, or it runs although nobody has confirmed it. */
  needsConfirmation: boolean;
  /** It was confirmed while the application was running, so it is only loaded with the next start. */
  isRestartNeeded: boolean;
  /** Checksum of exactly these files. A confirmation is only valid for it. */
  checksum: string | null;
  /** Addresses that everybody can call without signing in. */
  publicRoutes: string[];
  /** Why it is not trusted or not loaded. */
  problem: string | null;
}

/**
 * The console part of a package that runs, for the server of the console. It fetches the signed list, checks it, and
 * then fetches the files in the list.
 */
export interface AnnouncedConsolePart {
  /** Key of the contributor. */
  key: string;
  /** Checksum of the whole package. It changes with every file, so files with it in their address never change. */
  checksum: string;
  /** The server of the console checks our signature again. */
  isOfficial: boolean;
}

export interface ConfirmPackageRequest {
  checksum: string;
}
