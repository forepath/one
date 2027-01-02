import { formatFiles, type Tree, updateJson } from '@nx/devkit';

import { readLicense } from './license';
import {
  isKebabCase,
  type LibraryPlace,
  packageNameOf,
  partOf,
  readLayout,
  toConstantCase,
  toPascalCase,
} from './structure-layout';

export interface StructuredLibraryOptions {
  key: string;
  domain: string;
  /** Comma-separated parts. Default: `backend,console`, in Agenstra `controller,console`. */
  parts?: string;
  license?: string;
  /** License of the console part, if it is not the one of the other parts. */
  consoleLicense?: string;
  /** One sentence for the README. */
  description?: string;
  /** Contributors only. */
  family?: string;
}

const json = (value: unknown): string => `${JSON.stringify(value, null, 2)}\n`;
const UP = '../../../../../../';

const TYPESCRIPT_STRICT = { strict: true, strictPropertyInitialization: false, ignoreDeprecations: '6.0' };

function tsconfigFiles(isConsole: boolean): Record<string, string> {
  const specFiles = ['jest.config.ts', 'src/**/*.spec.ts', 'src/**/*.d.ts'];

  return {
    'tsconfig.json': json({
      extends: `${UP}tsconfig.base.json`,
      compilerOptions: isConsole
        ? {
            ...TYPESCRIPT_STRICT,
            isolatedModules: true,
            target: 'es2022',
            module: 'es2022',
            moduleResolution: 'bundler',
            emitDecoratorMetadata: false,
          }
        : { ...TYPESCRIPT_STRICT, module: 'commonjs' },
      ...(isConsole
        ? { angularCompilerOptions: { enableI18nLegacyMessageIdFormat: false, strictTemplates: true } }
        : {}),
      files: [],
      include: [],
      references: [{ path: './tsconfig.lib.json' }, { path: './tsconfig.spec.json' }],
    }),
    'tsconfig.lib.json': json({
      extends: './tsconfig.json',
      compilerOptions: {
        outDir: `${UP}dist/out-tsc`,
        declaration: true,
        ...(isConsole
          ? { declarationMap: true, inlineSources: true, types: ['@angular/localize'] }
          : { types: ['node'] }),
      },
      include: ['src/**/*.ts'],
      exclude: ['jest.config.ts', 'src/**/*.spec.ts', 'src/**/*.testing.ts'],
    }),
    'tsconfig.spec.json': json({
      extends: './tsconfig.json',
      compilerOptions: {
        outDir: `${UP}dist/out-tsc`,
        module: 'commonjs',
        ...(isConsole ? { target: 'es2016' } : { moduleResolution: 'node10' }),
        types: ['jest', 'node'],
      },
      ...(isConsole ? { files: ['test-setup.ts'] } : {}),
      include: specFiles,
    }),
  };
}

function jestConfig(projectName: string, root: string, isConsole: boolean): string {
  const common = `  displayName: '${projectName}',
  preset: '${UP}jest.preset.cjs',
  coverageDirectory: '${UP}coverage/${root}',`;

  return isConsole
    ? `export default {
${common}
  setupFilesAfterEnv: ['<rootDir>/test-setup.ts'],
  transform: {
    '^.+\\\\.(ts|mjs|js|html)$': [
      'jest-preset-angular',
      { tsconfig: '<rootDir>/tsconfig.spec.json', stringifyContentPathRegex: '\\\\.(html|svg)$' },
    ],
  },
  transformIgnorePatterns: ['node_modules/(?!.*\\\\.mjs$)'],
};
`
    : `export default {
${common}
  testEnvironment: 'node',
  transform: { '^.+\\\\.[tj]s$': ['ts-jest', { tsconfig: '<rootDir>/tsconfig.spec.json' }] },
  moduleFileExtensions: ['ts', 'js', 'json'],
};
`;
}

