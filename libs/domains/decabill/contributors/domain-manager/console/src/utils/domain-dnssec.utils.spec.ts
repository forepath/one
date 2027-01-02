import { EMPTY_DS_FORM } from '../constants/domain-manager.constants';

import { parseDsRecord } from './domain-dnssec.utils';

describe('parseDsRecord', () => {
  const digest = 'ab'.repeat(32);

  it('needs a key tag and a digest', () => {
    expect(parseDsRecord(EMPTY_DS_FORM)).toBeNull();
    expect(parseDsRecord({ ...EMPTY_DS_FORM, keyTag: '1', digest: 'zz' })).toBeNull();
    expect(parseDsRecord({ ...EMPTY_DS_FORM, keyTag: '1.5', digest })).toBeNull();
    expect(parseDsRecord({ ...EMPTY_DS_FORM, keyTag: '1', digest })).toEqual({
      keyTag: 1,
      algorithm: 13,
      digestType: 2,
      digest,
    });
  });

  it('takes a public key with line breaks, but no other characters', () => {
    const form = { ...EMPTY_DS_FORM, keyTag: '1', digest };

    expect(parseDsRecord({ ...form, publicKey: 'AAEC\nAw==' })?.publicKey).toBe('AAECAw==');
    expect(parseDsRecord({ ...form, publicKey: '<key>' })).toBeNull();
  });
});
