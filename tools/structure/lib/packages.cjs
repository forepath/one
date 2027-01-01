const { existsSync, readFileSync } = require('node:fs');
const { join, posix } = require('node:path');

const KINDS = [
  'dependencies',
  'devDependencies',
  'optionalDependencies',
  'peerDependencies',
];
const EXACT = /^(?:npm:@?[\w./-]+@)?\d+\.\d+\.\d+(?:[-+][\w.+-]+)?$/;
/** Our own libraries always come from this repository, so their version has no meaning. */
const OWN = /^@(?:forepath|agenstra|decabill)\//;

/**
 * Ranges would let a build take a version that nobody has tried.
 *
 * @returns {import('./layout.cjs').Problem[]}
 */
function checkPackages(workspace, root) {
  const file = posix.join(root, 'package.json');

  if (!existsSync(join(workspace, file))) return [];

  const content = JSON.parse(readFileSync(join(workspace, file), 'utf8'));

  return KINDS.flatMap((kind) => Object.entries(content[kind] ?? {}))
    .filter(
      ([name, version]) =>
        !EXACT.test(version) && !(OWN.test(name) && version === '*'),
    )
    .map(([name, version]) => ({
      rule: 'exact-version',
      file,
      message: `"${name}" has to have an exact version, not "${version}".`,
    }));
}

module.exports = { checkPackages };
