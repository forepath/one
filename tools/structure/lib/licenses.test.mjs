import assert from 'node:assert/strict';
import {
  cpSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  writeFileSync,
} from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const {
  checkLicense,
  checkReadme,
  updateLicense,
  updateReadme,
} = require('./licenses.cjs');
const TEXTS = join(dirname(fileURLToPath(import.meta.url)), '../licenses');
const ROOT = 'apps/decabill/shop';

function createWorkspace(project, packageFile) {
  const workspace = mkdtempSync(join(tmpdir(), 'licenses-'));

  mkdirSync(join(workspace, ROOT), { recursive: true });
  cpSync(TEXTS, join(workspace, 'tools/structure/licenses'), {
    recursive: true,
  });
  writeFileSync(join(workspace, ROOT, 'project.json'), JSON.stringify(project));
  writeFileSync(
    join(workspace, 'README.md'),
    '# Shop\n\n<!-- licenses:start -->\n<!-- licenses:end -->\n\nEnd\n',
  );

  if (packageFile)
    writeFileSync(
      join(workspace, ROOT, 'package.json'),
      JSON.stringify(packageFile),
    );

  return {
    workspace,
    read: (file) => readFileSync(join(workspace, file), 'utf8'),
  };
}

const messages = (problems) =>
  problems.map(({ file, message }) => `${file} ${message}`).join('\n');

test('every project needs exactly one license that exists', () => {
  for (const tags of [
    undefined,
    ['type:app'],
    ['license:mit'],
    ['license:agpl', 'license:busl'],
  ]) {
    assert.match(
      messages(checkLicense(createWorkspace({ tags }).workspace, ROOT)),
      /exactly one of the tags/,
    );
  }
});

test('file, tag and package file have to agree, and the update corrects them', () => {
  const { workspace, read } = createWorkspace(
    { tags: ['license:busl'] },
    { name: 'shop', version: '1.0.0', license: 'MIT' },
  );
  const found = messages(checkLicense(workspace, ROOT));

  assert.match(
    found,
    /LICENSE Has to be the same text as .*BUSL-1\.1-Decabill\.txt/,
  );
  assert.match(found, /package\.json "license" has to be "BUSL-1\.1"/);

  updateLicense(workspace, ROOT);

  assert.deepEqual(checkLicense(workspace, ROOT), []);
  assert.deepEqual(Object.keys(JSON.parse(read(`${ROOT}/package.json`))), [
    'name',
    'version',
    'license',
  ]);
  assert.match(read(`${ROOT}/LICENSE`), /Licensed Work: +Decabill/);
});

test('a build may not forget the license', () => {
  const build = (assets) => ({
    tags: ['license:agpl'],
    targets: { build: { executor: '@nx/js:tsc', options: { assets } } },
  });
  const check = (assets) => {
    const { workspace } = createWorkspace(build(assets));

    updateLicense(workspace, ROOT);

    return messages(checkLicense(workspace, ROOT));
  };

  assert.match(check([]), /has to copy the LICENSE/);
  assert.equal(check([`${ROOT}/LICENSE`]), '');
  assert.equal(check([{ glob: 'LICENSE', input: ROOT, output: '.' }]), '');
});

test('the README lists every project under its license', () => {
  const { workspace, read } = createWorkspace({
    tags: ['license:source-available'],
  });

  assert.equal(checkReadme(workspace, [ROOT]).length, 1);
  updateReadme(workspace, [ROOT]);
  assert.deepEqual(checkReadme(workspace, [ROOT]), []);
  assert.match(
    read('README.md'),
    /View only[\s\S]*apps\/decabill\/shop[\s\S]*End/,
  );
});
