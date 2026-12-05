import {
  cpSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
} from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const workspaceRoot = join(dirname(fileURLToPath(import.meta.url)), '../..');
const sourceRoot = join(workspaceRoot, 'node_modules/monaco-editor');
const stagingRoot = join(workspaceRoot, '.cache/monaco-editor');
const lockDir = join(workspaceRoot, '.cache/.monaco-staging.lock');
const sentinelSource = join(
  sourceRoot,
  'esm/vs/base/browser/ui/actionbar/actionViewItems.js',
);
const sentinelStaging = join(
  stagingRoot,
  'esm/vs/base/browser/ui/actionbar/actionViewItems.js',
);

function readVersion(root) {
  try {
    return JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')).version;
  } catch {
    return undefined;
  }
}

const sourceVersion = readVersion(sourceRoot);

/**
 * Name@version list of the packages nested under the package's own node_modules (e.g. dompurify, marked). They change
 * without a monaco-editor version bump when root `overrides` dedupe or pin them, and they ship as browser assets.
 */
function nestedDependencySignature(root) {
  const nested = join(root, 'node_modules');

  if (!existsSync(nested)) {
    return '';
  }

  return readdirSync(nested)
    .flatMap((name) =>
      name.startsWith('@')
        ? readdirSync(join(nested, name)).map((child) => `${name}/${child}`)
        : [name],
    )
    .map((name) => `${name}@${readVersion(join(nested, name)) ?? '?'}`)
    .sort()
    .join(',');
}

// Staged copy is current when its sentinel exists and its version and nested dependencies match node_modules.
function isStaged() {
  return (
    existsSync(sentinelStaging) &&
    readVersion(stagingRoot) === sourceVersion &&
    nestedDependencySignature(stagingRoot) ===
      nestedDependencySignature(sourceRoot)
  );
}

function sleep(ms) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    // Busy wait — short-lived staging lock only.
  }
}

function releaseLock() {
  rmSync(lockDir, { recursive: true, force: true });
}

function exitWithCode(code, message) {
  if (message) {
    if (code === 0) {
      console.log(message);
    } else {
      console.error(message);
    }
  }

  releaseLock();
  process.exit(code);
}

if (!existsSync(sentinelSource)) {
  console.error(
    `Monaco editor is not installed or incomplete: ${sentinelSource}`,
  );
  process.exit(1);
}

if (isStaged()) {
  console.log(`Monaco editor already staged at ${stagingRoot}`);
  process.exit(0);
}

mkdirSync(dirname(lockDir), { recursive: true });

let locked = false;
for (let attempt = 0; attempt < 120; attempt++) {
  if (isStaged()) {
    console.log(`Monaco editor already staged at ${stagingRoot}`);
    process.exit(0);
  }

  try {
    mkdirSync(lockDir);
    locked = true;
    break;
  } catch (error) {
    if (error.code !== 'EEXIST') {
      throw error;
    }

    sleep(500);
  }
}

if (!locked) {
  console.error('Timed out waiting for monaco-editor staging lock');
  process.exit(1);
}

try {
  if (isStaged()) {
    exitWithCode(0, `Monaco editor already staged at ${stagingRoot}`);
  }

  const stagingTmp = `${stagingRoot}.tmp-${process.pid}`;
  rmSync(stagingTmp, { recursive: true, force: true });
  mkdirSync(dirname(stagingRoot), { recursive: true });
  cpSync(sourceRoot, stagingTmp, { recursive: true, dereference: true });

  const stagedSentinel = join(
    stagingTmp,
    'esm/vs/base/browser/ui/actionbar/actionViewItems.js',
  );
  if (!existsSync(stagedSentinel)) {
    rmSync(stagingTmp, { recursive: true, force: true });
    exitWithCode(1, `Monaco editor staging failed: ${sentinelStaging}`);
  }

  rmSync(stagingRoot, { recursive: true, force: true });
  renameSync(stagingTmp, stagingRoot);
  exitWithCode(0, `Staged monaco-editor to ${stagingRoot}`);
} catch (error) {
  releaseLock();
  throw error;
}
