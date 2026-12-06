/** Longest refresh token the console may store through the desktop session bridge. */
export const MAX_REFRESH_TOKEN_LENGTH = 512;

/**
 * Argument of `forepathDesktopSession.setRefreshToken`: a string of at most {@link MAX_REFRESH_TOKEN_LENGTH}
 * characters, or null (an empty string clears as well). Returns undefined for anything else.
 */
export function parseRefreshTokenArgument(value: unknown): string | null | undefined {
  if (value === null) return null;

  if (typeof value !== 'string' || value.length > MAX_REFRESH_TOKEN_LENGTH) return undefined;

  return value === '' ? null : value;
}

/** Electron's `safeStorage`, reduced to what the store needs. */
export interface TokenEncryption {
  /** False when the OS offers no real key store (Linux `basic_text` counts as none). */
  available(): boolean;
  encrypt(plain: string): Buffer;
  decrypt(encrypted: Buffer): string;
}

/** File operations of the store (`fs`), injectable for specs. */
export interface TokenFileSystem {
  exists(file: string): boolean;
  read(file: string): Buffer;
  /** Writes the file readable and writable by the owner only (mode 0600). */
  write(file: string, data: Buffer): void;
  remove(file: string): void;
}

/**
 * The console's refresh token for the desktop app. The console keeps its session in memory only; on the desktop the
 * refresh token survives a restart here: encrypted with the OS key store (`safeStorage`) in a file of the user-data
 * directory (mode 0600). Without a key store the token is kept in memory only (it never lands on disk in plain text),
 * so the user signs in again after a restart.
 */
export class DesktopSessionStore {
  private memoryToken: string | null = null;
  private warned = false;

  constructor(
    private readonly file: string,
    private readonly encryption: TokenEncryption,
    private readonly fileSystem: TokenFileSystem,
    private readonly log: (message: string, ...args: unknown[]) => void,
  ) {}

  get(): string | null {
    if (!this.persistent()) return this.memoryToken;

    try {
      if (!this.fileSystem.exists(this.file)) return null;

      const token = this.encryption.decrypt(this.fileSystem.read(this.file));

      return parseRefreshTokenArgument(token) ?? null;
    } catch (error) {
      this.log('Stored desktop session unreadable, discarding it:', error);
      this.removeFile();

      return null;
    }
  }

  set(token: string | null): void {
    if (!this.persistent()) {
      this.memoryToken = token;

      return;
    }

    if (token === null) {
      this.removeFile();

      return;
    }

    try {
      this.fileSystem.write(this.file, this.encryption.encrypt(token));
    } catch (error) {
      this.log('Could not store the desktop session:', error);
      this.removeFile();
    }
  }

  /** Forgets the token, e.g. when the server URL changes (a token must never reach another server). */
  clear(): void {
    this.memoryToken = null;
    this.removeFile();
  }

  private persistent(): boolean {
    let available = false;

    try {
      available = this.encryption.available();
    } catch {
      available = false;
    }

    if (!available && !this.warned) {
      this.warned = true;
      this.log('No OS key store for the desktop session: keeping the sign-in in memory only (sign in after restart).');
    }

    return available;
  }

  private removeFile(): void {
    try {
      if (this.fileSystem.exists(this.file)) this.fileSystem.remove(this.file);
    } catch (error) {
      this.log('Could not remove the stored desktop session:', error);
    }
  }
}
