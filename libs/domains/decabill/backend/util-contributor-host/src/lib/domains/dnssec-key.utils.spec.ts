import { dsRecordOfKey } from './dnssec-key.utils';

describe('dsRecordOfKey', () => {
  // Example of RFC 4509, section 2.3, with its flags (256) replaced by those of a key-signing key.
  const publicKey =
    'AQOeiiR0GOMYkDshWoSKz9XzfwJr1AYtsmx3TGkJaNXVbfi/2pHm822aJ5iI9BMzNXxeYCmZDRD99WYwYqUSdjMmmAphXdvxegXd/M5+X7OrzKBaMbCVdFLUUh6DhweJBjEVv5f2wwjM9XzcnOf+EPbtG9DMBmADjFDc2w/rljwvFw==';

  it('identifies the key with its tag and digest', () => {
    const record = dsRecordOfKey('dskey.example.com', 5, publicKey);

    // Flags 257 instead of 256 raise the tag of the example (60485) by one.
    expect(record).toMatchObject({ keyTag: 60486, algorithm: 5, digestType: 2, publicKey });
    expect(record.digest).toMatch(/^[0-9A-F]{64}$/);
  });

  it('ignores upper case, a final dot and line breaks in the key', () => {
    expect(dsRecordOfKey('DSKEY.example.com.', 5, publicKey.replace('MY', 'MY\n'))).toEqual(
      dsRecordOfKey('dskey.example.com', 5, publicKey),
    );
  });
});
