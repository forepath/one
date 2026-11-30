import { readJson, Tree, writeJson } from '@nx/devkit';
import { createTreeWithEmptyWorkspace } from '@nx/devkit/testing';

import { useInferredTestAndLintTargets } from './use-inferred-targets';

describe('useInferredTestAndLintTargets', () => {
  const root = 'libs/domains/shared/frontend/util-example';
  let tree: Tree;

  beforeEach(() => {
    tree = createTreeWithEmptyWorkspace();
    writeJson(tree, `${root}/project.json`, {
      name: 'shared-frontend-util-example',
      targets: {
        test: { executor: '@nx/jest:jest', options: { jestConfig: `${root}/jest.config.cts` } },
        lint: { executor: '@nx/eslint:lint' },
        build: { executor: '@nx/js:tsc' },
      },
    });
  });

  it('removes executor targets that the inferred plugins replace', () => {
    tree.write(`${root}/jest.config.cts`, 'module.exports = {};');
    tree.write(`${root}/eslint.config.mjs`, 'export default [];');

    useInferredTestAndLintTargets(tree, root);

    expect(readJson(tree, `${root}/project.json`).targets).toEqual({ build: { executor: '@nx/js:tsc' } });
  });

  it('keeps targets when no config file exists to infer them from', () => {
    useInferredTestAndLintTargets(tree, root);

    expect(Object.keys(readJson(tree, `${root}/project.json`).targets)).toEqual(['test', 'lint', 'build']);
  });

  it('keeps test and lint targets that use other executors', () => {
    tree.write(`${root}/jest.config.cts`, 'module.exports = {};');
    tree.write(`${root}/eslint.config.mjs`, 'export default [];');
    writeJson(tree, `${root}/project.json`, {
      targets: { test: { executor: 'nx:run-commands' }, lint: { executor: 'nx:run-commands' } },
    });

    useInferredTestAndLintTargets(tree, root);

    expect(Object.keys(readJson(tree, `${root}/project.json`).targets)).toEqual(['test', 'lint']);
  });

  it('ignores projects without a project.json', () => {
    expect(() => useInferredTestAndLintTargets(tree, 'libs/missing')).not.toThrow();
  });
});
