import { Logger } from '@nestjs/common';

import {
  assertProductionEncryptionKeyOrExit,
  createAes256GcmTransformer,
  createJsonAes256GcmTransformer,
} from './encryption.transformer';

describe('assertProductionEncryptionKeyOrExit', () => {
  const ORIGINAL_ENV = process.env;
  let exitSpy: jest.SpyInstance;

  beforeEach(() => {
    process.env = { ...ORIGINAL_ENV };
    exitSpy = jest.spyOn(process, 'exit').mockImplementation(((_?: number) => undefined) as never);
  });

  afterEach(() => {
    process.env = ORIGINAL_ENV;
    exitSpy.mockRestore();
  });

  it('does nothing when NODE_ENV is development', () => {
    process.env.NODE_ENV = 'development';
    process.env.ENCRYPTION_KEY = '';

    assertProductionEncryptionKeyOrExit();

    expect(exitSpy).not.toHaveBeenCalled();
  });

  it('treats an unset NODE_ENV as production', () => {
    delete process.env.NODE_ENV;
    delete process.env.JEST_WORKER_ID;
    process.env.ENCRYPTION_KEY = '';

    assertProductionEncryptionKeyOrExit();

    expect(exitSpy).toHaveBeenCalledWith(1);
  });

  it('treats an unknown NODE_ENV (staging) as production', () => {
    process.env.NODE_ENV = 'staging';
    delete process.env.JEST_WORKER_ID;
    delete process.env.ENCRYPTION_KEY;

    assertProductionEncryptionKeyOrExit();

    expect(exitSpy).toHaveBeenCalledWith(1);
  });

  it('exits when NODE_ENV is production and ENCRYPTION_KEY is missing', () => {
    process.env.NODE_ENV = 'production';
    process.env.ENCRYPTION_KEY = '';

    assertProductionEncryptionKeyOrExit();

    expect(exitSpy).toHaveBeenCalledWith(1);
  });

  it('exits when NODE_ENV is production and ENCRYPTION_KEY is not 32 bytes after base64 decode', () => {
    process.env.NODE_ENV = 'production';
    process.env.ENCRYPTION_KEY = Buffer.from('short').toString('base64');

    assertProductionEncryptionKeyOrExit();

    expect(exitSpy).toHaveBeenCalledWith(1);
  });

  it('does not exit when NODE_ENV is production and ENCRYPTION_KEY is valid', () => {
    process.env.NODE_ENV = 'production';
    process.env.ENCRYPTION_KEY = Buffer.from(Array.from({ length: 32 }, (_, i) => i)).toString('base64');

    assertProductionEncryptionKeyOrExit();

    expect(exitSpy).not.toHaveBeenCalled();
  });
});

describe('createAes256GcmTransformer (AES-256-GCM)', () => {
  const ORIGINAL_ENV = process.env;

  beforeEach(() => {
    jest.resetModules();
    process.env = { ...ORIGINAL_ENV };
    delete process.env.ENCRYPTION_KEY;
  });

  afterEach(() => {
    process.env = ORIGINAL_ENV;
  });

  it('should encrypt and decrypt (round-trip) with fallback key when ENCRYPTION_KEY is not set', () => {
    const transformer = createAes256GcmTransformer();
    const plaintext = 'super-secret-text';
    const stored = transformer.to(plaintext);

    expect(stored).toBeTruthy();
    expect(stored).not.toEqual(plaintext);
    expect(stored!.split(':')).toHaveLength(3); // iv:tag:data

    const decrypted = transformer.from(stored!);

    expect(decrypted).toEqual(plaintext);
  });

  it('should encrypt and decrypt (round-trip) with a provided ENCRYPTION_KEY', () => {
    // 32 random bytes in base64
    process.env.ENCRYPTION_KEY = Buffer.from(Array.from({ length: 32 }, (_, i) => i + 1)).toString('base64');
    const transformer = createAes256GcmTransformer();
    const plaintext = 'another-secret';
    const stored = transformer.to(plaintext);

    expect(stored).toBeTruthy();
    expect(stored).not.toEqual(plaintext);

    const decrypted = transformer.from(stored!);

    expect(decrypted).toEqual(plaintext);
  });

  it('should pass through legacy/plain values (no iv:tag:data format)', () => {
    const transformer = createAes256GcmTransformer();
    const legacy = 'plain-text-without-colons';
    const decrypted = transformer.from(legacy);

    expect(decrypted).toEqual(legacy);
  });

  it('should handle empty string and null/undefined values', () => {
    const transformer = createAes256GcmTransformer();

    expect(transformer.to('')).toEqual('');
    expect(transformer.from('')).toEqual('');
    expect(transformer.to(null as unknown as string)).toBeNull();
    expect(transformer.from(null as unknown as string)).toBeNull();
    expect(transformer.to(undefined as unknown as string)).toBeUndefined();
    expect(transformer.from(undefined as unknown as string)).toBeUndefined();
  });

  it('should throw when ENCRYPTION_KEY is invalid/incorrect after base64 decoding', () => {
    process.env.ENCRYPTION_KEY = '%%%not-base64%%%';
    // Node's Buffer.from will coerce invalid base64; we assert the 32-byte length guard
    expect(() => createAes256GcmTransformer()).toThrow('ENCRYPTION_KEY must decode to 32 bytes (AES-256).');
  });

  it('should throw when ENCRYPTION_KEY is not 32 bytes after decoding', () => {
    process.env.ENCRYPTION_KEY = Buffer.from('short-key').toString('base64'); // not 32 bytes
    expect(() => createAes256GcmTransformer()).toThrow('ENCRYPTION_KEY must decode to 32 bytes (AES-256).');
  });

  it('refuses the development fallback key outside development / test (on first use)', () => {
    process.env.NODE_ENV = 'production';
    const transformer = createAes256GcmTransformer();

    expect(() => transformer.to('secret')).toThrow(/ENCRYPTION_KEY is not set/);

    delete process.env.NODE_ENV;
    delete process.env.JEST_WORKER_ID;

    expect(() => transformer.to('secret')).toThrow(/ENCRYPTION_KEY is not set/);
  });

  it('uses the development fallback key when NODE_ENV is development', () => {
    process.env.NODE_ENV = 'development';
    const transformer = createAes256GcmTransformer();
    const stored = transformer.to('secret') as string;

    expect(transformer.from(stored)).toBe('secret');
  });

  it('treats colon-separated plaintext that is not iv:tag:data as legacy and warns once', () => {
    const warnSpy = jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);

    try {
      const transformer = createAes256GcmTransformer({ label: 'entity.url' });

      expect(transformer.from('https://example.com:8080')).toBe('https://example.com:8080');
      expect(transformer.from('a:b')).toBe('a:b');
      expect(warnSpy).toHaveBeenCalledTimes(1);
      expect(warnSpy.mock.calls[0][0]).toContain('entity.url');
      expect(warnSpy.mock.calls[0][0]).not.toContain('example.com');
    } finally {
      warnSpy.mockRestore();
    }
  });

  it('throws when well-formed ciphertext fails authentication', () => {
    process.env.ENCRYPTION_KEY = Buffer.alloc(32, 0x22).toString('base64');
    const stored = createAes256GcmTransformer().to('secret') as string;

    process.env.ENCRYPTION_KEY = Buffer.alloc(32, 0x33).toString('base64');

    expect(() => createAes256GcmTransformer().from(stored)).toThrow();
  });
});

