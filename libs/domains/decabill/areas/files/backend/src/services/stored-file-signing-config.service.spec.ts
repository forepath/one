import { Logger } from '@nestjs/common';

import { FILES_SETTINGS } from '../constants/files.settings';

import { StoredFileSigningConfigService } from './stored-file-signing-config.service';

describe('StoredFileSigningConfigService', () => {
  const env = { ...process.env };
  const warn = jest.spyOn(Logger.prototype, 'warn').mockImplementation();
  const service = new StoredFileSigningConfigService(FILES_SETTINGS.values);

  beforeEach(() => {
    warn.mockClear();
    process.env = { ...env };
    delete process.env.BILLING_FILE_SIGNING_KEYS;
    delete process.env.BILLING_FILE_SIGNING_SECRET;
  });

  afterAll(() => {
    process.env = env;
    warn.mockRestore();
  });

  it('only warns outside production when no key is set', () => {
    process.env.NODE_ENV = 'development';

    expect(() => service.onModuleInit()).not.toThrow();
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('file signatures will not be created'));
  });

  it('refuses to start in production without a key', () => {
    process.env.NODE_ENV = 'production';

    expect(() => service.onModuleInit()).toThrow(
      'BILLING_FILE_SIGNING_KEYS or BILLING_FILE_SIGNING_SECRET is required in production',
    );
  });

  it.each([
    ['BILLING_FILE_SIGNING_KEYS', 'k1:0123456789abcdef'],
    ['BILLING_FILE_SIGNING_SECRET', 'short'],
  ])('starts in production with %s', (name, value) => {
    process.env.NODE_ENV = 'production';
    process.env[name] = value;

    expect(() => service.onModuleInit()).not.toThrow();
    expect(warn).not.toHaveBeenCalled();
  });

  it('signs with the first key of the ring and finds every key by its id', () => {
    process.env.BILLING_FILE_SIGNING_KEYS = ' new:0123456789abcdef , old:fedcba9876543210 ';
    process.env.BILLING_FILE_SIGNING_SECRET = ' legacy ';

    expect(service.findCurrentKey()).toEqual({ kid: 'new', secret: '0123456789abcdef' });
    expect(service.findKeyById('old')).toEqual({ kid: 'old', secret: 'fedcba9876543210' });
    expect(service.findKeyById('other')).toBeNull();
    expect(service.findSecret()).toBe('0123456789abcdef');
    expect(service.findLegacySecret()).toBe('legacy');
  });

  it('keeps colons in a secret and skips invalid entries', () => {
    process.env.BILLING_FILE_SIGNING_KEYS = 'bad id:0123456789abcdef,short:abc,:0123456789abcdef,ok:0123456789:abcdef';

    expect(service.findCurrentKey()).toEqual({ kid: 'ok', secret: '0123456789:abcdef' });
    expect(warn).toHaveBeenCalledTimes(3);
  });

  it('uses the single secret without a key ring', () => {
    process.env.BILLING_FILE_SIGNING_SECRET = 'legacy';

    expect(service.findCurrentKey()).toBeNull();
    expect(service.findSecret()).toBe('legacy');
  });

  it('treats an empty secret as not set and reads the values at every call', () => {
    process.env.BILLING_FILE_SIGNING_SECRET = '   ';
    expect(service.findSecret()).toBeNull();

    process.env.BILLING_FILE_SIGNING_SECRET = 'later';
    expect(service.findSecret()).toBe('later');
  });
});
