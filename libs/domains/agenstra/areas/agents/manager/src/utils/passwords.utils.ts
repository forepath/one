import { randomInt } from 'node:crypto';

import { GENERATED_PASSWORD_LENGTH } from '../constants/agent-creation.constants';

const CHARACTERS = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';

/** Only letters and digits, so that no shell, address or file needs to escape it. */
export function generatePassword(): string {
  // randomInt draws uniformly. `byte % 62` would favour the first characters.
  return Array.from({ length: GENERATED_PASSWORD_LENGTH }, () => CHARACTERS[randomInt(CHARACTERS.length)]).join('');
}
