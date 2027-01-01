import { readJson, writeJson } from '@nx/devkit';
import { createTreeWithEmptyWorkspace } from '@nx/devkit/testing';

import { finishLibrary } from './finish-library';

const ROOT = 'libs/domains/shared/shared/util-colors';
const NAME = 'shared-shared-util-colors';

describe('finishLibrary', () => {
  it('leaves neither an example nor a build', () => {
    const tree = createTreeWithEmptyWorkspace();

    for (const file of [`${NAME}.ts`, `${NAME}.spec.ts`]) tree.write(`${ROOT}/src/lib/${file}`, 'example');

    writeJson(tree, `${ROOT}/package.json`, { dependencies: { tslib: '^2.3.0' } });
    writeJson(tree, `${ROOT}/project.json`, { tags: ['type:util'], targets: { build: {} } });
    writeJson(tree, `${ROOT}/tsconfig.json`, { compilerOptions: { module: 'commonjs' } });
    finishLibrary(tree, { name: NAME, root: ROOT, description: 'Mixes colors.' });

    expect(tree.exists(`${ROOT}/src/lib`)).toBe(false);
    expect(tree.exists(`${ROOT}/package.json`)).toBe(false);
    expect(tree.read(`${ROOT}/src/index.ts`, 'utf-8')).toBe('export {};\n');
    expect(tree.read(`${ROOT}/README.md`, 'utf-8')).toBe(`# ${NAME}\n\nMixes colors.\n`);
    expect(readJson(tree, `${ROOT}/project.json`)).toEqual({ tags: ['type:util'], targets: {} });
    expect(readJson(tree, `${ROOT}/tsconfig.json`).compilerOptions).toEqual({
      module: 'commonjs',
      ignoreDeprecations: '6.0',
    });
  });

  it('prepares an Angular library for translated texts', () => {
    const tree = createTreeWithEmptyWorkspace();

    writeJson(tree, `${ROOT}/project.json`, {});
    writeJson(tree, `${ROOT}/tsconfig.json`, { compilerOptions: { module: 'preserve' } });
    writeJson(tree, `${ROOT}/tsconfig.lib.json`, { compilerOptions: { types: [] } });
    tree.write(`${ROOT}/src/test-setup.ts`, 'setupZoneTestEnv();\n');
    finishLibrary(tree, { name: NAME, root: ROOT });

    expect(readJson(tree, `${ROOT}/tsconfig.lib.json`).compilerOptions.types).toEqual(['@angular/localize']);
    expect(tree.read(`${ROOT}/src/test-setup.ts`, 'utf-8')).toContain("import '@angular/localize/init';");
    expect(readJson(tree, `${ROOT}/tsconfig.json`).compilerOptions.ignoreDeprecations).toBeUndefined();
  });
});
