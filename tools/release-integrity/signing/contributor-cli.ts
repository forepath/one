/**
 * Packages of contributors for other installations (see `tools/release-integrity/README.md`, "Contributor packages"):
 *
 *   create        --from <built library> --description <json file> --version <v> --out <folder>
 *                 [--console <built console library>]
 *   sign          --package <folder>   (private key from CONTRIBUTOR_SIGNING_KEY)
 *   verify        --package <folder> [--trust-key <pem file>]…
 *   generate-key  --private-key-out <file>
 *
 * Run through Nx: `npx nx run release-integrity:contributor-package -- <command> …`.
 */
import { writeFileSync } from 'node:fs';
import { parseArgs } from 'node:util';

import {
  CONTRIBUTOR_SIGNING_KEY_SECRET,
  CONTRIBUTOR_SIGNING_KEYS,
  CONTRIBUTOR_SIGNING_KEYS_SOURCE,
} from '@forepath/shared/shared/util-release-keys';
import { checkContributorPackage, generateReleaseKeyPair } from '@forepath/shared/shared/util-release-signing';

import { packContributor, signContributor } from './contributor-package';
import { readPemFiles } from './release-manifest';

function required(value: string | undefined, option: string): string {
  if (!value) throw new Error(`--${option} is required`);

  return value;
}

async function verify(folder: string, keyFiles: readonly string[]): Promise<void> {
  const keys = [...CONTRIBUTOR_SIGNING_KEYS, ...readPemFiles([...keyFiles])];
  const { status, manifest, checksum, keyId, reason } = await checkContributorPackage(folder, keys);

  if (status !== 'signed') throw new Error(`NOT VERIFIED: ${reason} (checksum ${checksum})`);

  console.log(`verified: ${manifest?.package} ${manifest?.version}, key ${keyId}, checksum ${checksum}`);
}

function generateKey(target: string): void {
  const pair = generateReleaseKeyPair();

  // `wx` never overwrites a key
  writeFileSync(target, pair.privateKeyPem, { mode: 0o600, flag: 'wx' });
  console.log(`key id ${pair.keyId}\n\n${pair.publicKeyPem}`);
  console.log(
    `add the public key to CONTRIBUTOR_SIGNING_KEYS in ${CONTRIBUTOR_SIGNING_KEYS_SOURCE};\n` +
      `private key written to ${target} (0600): store it as the CI secret ${CONTRIBUTOR_SIGNING_KEY_SECRET}, then delete the file`,
  );
}

async function main(): Promise<void> {
  const [command, ...args] = process.argv.slice(2).filter((argument) => argument !== '--');
  const { values } = parseArgs({
    args,
    options: {
      from: { type: 'string' },
      console: { type: 'string' },
      description: { type: 'string' },
      version: { type: 'string' },
      out: { type: 'string' },
      package: { type: 'string' },
      'trust-key': { type: 'string', multiple: true, default: [] },
      'private-key-out': { type: 'string' },
    },
  });

  switch (command) {
    case 'create':
      return await packContributor({
        from: required(values.from, 'from'),
        console: values.console,
        description: required(values.description, 'description'),
        version: required(values.version, 'version'),
        out: required(values.out, 'out'),
      });

    case 'sign': {
      const folder = required(values.package, 'package');

      console.log(`signed with key ${signContributor(folder, process.env[CONTRIBUTOR_SIGNING_KEY_SECRET])}`);

      return;
    }

    case 'verify':
      return await verify(required(values.package, 'package'), values['trust-key']);
    case 'generate-key':
      return generateKey(required(values['private-key-out'], 'private-key-out'));
    default:
      throw new Error('usage: create | sign | verify | generate-key (see tools/release-integrity/README.md)');
  }
}

main().catch((error: Error) => {
  console.error(`contributor-package: ${error.message}`);
  process.exit(1);
});
