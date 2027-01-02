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
          input: 'dist/api-description/agent-controller',
          output: 'spec',
        },
        {
          glob: '*.template.html',
          input:
            'libs/domains/shared/areas/notification-delivery/backend/src/templates',
          output: 'templates',
        },
        {
          glob: '*.template.txt',
          input:
            'libs/domains/shared/areas/notification-delivery/backend/src/templates',
          output: 'templates',
        },
        {
          glob: 'email-layout.partial.html',
          input:
            'libs/domains/shared/areas/notification-delivery/backend/src/templates',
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
