const { NxAppWebpackPlugin } = require('@nx/webpack/app-plugin');
const { join } = require('path');

const isProduction = process.env.NODE_ENV === 'production';

module.exports = {
  output: {
    path: join(__dirname, '../../../dist/apps/forepath/backend-communication'),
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
        {
          glob: 'LICENSE',
          input: 'apps/forepath/backend-communication',
          output: '.',
        },
        './src/assets',
      ],
      outputHashing: 'none',
      optimization: false,
      sourceMap: true,
      generatePackageJson: true,
    }),
  ],
};
