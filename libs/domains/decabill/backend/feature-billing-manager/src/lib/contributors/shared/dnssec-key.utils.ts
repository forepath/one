import { createHash } from 'node:crypto';

import type { RegistrarDsRecord } from './domain-registrar.types';

const KEY_SIGNING_FLAGS = 257;
const PROTOCOL = 3;

/** The DS record (SHA-256) of a key-signing key, as defined in RFC 4034. */
export function dsRecordOfKey(zone: string, algorithm: number, publicKey: string): RegistrarDsRecord {
  const key = Buffer.from(publicKey.replace(/\s+/g, ''), 'base64');
  const rdata = Buffer.concat([
    Buffer.from([KEY_SIGNING_FLAGS >> 8, KEY_SIGNING_FLAGS & 0xff, PROTOCOL, algorithm]),
    key,
  ]);
  const owner = Buffer.concat([
    ...zone
      .toLowerCase()
      .split('.')
      .filter(Boolean)
      .map((label) => Buffer.concat([Buffer.from([label.length]), Buffer.from(label, 'ascii')])),
    Buffer.from([0]),
  ]);
  let sum = 0;

  rdata.forEach((byte, index) => (sum += index % 2 === 0 ? byte << 8 : byte));

  return {
    keyTag: (sum + ((sum >> 16) & 0xffff)) & 0xffff,
    algorithm,
    digestType: 2,
    digest: createHash('sha256').update(owner).update(rdata).digest('hex').toUpperCase(),
    publicKey: key.toString('base64'),
  };
}
