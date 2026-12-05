import {
  DesktopSessionStore,
  MAX_REFRESH_TOKEN_LENGTH,
  parseRefreshTokenArgument,
  type TokenEncryption,
  type TokenFileSystem,
} from './session-store';

const FILE = '/user-data/session.bin';

function setup(available = true) {
  const files = new Map<string, Buffer>();
  const log = jest.fn();
  const encryption: TokenEncryption = {
    available: jest.fn(() => available),
    encrypt: jest.fn((plain: string) => Buffer.from(`enc:${plain}`)),
    decrypt: jest.fn((encrypted: Buffer) => {
      const text = encrypted.toString();

      if (!text.startsWith('enc:')) throw new Error('bad ciphertext');

      return text.slice(4);
    }),
  };
  const fileSystem: TokenFileSystem = {
    exists: (file) => files.has(file),
    read: (file) => files.get(file) as Buffer,
    write: jest.fn((file: string, data: Buffer) => void files.set(file, data)),
    remove: (file) => void files.delete(file),
  };
  const store = new DesktopSessionStore(FILE, encryption, fileSystem, log);

  return { store, files, log, encryption, fileSystem };
}

describe('parseRefreshTokenArgument', () => {
  it('accepts strings up to the limit and null', () => {
    expect(parseRefreshTokenArgument('token')).toBe('token');
    expect(parseRefreshTokenArgument('x'.repeat(MAX_REFRESH_TOKEN_LENGTH))).toHaveLength(512);
    expect(parseRefreshTokenArgument(null)).toBeNull();
    expect(parseRefreshTokenArgument('')).toBeNull();
  });

  it('rejects longer strings and other types', () => {
    expect(parseRefreshTokenArgument('x'.repeat(MAX_REFRESH_TOKEN_LENGTH + 1))).toBeUndefined();
    expect(parseRefreshTokenArgument(undefined)).toBeUndefined();
    expect(parseRefreshTokenArgument(42)).toBeUndefined();
    expect(parseRefreshTokenArgument({ token: 'x' })).toBeUndefined();
  });
});

describe('DesktopSessionStore', () => {
  it('stores the token encrypted and reads it back', () => {
    const { store, files } = setup();

    store.set('refresh-1');

    expect(files.get(FILE)?.toString()).toBe('enc:refresh-1');
    expect(store.get()).toBe('refresh-1');
  });

  it('removes the file when the token is cleared', () => {
    const { store, files } = setup();

    store.set('refresh-1');
    store.set(null);

    expect(files.has(FILE)).toBe(false);
    expect(store.get()).toBeNull();

    store.set('refresh-2');
    store.clear();

    expect(files.has(FILE)).toBe(false);
  });

  it('discards an unreadable file', () => {
    const { store, files, log } = setup();

    files.set(FILE, Buffer.from('garbage'));

    expect(store.get()).toBeNull();
    expect(files.has(FILE)).toBe(false);
    expect(log).toHaveBeenCalled();
  });

  it('keeps the token in memory only without an OS key store', () => {
    const { store, files, log, encryption, fileSystem } = setup(false);

    store.set('refresh-1');

    expect(store.get()).toBe('refresh-1');
    expect(files.size).toBe(0);
    expect(fileSystem.write).not.toHaveBeenCalled();
    expect(encryption.encrypt).not.toHaveBeenCalled();
    expect(log).toHaveBeenCalledTimes(1);

    store.clear();

    expect(store.get()).toBeNull();
  });

  it('removes a half-written file when storing fails', () => {
    const { store, files, fileSystem, log } = setup();

    (fileSystem.write as jest.Mock).mockImplementationOnce((file: string) => {
      files.set(file, Buffer.from('partial'));
      throw new Error('disk full');
    });
    store.set('refresh-1');

    expect(files.has(FILE)).toBe(false);
    expect(log).toHaveBeenCalledWith('Could not store the desktop session:', expect.any(Error));
  });
});
