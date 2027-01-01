import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { readJson, type Tree, writeJson } from '@nx/devkit';
import { createTreeWithEmptyWorkspace } from '@nx/devkit/testing';

import { applyLicense } from './license';

const ROOT = 'apps/decabill/frontend-shop';
const WORKSPACE = join(__dirname, '../../../../..');
const copyFile = (tree: Tree, file: string): void => tree.write(file, readFileSync(join(WORKSPACE, file)));

describe('applyLicense', () => {
  let tree: Tree;

  beforeEach(() => {
    tree = createTreeWithEmptyWorkspace();
    writeJson(tree, `${ROOT}/project.json`, {
      tags: ['type:app'],
      targets: { build: { executor: '@angular/build:application', options: { assets: ['a'] } } },
    });
    writeJson(tree, `${ROOT}/package.json`, { name: 'shop', license: 'MIT' });
  });

  function addTexts(): void {
    for (const name of ['AGPL-3.0', 'BUSL-1.1-Agenstra', 'BUSL-1.1-Decabill', 'source-available']) {
      copyFile(tree, `tools/structure/licenses/${name}.txt`);
    }

    copyFile(tree, 'tools/structure/layout.json');
  }

  it('is open unless another license is chosen, and the build copies it', () => {
    addTexts();
    applyLicense(tree, ROOT);

    const project = readJson(tree, `${ROOT}/project.json`);

    expect(project.tags).toEqual(['type:app', 'license:agpl']);
    expect(project.targets.build.options.assets).toContainEqual({ glob: 'LICENSE', input: ROOT, output: '.' });
    expect(readJson(tree, `${ROOT}/package.json`).license).toBe('AGPL-3.0-or-later');
    expect(tree.read(`${ROOT}/LICENSE`, 'utf-8')).toContain('GNU AFFERO GENERAL PUBLIC LICENSE');
  });

  it('names the product of the domain in a commercial license', () => {
    addTexts();
    applyLicense(tree, ROOT, 'busl');

    expect(tree.read(`${ROOT}/LICENSE`, 'utf-8')).toMatch(/Licensed Work: +Decabill/);
    expect(() => applyLicense(tree, 'apps/shared/frontend-shop', 'busl')).toThrow('no text');
    expect(() => applyLicense(tree, ROOT, 'mit')).toThrow('Unknown license');
  });

  it('adds the file to a webpack build once', () => {
    addTexts();
    tree.write(`${ROOT}/webpack.config.cjs`, "({ assets: ['./src/assets'] })");
    applyLicense(tree, ROOT);
    applyLicense(tree, ROOT);

    expect(tree.read(`${ROOT}/webpack.config.cjs`, 'utf-8')?.match(/'LICENSE'/g)).toHaveLength(1);
  });

  it('changes nothing in a repository without our license texts', () => {
    applyLicense(tree, ROOT);

    expect(tree.exists(`${ROOT}/LICENSE`)).toBe(false);
  });
});
