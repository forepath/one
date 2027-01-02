import { type Tree, updateJson } from '@nx/devkit';

export interface FinishedLibrary {
  name: string;
  root: string;
  /** One or two sentences for the README. */
  description?: string;
}

/**
 * Turns the output of the Nx generator into a library like the others here: without its example, and without a build
 * and a package of its own, because the apps bundle the source files.
 */
export function finishLibrary(tree: Tree, { name, root, description }: FinishedLibrary): void {
  tree.delete(`${root}/src/lib`);
  tree.delete(`${root}/package.json`);
  tree.write(`${root}/src/index.ts`, 'export {};\n');
  tree.write(
    `${root}/README.md`,
    `# ${name}\n\n${description?.trim() || 'Describe in one or two sentences what this library is for.'}\n`,
  );
  updateJson(tree, `${root}/project.json`, (project) => {
    delete project.targets?.build;

    return project;
  });
  const testSetup = `${root}/src/test-setup.ts`;

  // Angular: texts are translated with `$localize`
  if (tree.exists(testSetup)) {
    tree.write(testSetup, `import '@angular/localize/init';\n${tree.read(testSetup, 'utf-8')}`);
    updateJson(tree, `${root}/tsconfig.lib.json`, (tsconfig) => {
      tsconfig.compilerOptions = { ...tsconfig.compilerOptions, types: ['@angular/localize'] };

      return tsconfig;
    });
  }

  updateJson(tree, `${root}/tsconfig.json`, (tsconfig) => {
    if (tsconfig.compilerOptions?.module === 'commonjs') {
      tsconfig.compilerOptions.ignoreDeprecations = '6.0';
    }

    return tsconfig;
  });
}
