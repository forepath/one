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
/** The release version (`VERSION`, set by release builds), else the root package.json's, else `0.0.0-dev`. */
function providerVersion() {
  const fromEnv = (process.env.VERSION || '').trim().replace(/^v/, '');

  if (/^\d+\.\d+\.\d+/.test(fromEnv)) return fromEnv;

  try {
    const { version } = JSON.parse(
      readFileSync(join(__dirname, '../../../package.json'), 'utf8'),
    );

    return typeof version === 'string' && version && version !== '0.0.0'
      ? version
      : '0.0.0-dev';
  } catch {
    return '0.0.0-dev';
  }
}

/** Optional native add-ons nothing in the provider needs (single executable, section 5). */
const OPTIONAL_MODULES = [/\.node$/];

module.exports = {
  output: {
    path: join(__dirname, '../../../dist/apps/loadweaver/terraform-provider'),
    library: { type: 'commonjs' },
    ...(!isProduction && {
      clean: true,
      devtoolModuleFilenameTemplate: '[absolute-resource-path]',
    }),
  },
  module: {
    rules: [
      // The vendored protocol definitions (util-terraform-protocol/src/lib/proto) are bundled as text.
      { test: /\.proto$/, type: 'asset/source' },
    ],
  },
  plugins: [
    new NxAppWebpackPlugin({
      target: 'node',
      compiler: 'tsc',
      main: './src/main.ts',
      tsConfig: './tsconfig.app.json',
      assets: [],
      outputHashing: 'none',
      optimization: false,
      sourceMap: !isSeaBuild,
      generatePackageJson: !isSeaBuild,
      ...(isSeaBuild && { externalDependencies: 'none' }),
    }),
    new webpack.DefinePlugin({
      LOADWEAVER_TF_PROVIDER_VERSION: JSON.stringify(providerVersion()),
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
