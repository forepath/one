const { NxAppWebpackPlugin } = require('@nx/webpack/app-plugin');
const { join } = require('path');

const isProduction = process.env.NODE_ENV === 'production';

module.exports = {
  output: {
    path: join(
      __dirname,
      '../../../dist/apps/agenstra/backend-agent-controller',
    ),
    library: { type: 'commonjs' },
    ...(!isProduction && {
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
        {
          glob: 'LICENSE',
          input: 'apps/agenstra/backend-agent-controller',
          output: '.',
        },
        './src/assets',
        './src/migrations',
        {
          glob: '{openapi,asyncapi}.yaml',
          input: 'libs/domains/agenstra/backend/feature-agent-controller/spec',
          output: 'spec',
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
