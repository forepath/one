import type { Tree } from '@nx/devkit';
import { updateJson } from '@nx/devkit';

const JEST_CONFIG_FILES = ['jest.config.ts', 'jest.config.cts', 'jest.config.js', 'jest.config.cjs'];

/**
 * Removes `test` / `lint` targets that use the deprecated `@nx/jest:jest` and `@nx/eslint:lint` executors.
 *
 * The Nx Angular generators always emit these executor targets, even though `@nx/jest/plugin` and
 * `@nx/eslint/plugin` are registered in nx.json. The plugins infer equivalent targets from the generated
 * `jest.config.*` and `eslint.config.mjs`, so the explicit targets only shadow them.
 */
export function useInferredTestAndLintTargets(tree: Tree, projectRoot: string): void {
  const projectJsonPath = `${projectRoot}/project.json`;

  if (!tree.exists(projectJsonPath)) {
    return;
  }

  const hasJestConfig = JEST_CONFIG_FILES.some((file) => tree.exists(`${projectRoot}/${file}`));
  const hasEslintConfig = tree.exists(`${projectRoot}/eslint.config.mjs`);

  updateJson(tree, projectJsonPath, (json) => {
    const targets = json.targets ?? {};

    if (hasJestConfig && targets.test?.executor === '@nx/jest:jest') {
      delete targets.test;
    }

    if (hasEslintConfig && targets.lint?.executor === '@nx/eslint:lint') {
      delete targets.lint;
    }

    return json;
  });
}