function eslintConfig(part: 'backend' | 'console' | 'api'): string {
  const isConsole = part === 'console';

  return `${isConsole ? "import nx from '@nx/eslint-plugin';\n\n" : ''}import baseConfig from '${UP}eslint.config.mjs';
import overridesConfig${isConsole ? ', { angular as angularOverridesConfig }' : ''} from '${UP}eslint.overrides.mjs';
import { ${part}Patterns, packagePatterns } from '${UP}eslint.patterns.mjs';

export default [
  ...baseConfig,
  ...overridesConfig,
${isConsole ? "  ...nx.configs['flat/angular'],\n  ...nx.configs['flat/angular-template'],\n  ...angularOverridesConfig,\n" : ''}  ...${part}Patterns,
  ...packagePatterns,
];
`;
}

/** Contributors are built on their own, so that they can move to another repository. Areas are part of the application. */
function buildTarget(root: string, isConsole: boolean): Record<string, unknown> {
  return isConsole
    ? {
        executor: '@nx/angular:ng-packagr-lite',
        dependsOn: ['^build'],
        outputs: ['{workspaceRoot}/dist/{projectRoot}'],
        options: { project: `${root}/ng-package.json`, tsConfig: `${root}/tsconfig.lib.json` },
      }
    : {
        executor: '@nx/js:tsc',
        outputs: ['{options.outputPath}'],
        options: {
          outputPath: `dist/${root}`,
          main: `${root}/src/index.ts`,
          tsConfig: `${root}/tsconfig.lib.json`,
          assets: [
            `${root}/README.md`,
            `${root}/LICENSE`,
            { input: `${root}/src`, glob: '{i18n,spec,templates}/**/!(*.ts)', output: './src' },
          ],
        },
      };
}

/** Name of the function that the host API of the product offers for this kind of registration. */
function registrationFunction(place: LibraryPlace, isConsole: boolean): { name: string; from: string } {
  const product = place.domain === 'shared' ? '' : toPascalCase(place.domain);
  const kind = place.kind === 'areas' ? 'Area' : 'Contributor';
  const host = isConsole ? 'frontend' : 'backend';
  const from =
    place.domain === 'shared'
      ? `@forepath/shared/${host}/util-contributor${isConsole ? '-ui' : 's'}`
      : `@forepath/${place.domain}/${host}/util-contributor-host`;

  return { name: `define${product}${kind}${isConsole ? 'Ui' : ''}`, from };
}

function registrationFile(place: LibraryPlace, isConsole: boolean, family: string | undefined): string {
  const { name, from } = registrationFunction(place, isConsole);
  const contributor = place.kind === 'contributors' && !isConsole;
  const displayName = `  displayName: () => $localize\`:@@${place.key}-name:${toPascalCase(place.key)}\`,\n`;

  return `import { ${name} } from '${from}';

export default ${name}({
  key: '${place.key}',
${contributor ? `  family: '${family ?? 'addon'}',\n  displayName: '${toPascalCase(place.key)}',\n  apiVersion: 1,\n` : ''}${isConsole ? displayName : ''}});
`;
}

const indexOf = (registration: string): string => `export { default } from './${registration.replace(/\.ts$/, '')}';\n`;

function apiFiles(place: LibraryPlace): Record<string, string> {
  const name = toPascalCase(place.key);
  const define = place.kind === 'areas' ? 'areaApi' : 'contributorApi';

  return {
    'src/index.ts': `import { ${define} } from '@forepath/shared/shared/util-contributor-contract';

import type { ${name}Api } from './${place.key}.api';

export const ${toConstantCase(place.key)}_API = ${define}<${name}Api>('${place.key}');
export type { ${name}Api } from './${place.key}.api';
`,
    [`src/${place.key}.api.ts`]: `/** What other areas and contributors may use. */
export type ${name}Api = Record<string, never>;
`,
  };
}

function readme(place: LibraryPlace, packageName: string, description: string): string {
  return `# ${packageName}

${description}

## Terms

| Term | Meaning |
| ---- | ------- |

## Special rules

None.
`;
}

