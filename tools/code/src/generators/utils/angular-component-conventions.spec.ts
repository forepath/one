import { Tree } from '@nx/devkit';
import { createTreeWithEmptyWorkspace } from '@nx/devkit/testing';

import { applyAngularComponentConventions, applyWorkspaceEslintOverrides } from './angular-component-conventions';

describe('applyAngularComponentConventions', () => {
  const root = 'libs/domains/shared/frontend/feature-example';
  const dir = `${root}/src/lib/example`;
  let tree: Tree;

  beforeEach(() => {
    tree = createTreeWithEmptyWorkspace();
    tree.write(`${root}/src/index.ts`, "export * from './lib/example/example';\n");
    tree.write(
      `${dir}/example.ts`,
      [
        "import { Component } from '@angular/core';",
        '',
        '@Component({',
        "  selector: 'shared-example',",
        "  templateUrl: './example.html',",
        "  styleUrl: './example.scss',",
        '})',
        'export class Example {}',
        '',
      ].join('\n'),
    );
    tree.write(`${dir}/example.html`, '<p>example works!</p>\n');
    tree.write(`${dir}/example.spec.ts`, "import { Example } from './example';\n");
  });

  it('renames components to <name>.component.* and drops empty stylesheets', () => {
    tree.write(`${dir}/example.scss`, '');

    applyAngularComponentConventions(tree, root);

    expect(tree.exists(`${dir}/example.ts`)).toBe(false);
    expect(tree.exists(`${dir}/example.scss`)).toBe(false);
    expect(tree.exists(`${dir}/example.component.scss`)).toBe(false);
    expect(tree.read(`${dir}/example.component.html`, 'utf-8')).toBe('<p>example works!</p>\n');
    expect(tree.read(`${dir}/example.component.ts`, 'utf-8')).toContain("templateUrl: './example.component.html',");
    expect(tree.read(`${dir}/example.component.ts`, 'utf-8')).not.toContain('styleUrl');
    expect(tree.read(`${dir}/example.component.spec.ts`, 'utf-8')).toBe(
      "import { Example } from './example.component';\n",
    );
    expect(tree.read(`${root}/src/index.ts`, 'utf-8')).toBe("export * from './lib/example/example.component';\n");
  });

  it('keeps stylesheets with content as <name>.component.scss', () => {
    tree.write(`${dir}/example.scss`, ':host { display: block; }\n');

    applyAngularComponentConventions(tree, root);

    expect(tree.read(`${dir}/example.component.scss`, 'utf-8')).toBe(':host { display: block; }\n');
    expect(tree.read(`${dir}/example.component.ts`, 'utf-8')).toContain("styleUrl: './example.component.scss',");
  });

  it('leaves files that already follow the convention untouched', () => {
    tree.write(`${dir}/example.scss`, '');
    applyAngularComponentConventions(tree, root);
    const before = tree.read(`${dir}/example.component.ts`, 'utf-8');

    applyAngularComponentConventions(tree, root);

    expect(tree.read(`${dir}/example.component.ts`, 'utf-8')).toBe(before);
  });
});

describe('applyWorkspaceEslintOverrides', () => {
  const root = 'libs/domains/shared/frontend/feature-example';
  let tree: Tree;

  beforeEach(() => {
    tree = createTreeWithEmptyWorkspace();
  });

  it('adds the workspace and Angular overrides to Angular configs', () => {
    tree.write(
      `${root}/eslint.config.mjs`,
      [
        "import nx from '@nx/eslint-plugin';",
        "import baseConfig from '../../../../../eslint.config.mjs';",
        '',
        'export default [',
        '  ...baseConfig,',
        "  ...nx.configs['flat/angular'],",
        "  ...nx.configs['flat/angular-template'],",
        '];',
        '',
      ].join('\n'),
    );

    applyWorkspaceEslintOverrides(tree, root);

    const config = tree.read(`${root}/eslint.config.mjs`, 'utf-8');

    expect(config).toContain(
      "import overridesConfig, {\n  angular as angularOverridesConfig,\n} from '../../../../../eslint.overrides.mjs';",
    );
    expect(config).toContain('  ...baseConfig,\n  ...overridesConfig,');
    expect(config).toContain("  ...nx.configs['flat/angular-template'],\n  ...angularOverridesConfig,\n];");
  });

  it('adds only the workspace overrides to other configs and is idempotent', () => {
    tree.write(
      `${root}/eslint.config.mjs`,
      "import baseConfig from '../../eslint.config.mjs';\n\nexport default [\n  ...baseConfig,\n];\n",
    );

    applyWorkspaceEslintOverrides(tree, root);
    applyWorkspaceEslintOverrides(tree, root);

    expect(tree.read(`${root}/eslint.config.mjs`, 'utf-8')).toBe(
      "import baseConfig from '../../eslint.config.mjs';\nimport overridesConfig from '../../eslint.overrides.mjs';\n\nexport default [\n  ...baseConfig,\n  ...overridesConfig,\n];\n",
    );
  });
});