describe('createJsonAes256GcmTransformer', () => {
  const ORIGINAL_ENV = process.env;

  beforeEach(() => {
    jest.resetModules();
    process.env = { ...ORIGINAL_ENV };
    delete process.env.ENCRYPTION_KEY;
  });

  afterEach(() => {
    process.env = ORIGINAL_ENV;
  });

  it('should encrypt and decrypt a JSON object (round-trip)', () => {
    const transformer = createJsonAes256GcmTransformer();
    const obj = { region: 'fsn1', serverType: 'cx11', service: 'agenstra-controller' };
    const stored = transformer.to(obj);

    expect(stored).toBeTruthy();
    expect(typeof stored).toBe('string');
    expect(stored).not.toContain('fsn1');

    const decrypted = transformer.from(stored!);

    expect(decrypted).toEqual(obj);
  });

  it('should return {} for null/undefined stored value', () => {
    const transformer = createJsonAes256GcmTransformer();

    expect(transformer.from(null)).toEqual({});
    expect(transformer.from(undefined)).toEqual({});
  });

  it('throws (instead of returning {}) when ciphertext cannot be authenticated', () => {
    const errorSpy = jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);

    try {
      process.env.ENCRYPTION_KEY = Buffer.alloc(32, 0x22).toString('base64');
      const writer = createJsonAes256GcmTransformer({ label: 'customer.erpData' });
      const stored = writer.to({ erpId: 'ERP-1' }) as string;

      process.env.ENCRYPTION_KEY = Buffer.alloc(32, 0x33).toString('base64');
      const reader = createJsonAes256GcmTransformer({ label: 'customer.erpData' });

      expect(() => reader.from(stored)).toThrow('customer.erpData: stored value cannot be decrypted');
      expect(errorSpy).toHaveBeenCalled();
    } finally {
      errorSpy.mockRestore();
    }
  });

  it('accepts legacy plaintext JSON and warns', () => {
    const warnSpy = jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);

    try {
      const transformer = createJsonAes256GcmTransformer();

      expect(transformer.from('{"a":"b","c":"d"}')).toEqual({ a: 'b', c: 'd' });
      expect(warnSpy).toHaveBeenCalledTimes(1);
    } finally {
      warnSpy.mockRestore();
    }
  });

  it('throws when the stored value is not JSON', () => {
    const errorSpy = jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    const warnSpy = jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);

    try {
      const transformer = createJsonAes256GcmTransformer();

      expect(() => transformer.from('not json')).toThrow('stored value is not valid JSON');
    } finally {
      errorSpy.mockRestore();
      warnSpy.mockRestore();
    }
  });

  it('should return null from to() for null/undefined input', () => {
    const transformer = createJsonAes256GcmTransformer();

    expect(transformer.to(null)).toBeNull();
    expect(transformer.to(undefined)).toBeNull();
  });
});
