import axios from 'axios';

import { dsRecordOfKey } from './dnssec-key.utils';
import { parseRegistrarPrice, RegistrarQueue, requestRegistrar, splitPhone } from './domain-registrar.http';

describe('requests to registrars', () => {
  afterEach(() => jest.restoreAllMocks());

  it.each([
    ['ECONNREFUSED', 'not_sent'],
    ['ENOTFOUND', 'not_sent'],
    ['ECONNABORTED', 'unknown'],
    ['ECONNRESET', 'unknown'],
  ])('tells whether a request with %s may have been executed', async (code, outcome) => {
    jest.spyOn(axios, 'request').mockRejectedValue(Object.assign(new Error('secret in the message'), { code }));

    const error = await requestRegistrar('X', { url: 'https://x.example' }).catch((e) => e);

    expect(error).toMatchObject({ outcome, code: 'unreachable' });
    expect(error.message).not.toContain('secret');
  });

  it.each([
    [429, 'not_sent', 'rate_limited'],
    [502, 'unknown', 'unreachable'],
  ])('maps status %d', async (status, outcome, code) => {
    jest.spyOn(axios, 'request').mockResolvedValue({ status, data: {}, headers: {} });
    await expect(requestRegistrar('X', {})).rejects.toMatchObject({ outcome, code });
  });

  it('runs calls of one key one after the other, also after a failure', async () => {
    const queue = new RegistrarQueue();
    const log: string[] = [];
    const task =
      (name: string, fail = false) =>
      async () => {
        log.push(`${name} start`);
        await new Promise((resolve) => setTimeout(resolve, 2));
        log.push(`${name} end`);

        if (fail) throw new Error(name);
      };
    const results = await Promise.allSettled([queue.run('a', task('1', true)), queue.run('a', task('2'))]);

    expect(log).toEqual(['1 start', '1 end', '2 start', '2 end']);
    expect(results.map(({ status }) => status)).toEqual(['rejected', 'fulfilled']);
  });

  it('reads prices and phone numbers', () => {
    expect(['$1,012.50', '--', 7, undefined, '0.00'].map(parseRegistrarPrice)).toEqual([1012.5, null, 7, null, 0]);
    expect(splitPhone('+4930123456')).toEqual({ countryCode: '49', number: '30123456' });
    expect(splitPhone('+12025550123')).toEqual({ countryCode: '1', number: '2025550123' });
    expect(splitPhone('+35312345678')).toEqual({ countryCode: '353', number: '12345678' });
  });

  // The key of the DNS root (KSK-2017) and its published DS record.
  it('calculates the DS record of a key', () => {
    const key =
      'AwEAAaz/tAm8yTn4Mfeh5eyI96WSVexTBAvkMgJzkKTOiW1vkIbzxeF3+/4RgWOq7HrxRixHlFlExOLAJr5emLvN7SWXgnLh4+B5xQlNVz8Og8kv' +
      'ArMtNROxVQuCaSnIDdD5LKyWbRd2n9WGe2R8PzgCmr3EgVLrjyBxWezF0jLHwVN8efS3rCj/EWgvIWgb9tarpVUDK/b58Da+sqqls3eNbuv7pr+e' +
      'oZG+SrDK6nWeL3c6H5Apxz7LjVc1uTIdsIXxuOLYA4/ilBmSVIzuDWfdRUfhHdY6+cn8HFRm+2hM8AnXGXws9555KrUB5qihylGa8subX2Nn6UwN' +
      'R1AkUTV74bU=';

    expect(dsRecordOfKey('', 8, key)).toEqual({
      keyTag: 20326,
      algorithm: 8,
      digestType: 2,
      digest: 'E06D44B80B8F1D39A95C0B0D7C65D08458E880409BBC683457104237C7F8EC8D',
      publicKey: key,
    });
  });
});
