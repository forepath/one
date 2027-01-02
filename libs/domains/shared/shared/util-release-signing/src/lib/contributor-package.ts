import { createHash } from 'node:crypto';
import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';

import { z } from 'zod';

import { canonicalJson } from './canonical-json';
import {
  CONSOLE_PART_LANGUAGE,
  CONTRIBUTOR_MANIFEST_FILE,
  CONTRIBUTOR_MANIFEST_SCHEMA_VERSION,
  CONTRIBUTOR_SIGNATURE_FILE,
} from './constants/contributor-package.constants';
import { sha256File } from './file-digest';
import { productReleaseVersionSchema, type ReleaseFile, releaseFileSchema } from './product-manifest';
import { type ReleaseSignature, signManifest, verifyManifestSignature } from './signature';

const text = (max: number) => z.string().trim().min(1).max(max);
const MANIFEST_FILES: ReadonlySet<string> = new Set([CONTRIBUTOR_MANIFEST_FILE, CONTRIBUTOR_SIGNATURE_FILE]);

/** What the author writes. Files and version are added when the package is built. */
export const contributorDescriptionSchema = z
  .object({
    key: z.string().regex(/^[a-z][a-z0-9-]{0,63}$/, 'invalid key'),
    displayName: text(100),
    publisher: text(100).optional(),
    /** Version of the host API per application, for example `{ "decabill": 1 }`. */
    hostApi: z.record(z.string().regex(/^[a-z][a-z0-9-]{0,31}$/), z.number().int().min(1)),
    /** Addresses that everybody can call without signing in, for example `GET contributor/addon/acme/status`. */
    publicRoutes: z.array(text(300)).max(200).default([]),
  })
  .strict();
export type ContributorDescription = z.infer<typeof contributorDescriptionSchema>;

/** What the console has to know before it loads the console part. */
export const consolePartSchema = z
  .object({
    /** Major and minor version of Angular that it was built with. */
    angular: z.string().regex(/^\d+\.\d+$/),
    languages: z
      .array(z.string().regex(/^[a-z]{2,3}(-[A-Z]{2})?$/))
      .min(1)
      .max(50)
      .refine((languages) => languages.includes(CONSOLE_PART_LANGUAGE), 'English is missing'),
  })
  .strict();
export type ConsolePart = z.infer<typeof consolePartSchema>;

export const contributorManifestSchema = contributorDescriptionSchema.extend({
  schemaVersion: z.literal(CONTRIBUTOR_MANIFEST_SCHEMA_VERSION),
  /** npm name of the package. */
  package: text(214),
  version: productReleaseVersionSchema,
  /** Only packages that add something to the console have it. */
  console: consolePartSchema.optional(),
  files: z.array(releaseFileSchema).min(1).max(20_000),
});
export type ContributorManifest = z.infer<typeof contributorManifestSchema>;

/**
 * `signed`: by a trusted key, and every file is as it was signed. `changed`: the files do not match the list, somebody
 * may have changed the package. `unknown`: signed by a key that is not trusted. `unsigned`: no signature.
 */
export type ContributorPackageStatus = 'signed' | 'unknown' | 'unsigned' | 'changed';

export interface ContributorPackageCheck {
  status: ContributorPackageStatus;
  /** What the package says about itself. Only a signed package proves it. */
  manifest: ContributorManifest | null;
  /** Checksum of exactly these files. A confirmation of an administrator is only valid for it. */
  checksum: string;
  /** Id of the key that signed it. */
  keyId?: string;
  reason?: string;
}

/** Files of a package. Links could point anywhere, so a package with links is refused. */
async function readPackageFiles(root: string): Promise<ReleaseFile[]> {
  const files: ReleaseFile[] = [];
  const walk = async (folder: string): Promise<void> => {
    for (const entry of await readdir(join(root, folder), { withFileTypes: true })) {
      const path = folder ? `${folder}/${entry.name}` : entry.name;

      // npm creates this folder for command line tools. Nothing loads code from it.
      if (entry.name === '.bin' && folder.endsWith('node_modules')) continue;

      if (entry.isDirectory()) await walk(path);
      else if (!entry.isFile()) throw new Error(`the package contains "${path}", which is not a normal file`);
      else if (!MANIFEST_FILES.has(path)) files.push({ path, ...(await sha256File(join(root, path))) });
    }
  };

  await walk('');

  return files.sort((a, b) => (a.path < b.path ? -1 : 1));
}

