const { NxAppWebpackPlugin } = require('@nx/webpack/app-plugin');
const { join } = require('path');

const isProduction = process.env.NODE_ENV === 'production';

module.exports = {
  output: {
    path: join(
      __dirname,
      '../../../dist/apps/decabill/backend-billing-manager',
    ),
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
      // Worker threads: loaded from the folder of main.js at run time.
      additionalEntryPoints: [
        {
          entryName: 'container-compose.worker',
          entryPath:
            'libs/domains/decabill/backend/feature-billing-manager/src/lib/contributors/container-manager/workers/container-compose.worker.ts',
        },
      ],
      tsConfig: './tsconfig.app.json',
      assets: [
        {
          glob: 'LICENSE',
          input: 'apps/decabill/backend-billing-manager',
          output: '.',
        },
        './src/assets',
        './src/migrations',
        {
          glob: '{openapi,asyncapi}.yaml',
          input: 'libs/domains/decabill/backend/feature-billing-manager/spec',
          output: 'spec',
        },
        {
          glob: '*.template.html',
          input:
            'libs/domains/decabill/backend/feature-billing-manager/src/lib/templates',
          output: 'templates',
        },
        {
          glob: '*.template.txt',
          input:
            'libs/domains/decabill/backend/feature-billing-manager/src/lib/templates',
          output: 'templates',
        },
        {
          glob: 'email-layout.partial.html',
          input:
            'libs/domains/decabill/backend/feature-billing-manager/src/lib/templates',
          output: 'templates',
        },
        {
          glob: '*.template.html',
          input:
            'libs/domains/decabill/backend/feature-billing-manager/src/lib/offers/templates',
          output: 'templates',
        },
        {
          glob: '*.template.html',
          input:
            'libs/domains/decabill/backend/feature-billing-manager/src/lib/documents/templates',
          output: 'templates',
        },
        {
          glob: '*.ttf',
          input:
            'libs/domains/decabill/backend/feature-billing-manager/src/lib/documents/assets/fonts',
          output: 'assets/fonts',
        },
        {
          glob: '*.template.html',
          input:
            'libs/domains/shared/backend/feature-notifications/src/lib/templates',
          output: 'templates',
        },
        {
          glob: '*.template.txt',
          input:
            'libs/domains/shared/backend/feature-notifications/src/lib/templates',
          output: 'templates',
        },
        {
          glob: 'email-layout.partial.html',
          input:
            'libs/domains/shared/backend/feature-notifications/src/lib/templates',
          output: 'templates',
        },
      ],
      outputHashing: 'none',
      optimization: false,
      sourceMap: true,
      generatePackageJson: true,
    }),
  ],
};
