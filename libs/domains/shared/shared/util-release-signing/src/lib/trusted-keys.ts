import { releaseKeyId } from './signature';

/** The PEM public keys contained in a string (keys concatenated in an environment variable or a file). */
export function splitPublicKeyPems(value: string): string[] {
  return extractPemBlocks(value, '-----BEGIN PUBLIC KEY-----', '-----END PUBLIC KEY-----');
}

export interface TrustedReleaseKeysOptions {
  /** The product's compiled-in public keys (PEM). */
  compiled: readonly string[];
  /** Environment variable with extra public keys for development and tests; ignored when `NODE_ENV=production`. */
  devKeysEnv?: string;
  env?: NodeJS.ProcessEnv;
}

/**
 * The keys a release document may be signed with: the compiled-in keys, plus development keys from `devKeysEnv` when
 * `NODE_ENV` isn't `production`. Malformed keys fail loudly here instead of silently never verifying.
 */
export function resolveTrustedReleaseKeys({
  compiled,
  devKeysEnv,
  env = process.env,
}: TrustedReleaseKeysOptions): string[] {
  const dev = devKeysEnv && env['NODE_ENV'] !== 'production' ? splitPublicKeyPems(env[devKeysEnv] ?? '') : [];
  const keys = [...compiled, ...dev];

  keys.forEach((k) => releaseKeyId(k));

  return keys;
}

/**
 * PEM blocks between `begin` and `end` markers, scanned with `indexOf` (linear; a lazy `[\s\S]+?` regex backtracks
 * quadratically on input with many unterminated begin markers).
 */
function extractPemBlocks(value: string, begin: string, end: string): string[] {
  const blocks: string[] = [];
  let from = 0;

  while (from < value.length) {
    const start = value.indexOf(begin, from);

    if (start < 0) {
      break;
    }

    const stop = value.indexOf(end, start + begin.length + 1);

    if (stop < 0) {
      break;
    }

    blocks.push(value.slice(start, stop + end.length));
    from = stop + end.length;
  }

  return blocks;
}
