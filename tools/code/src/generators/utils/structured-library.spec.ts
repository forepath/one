import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { readJson, type Tree, writeJson } from '@nx/devkit';
import { createTreeWithEmptyWorkspace } from '@nx/devkit/testing';

import { createStructuredLibraries } from './structured-library';

const WORKSPACE = join(__dirname, '../../../../..');
const AREA = 'libs/domains/decabill/areas/offers';

describe('createStructuredLibraries', () => {
  let tree: Tree;

  beforeEach(() => {
    tree = createTreeWithEmptyWorkspace();
    writeJson(tree, 'tsconfig.base.json', { compilerOptions: { paths: {} } });
    tree.write('libs/domains/decabill/.gitkeep', '');

    for (const file of ['layout.json', 'licenses/AGPL-3.0.txt', 'licenses/BUSL-1.1-Decabill.txt']) {
      tree.write(`tools/structure/${file}`, readFileSync(join(WORKSPACE, 'tools/structure', file)));
    }
  });

  it('can give the console another license than the other parts', async () => {
    await createStructuredLibraries(tree, 'areas', { key: 'offers', domain: 'decabill', consoleLicense: 'busl' });

    expect(readJson(tree, `${AREA}/backend/project.json`).tags).toContain('license:agpl');
    expect(readJson(tree, `${AREA}/console/project.json`).tags).toContain('license:busl');
    expect(readJson(tree, `${AREA}/console/package.json`).license).toBe('BUSL-1.1');
    expect(tree.read(`${AREA}/console/LICENSE`, 'utf-8')).toMatch(/Licensed Work: +Decabill/);
  });

  it('names the console part, which its type requires', async () => {
    await createStructuredLibraries(tree, 'areas', { key: 'offers', domain: 'decabill' });

    expect(tree.read(`${AREA}/console/src/offers.area-ui.ts`, 'utf-8')).toContain(
      'displayName: () => $localize`:@@offers-name:Offers`',
    );
    expect(tree.read(`${AREA}/backend/src/offers.area.ts`, 'utf-8')).not.toContain('displayName');
  });
});
