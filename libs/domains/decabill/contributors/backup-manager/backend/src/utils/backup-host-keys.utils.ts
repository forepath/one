import { createHash } from 'node:crypto';

import { HOST_KEY } from '../constants/backup-host-keys.constants';

import { failTargetField } from './backup-errors.utils';

export function parseHostKeys(value: string): string[] {
  return value
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => HOST_KEY.test(line))
    .slice(0, 10);
}

/** An entry that is no host key is refused: dropping it would pin whatever key the server shows first. */
export function pinnedHostKeys(input: readonly string[] = []): string[] {
  const lines = input
    .flatMap((entry) => entry.split('\n'))
    .map((line) => line.trim().split(/\s+/).slice(0, 2).join(' '))
    .filter(Boolean);
  const keys = [...new Set(lines)];

  if (keys.length > 10 || parseHostKeys(keys.join('\n')).length !== keys.length) {
    failTargetField('hostKeys', 'hostKeys must be lines with the type and the key, for example "ssh-ed25519 AAAA..."');
  }

  return keys;
}

export function hostKeyFingerprints(hostKeys: readonly string[] | undefined): string[] {
  return (hostKeys ?? []).map((line) => {
    const [type, key] = line.split(' ');
    const digest = createHash('sha256')
      .update(Buffer.from(key ?? '', 'base64'))
      .digest('base64')
      .replace(/=+$/, '');

    return `${type} SHA256:${digest}`;
  });
}
