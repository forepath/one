import { createHash } from 'node:crypto';

/** Fingerprint of the files of a stack. Compare it with the one of `OwnedStackInfo`. */
export function ownedStackHash(composeYaml: string, env: string | null | undefined): string {
  return createHash('sha256')
    .update(JSON.stringify([composeYaml, env ?? '']))
    .digest('hex');
}
