const { NxAppWebpackPlugin } = require('@nx/webpack/app-plugin');
const { join } = require('path');

const isProduction = process.env.NODE_ENV === 'production';

module.exports = {
  output: {
    path: join(
      __dirname,
      '../../../dist/apps/loadweaver/backend-control-plane',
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
      tsConfig: './tsconfig.app.json',
      assets: [
        './src/assets',
        './src/migrations',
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
        {
          glob: '*.template.{html,txt}',
          input:
            'libs/domains/loadweaver/backend/feature-control-plane/src/lib/templates',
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
