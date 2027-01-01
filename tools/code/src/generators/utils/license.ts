import { type Tree, updateJson } from '@nx/devkit';

import { readLayout } from './structure-layout';

const TEXT_FOLDER = 'tools/structure/licenses';
const PACKAGE_FILES = ['package.json', 'package-server.json'];
const BUILDS_WITH_ASSETS = ['@nx/js:tsc', '@nx/esbuild:esbuild', '@angular/build:application'];

/** Open is the standard. Another license is a decision of the owners. */
export const DEFAULT_LICENSE = 'agpl';

export interface License {
  tag: string;
  spdx: string;
  text: string;
}

/** The license with the text for a project. Commercial licenses name the product, which is the domain. */
export function readLicense(tree: Tree, root: string, name = DEFAULT_LICENSE): License {
  const { groups, products } = readLayout(tree).licenses ?? { groups: {}, products: {} };
  const group = Object.hasOwn(groups, name) ? groups[name] : undefined;

  if (!group) throw new Error(`Unknown license "${name}". Use one of: ${Object.keys(groups).join(', ')}`);

  const product = root.split('/').find((part) => Object.hasOwn(products, part)) ?? '';
  const text = tree.read(`${TEXT_FOLDER}/${group.text.replace('<product>', products[product] ?? '')}`, 'utf-8');

  if (!text) throw new Error(`There is no text of the license "${name}" for ${root}`);

  return { tag: `license:${name}`, spdx: group.spdx, text };
}

/** Gives a new project its tag, its license file and the entry in the package files, and lets the build copy the file. */
export function applyLicense(tree: Tree, root: string, name?: string): void {
  // These generators also run in repositories that do not have our license texts
  if (!readLayout(tree).licenses) return;

  const license = readLicense(tree, root, name);

  tree.write(`${root}/LICENSE`, license.text);
  updateJson(tree, `${root}/project.json`, (project) => {
    project.tags = [...(project.tags ?? []).filter((tag: string) => !tag.startsWith('license:')), license.tag];

    const build = project.targets?.build;

    if (BUILDS_WITH_ASSETS.includes(build?.executor)) {
      build.options = {
        ...build.options,
        assets: [...(build.options?.assets ?? []), { glob: 'LICENSE', input: root, output: '.' }],
      };
    }

    return project;
  });

  for (const file of PACKAGE_FILES.map((packageFile) => `${root}/${packageFile}`).filter((path) => tree.exists(path))) {
    updateJson(tree, file, (content) => ({ ...content, license: license.spdx }));
  }

  const webpackConfig = `${root}/webpack.config.cjs`;
  const text = tree.read(webpackConfig, 'utf-8');

  if (text && !text.includes("'LICENSE'")) {
    tree.write(
      webpackConfig,
      text.replace(/assets:\s*\[/, `assets: [{ glob: 'LICENSE', input: '${root}', output: '.' },`),
    );
  }
}
