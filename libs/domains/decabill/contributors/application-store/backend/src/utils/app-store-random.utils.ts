import { randomInt } from 'node:crypto';

import type { RandomStringSource } from '@forepath/decabill/shared/util-app-store';

const CHARSETS: Record<Parameters<RandomStringSource>[1], string> = {
  alnum: 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789',
  hex: '0123456789abcdef',
  base64url: 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_',
  safe: 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_.~+=@%',
};

/** Cryptographically random strings (uniform: `randomInt`, no modulo bias). */
export const secureRandomString: RandomStringSource = (length, charset) => {
  const alphabet = CHARSETS[charset];
  let value = '';

  for (let index = 0; index < length; index += 1) value += alphabet[randomInt(alphabet.length)];

  return value;
};
