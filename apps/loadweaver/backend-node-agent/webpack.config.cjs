const { readFileSync } = require('node:fs');
const { join } = require('node:path');

const { NxAppWebpackPlugin } = require('@nx/webpack/app-plugin');
const webpack = require('webpack');
const isProduction = process.env.NODE_ENV === 'production';
/**
 * Single executable build (`sea` target): every dependency bundled, no package.json, no source map
 * (`LOADWEAVER_SEA_BUILD=1`).
 */
const isSeaBuild = process.env.LOADWEAVER_SEA_BUILD === '1';
/**
 * The release this agent is built for (3.26: the rollout compares it with the manifest): `VERSION` (CI release
 * builds), else the root package.json version, else `0.0.0`.
 */
function agentVersion() {
  const fromEnv = (process.env.VERSION || '').trim().replace(/^v/, '');

  if (/^\d+\.\d+\.\d+/.test(fromEnv)) return fromEnv;

  try {
    const { version } = JSON.parse(
      readFileSync(join(__dirname, '../../../package.json'), 'utf8'),
    );

    return typeof version === 'string' && version ? version : '0.0.0';
  } catch {
    return '0.0.0';
  }
}

/**
 * Optional modules NestJS and ssh2 (via dockerode) load lazily. The agent never uses them, so a fully bundled
 * build (single executable, section 5) leaves them out instead of failing on native addons.
 */
const OPTIONAL_MODULES = [
  /^@nestjs\/microservices(\/.*)?$/,
  /^@nestjs\/websockets(\/.*)?$/,
  /^@nestjs\/platform-express$/,
  /^class-transformer(\/.*)?$/,
  /^class-validator$/,
  /^cpu-features$/,
  /\.node$/,
];

module.exports = {
  output: {
    path: join(__dirname, '../../../dist/apps/loadweaver/backend-node-agent'),
    library: { type: 'commonjs' },
    ...(!isProduction && {
      clean: true,
      devtoolModuleFilenameTemplate: '[absolute-resource-path]',
    }),
  },
  plugins: [
    new NxAppWebpackPlugin({
      target: 'node',
      compiler: 'tsc',
      main: './src/main.ts',
      tsConfig: './tsconfig.app.json',
      assets: ['./src/assets'],
      outputHashing: 'none',
      optimization: false,
      sourceMap: !isSeaBuild,
      generatePackageJson: !isSeaBuild,
      ...(isSeaBuild && { externalDependencies: 'none' }),
    }),
    new webpack.DefinePlugin({
      LOADWEAVER_AGENT_BUILD_VERSION: JSON.stringify(agentVersion()),
    }),
    ...(isSeaBuild
      ? [
          new webpack.IgnorePlugin({
            checkResource: (resource) =>
              OPTIONAL_MODULES.some((pattern) => pattern.test(resource)),
          }),
        ]
      : []),
  ],
};
