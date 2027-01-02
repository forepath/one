import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { HOST_LIBRARY_NAME, SHARED_BACKEND_PACKAGES } from '@forepath/shared/shared/util-contributor-contract';
import { CONTRIBUTOR_SIGNING_KEY_SECRET } from '@forepath/shared/shared/util-release-keys';
import {
  CONTRIBUTOR_MANIFEST_FILE,
  CONTRIBUTOR_SIGNATURE_FILE,
  contributorManifestBytes,
  contributorManifestSchema,
  createContributorManifest,
  signContributorManifest,
} from '@forepath/shared/shared/util-release-signing';
import { build } from 'esbuild';

import { packConsolePart } from './console-part';

export interface PackContributorOptions {
  /** Folder of the built library, for example `dist/libs/domains/decabill/contributors/acme/backend`. */
  from: string;
  /** Folder of the built console library, if the contributor has one. */
  console?: string;
  /** JSON file with key, name, publisher, host API and open addresses. */
  description: string;
  /** Empty or new folder for the package. */
  out: string;
  version: string;
}

/** What the application gives to packages instead of letting them bring a copy. */
function isFromApplication(name: string): boolean {
  return (
    HOST_LIBRARY_NAME.test(name) ||
    SHARED_BACKEND_PACKAGES.some((entry) =>
      entry.endsWith('/') ? name.startsWith(entry) : name === entry || name.startsWith(`${entry}/`),
    )
  );
}

/**
 * Turns a built library into a package for other installations. Everything it needs from npm goes into its own file, so
 * the signature covers all code that runs.
 */
export async function packContributor(options: PackContributorOptions): Promise<void> {
  const { from, console: consoleLibrary, description, out, version } = options;

  if (existsSync(out)) throw new Error(`${out} exists already`);

  const { name, license, main } = JSON.parse(readFileSync(join(from, 'package.json'), 'utf8')) as Record<
    'name' | 'license' | 'main',
    string
  >;

  mkdirSync(out, { recursive: true });
  await build({
    entryPoints: [join(from, main)],
    outfile: join(out, 'index.js'),
    bundle: true,
    platform: 'node',
    target: 'node22',
    format: 'cjs',
    // Migrations and jobs are stored under the names of their classes
    keepNames: true,
    logLevel: 'error',
    plugins: [
      {
        name: 'from-application',
        setup: ({ onResolve }) =>
          onResolve({ filter: /^[^./]/ }, ({ path }) =>
            isFromApplication(path) ? { path, external: true } : undefined,
          ),
      },
    ],
  });
  writeFileSync(
    join(out, 'package.json'),
    `${JSON.stringify({ name, version, license, type: 'commonjs', main: 'index.js' }, null, 2)}\n`,
  );

  for (const file of ['LICENSE', 'README.md']) {
    if (existsSync(join(from, file))) writeFileSync(join(out, file), readFileSync(join(from, file)));
  }

  const consolePart = consoleLibrary ? await packConsolePart({ from: consoleLibrary, out }) : undefined;
  const manifest = await createContributorManifest(out, JSON.parse(readFileSync(description, 'utf8')), consolePart);

  writeFileSync(join(out, CONTRIBUTOR_MANIFEST_FILE), contributorManifestBytes(manifest));
}

/** Signs the list that `packContributor` has written. Returns the id of the key. */
export function signContributor(folder: string, privateKeyPem: string | undefined): string {
  if (!privateKeyPem) throw new Error(`signing needs the private key in ${CONTRIBUTOR_SIGNING_KEY_SECRET}`);

  const manifest = contributorManifestSchema.parse(
    JSON.parse(readFileSync(join(folder, CONTRIBUTOR_MANIFEST_FILE), 'utf8')),
  );
  const signature = signContributorManifest(manifest, privateKeyPem);

  writeFileSync(join(folder, CONTRIBUTOR_SIGNATURE_FILE), `${JSON.stringify(signature)}\n`);

  return signature.keyId;
}
