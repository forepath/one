const { NxAppWebpackPlugin } = require('@nx/webpack/app-plugin');
const { join } = require('path');

const isProduction = process.env.NODE_ENV === 'production';

module.exports = {
  output: {
    path: join(__dirname, '../../../dist/apps/agenstra/backend-agent-manager'),
    library: { type: 'commonjs' },
    ...(!isProduction && {
      devtoolModuleFilenameTemplate: '[absolute-resource-path]',
    }),
  },
  plugins: [
    // Leave `@opencode-ai/sdk` as a runtime ESM import (see webpackIgnore in OpenCodeServerClient).
    // Do not externalize as commonjs — the package only declares "import" exports.
    new NxAppWebpackPlugin({
      target: 'node',
      compiler: 'tsc',
      main: './src/main.ts',
      tsConfig: './tsconfig.app.json',
      assets: [
        {
          glob: 'LICENSE',
          input: 'apps/agenstra/backend-agent-manager',
          output: '.',
        },
        './src/assets',
        './src/migrations',
        {
          glob: '**/*',
          input: './worker-desktop',
          output: 'worker-desktop',
        },
        {
          glob: '**/*',
          input: './worker-microvm',
          output: 'worker-microvm',
        },
      ],
      outputHashing: 'none',
      optimization: false,
      sourceMap: true,
      generatePackageJson: true,
    }),
  ],
};