/** Stands for exactly these files. */
export function contributorChecksum(files: readonly ReleaseFile[]): string {
  return createHash('sha256').update(canonicalJson(files)).digest('hex');
}

async function readJson(path: string): Promise<unknown> {
  try {
    return JSON.parse(await readFile(path, 'utf8'));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return undefined;

    throw error;
  }
}

/** Dependencies that npm would fetch from elsewhere. The signature says nothing about them, so there must be none. */
async function missingDependency(root: string, files: readonly ReleaseFile[]): Promise<string | undefined> {
  const { dependencies = {} } = (await readJson(join(root, 'package.json'))) as {
    dependencies?: Record<string, string>;
  };

  return Object.keys(dependencies).find(
    (name) => !files.some(({ path }) => path === `node_modules/${name}/package.json`),
  );
}

/** Builds the list for a finished package folder. */
export async function createContributorManifest(
  root: string,
  description: z.input<typeof contributorDescriptionSchema>,
  consolePart?: ConsolePart,
): Promise<ContributorManifest> {
  const files = await readPackageFiles(root);
  const { name, version } = (await readJson(join(root, 'package.json'))) as { name?: string; version?: string };
  const missing = await missingDependency(root, files);

  if (missing) throw new Error(`the package has to contain its dependency "${missing}"`);

  return contributorManifestSchema.parse({
    ...contributorDescriptionSchema.parse(description),
    schemaVersion: CONTRIBUTOR_MANIFEST_SCHEMA_VERSION,
    package: name,
    version,
    console: consolePart,
    files,
  });
}

/** The bytes that are stored in the package and signed. */
export function contributorManifestBytes(manifest: ContributorManifest): Buffer {
  return Buffer.from(canonicalJson(manifest), 'utf8');
}

export function signContributorManifest(manifest: ContributorManifest, privateKeyPem: string): ReleaseSignature {
  return signManifest(contributorManifestBytes(manifest), privateKeyPem);
}

function firstDifference(signed: readonly ReleaseFile[], actual: readonly ReleaseFile[]): string | null {
  const expected = new Map(signed.map((file) => [file.path, file]));

  for (const { path, sha256, size } of actual) {
    const file = expected.get(path);

    if (!file) return `the file "${path}" was added`;

    if (file.sha256 !== sha256 || file.size !== size) return `the file "${path}" was changed`;

    expected.delete(path);
  }

  const [missing] = expected.keys();

  return missing === undefined ? null : `the file "${missing}" is missing`;
}

/** Checks an installed package before any of its code runs. */
export async function checkContributorPackage(
  root: string,
  trustedKeysPem: readonly string[],
): Promise<ContributorPackageCheck> {
  const files = await readPackageFiles(root);
  const checksum = contributorChecksum(files);
  let bytes: Buffer;
  let manifest: ContributorManifest;
  let signature: unknown;

  try {
    bytes = await readFile(join(root, CONTRIBUTOR_MANIFEST_FILE));
    manifest = contributorManifestSchema.parse(JSON.parse(bytes.toString('utf8')));
    signature = await readJson(join(root, CONTRIBUTOR_SIGNATURE_FILE));
  } catch {
    return { status: 'unsigned', manifest: null, checksum, reason: 'the package has no valid description' };
  }

  const difference = firstDifference(manifest.files, files);

  if (difference) return { status: 'changed', manifest, checksum, reason: difference };

  if (!signature) return { status: 'unsigned', manifest, checksum, reason: 'the package has no signature' };

  const check = verifyManifestSignature(bytes, signature, trustedKeysPem);

  if ('reason' in check) return { status: 'unknown', manifest, checksum, reason: check.reason };

  const missing = await missingDependency(root, files);

  return missing
    ? { status: 'changed', manifest, checksum, reason: `it loads "${missing}", which is not part of the package` }
    : { status: 'signed', manifest, checksum, keyId: check.keyId };
}