function createLibrary(tree: Tree, place: LibraryPlace, options: StructuredLibraryOptions): void {
  const layout = readLayout(tree);
  const part = partOf(layout, place.partName);

  if (!part) {
    throw new Error(
      `Unknown part "${place.partName}". Allowed: ${[...Object.keys(layout.parts), ...Object.keys(layout.partAliases)].join(', ')}`,
    );
  }

  if (tree.exists(`${place.root}/project.json`)) {
    throw new Error(`${place.root} already exists`);
  }

  const partKey = (layout.partAliases[place.partName] ?? place.partName) as 'backend' | 'console' | 'api';
  const isConsole = partKey === 'console';
  // Other parts of the product build on the interfaces, so those stay open also for add-ons under the BUSL.
  const licenseName =
    partKey === 'api' ? 'agpl' : isConsole ? (options.consoleLicense ?? options.license) : options.license;
  const license = readLicense(tree, place.root, licenseName);
  const kindName = place.kind === 'areas' ? 'area' : 'contributor';
  const projectName = `${place.domain}-${kindName}-${place.key}-${place.partName}`;
  const packageName = packageNameOf(place);
  const registration = part.registration?.[place.kind].replace('{key}', place.key);
  const files: Record<string, string> = {
    'project.json': json({
      name: projectName,
      $schema: `${UP}node_modules/nx/schemas/project-schema.json`,
      sourceRoot: `${place.root}/src`,
      projectType: 'library',
      tags: [
        `domain:${place.domain}`,
        `scope:${part.scope}`,
        `type:${partKey === 'api' ? 'api' : kindName}`,
        `${kindName}:${place.key}`,
        license.tag,
      ],
      targets: place.kind === 'contributors' ? { build: buildTarget(place.root, isConsole) } : {},
    }),
    'package.json': json({
      name: packageName,
      version: '0.0.1',
      private: true,
      license: license.spdx,
      // The package build of Angular refuses `dependencies`; lint fills the section that exists.
      ...(isConsole
        ? { sideEffects: false, peerDependencies: {} }
        : { type: 'commonjs', main: './src/index.js', types: './src/index.d.ts' }),
    }),
    'README.md': readme(
      place,
      packageName,
      options.description ?? `The ${place.partName} part of the ${kindName} ${place.key}.`,
    ),
    LICENSE: license.text,
    'eslint.config.mjs': eslintConfig(partKey),
    'jest.config.ts': jestConfig(projectName, place.root, isConsole),
    ...tsconfigFiles(isConsole),
    ...(isConsole
      ? {
          ...(place.kind === 'contributors'
            ? {
                'ng-package.json': json({
                  $schema: `${UP}node_modules/ng-packagr/ng-package.schema.json`,
                  dest: `${UP}dist/${place.root}`,
                  assets: ['src/i18n/*.xlf'],
                  lib: { entryFile: 'src/index.ts' },
                }),
              }
            : {}),
          'test-setup.ts': `import '@angular/localize/init';
import { setupZoneTestEnv } from 'jest-preset-angular/setup-env/zone';

setupZoneTestEnv();
`,
        }
      : {}),
    ...(registration
      ? {
          [`src/${registration}`]: registrationFile(place, isConsole, options.family),
          'src/index.ts': indexOf(registration),
        }
      : apiFiles(place)),
  };

  for (const [file, content] of Object.entries(files)) {
    tree.write(`${place.root}/${file}`, content);
  }

  updateJson(tree, 'tsconfig.base.json', (config) => {
    config.compilerOptions.paths = { ...config.compilerOptions.paths, [packageName]: [`${place.root}/src/index.ts`] };

    return config;
  });
}

/** Creates the libraries of one area or contributor. */
export async function createStructuredLibraries(
  tree: Tree,
  kind: LibraryPlace['kind'],
  options: StructuredLibraryOptions,
): Promise<void> {
  const { key, domain } = options;

  if (!isKebabCase(key)) {
    throw new Error(`"${key}" has to be written in lower case with hyphens, such as "bank-import"`);
  }

  if (!tree.exists(`libs/domains/${domain}`)) {
    throw new Error(`The domain "${domain}" does not exist. Create it with the generator "domain"`);
  }

  const parts = (options.parts ?? (domain === 'agenstra' ? 'controller,console' : 'backend,console'))
    .split(',')
    .map((part) => part.trim())
    .filter(Boolean);

  for (const partName of parts) {
    createLibrary(
      tree,
      { root: `libs/domains/${domain}/${kind}/${key}/${partName}`, domain, kind, key, partName },
      options,
    );
  }

  await formatFiles(tree);
}
