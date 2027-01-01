const { readFileSync } = require('node:fs');
const { join } = require('node:path');

const { NxAppWebpackPlugin } = require('@nx/webpack/app-plugin');
const webpack = require('webpack');

/** Release of this agent build: `VERSION` (CI release builds), else the root package.json version. */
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
 * Optional modules that NestJS and ws load lazily. The agent never uses them; leaving them out keeps the bundle a single
 * self-contained file (the node only gets Node.js and this main.js, no npm install).
 */
const OPTIONAL_MODULES = [
  /^@nestjs\/microservices(\/.*)?$/,
  /^@nestjs\/websockets(\/.*)?$/,
  /^@nestjs\/platform-express$/,
  /^class-transformer(\/.*)?$/,
  /^class-validator$/,
  /^bufferutil$/,
  /^utf-8-validate$/,
  /\.node$/,
];

module.exports = {
  output: {
    path: join(__dirname, '../../../dist/apps/decabill/backend-node-agent'),
    library: { type: 'commonjs' },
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
          input: 'apps/decabill/backend-node-agent',
          output: '.',
        },
      ],
      outputHashing: 'none',
      optimization: false,
      sourceMap: false,
      externalDependencies: 'none',
      generatePackageJson: false,
    }),
    new webpack.DefinePlugin({
      DECABILL_NODE_AGENT_BUILD_VERSION: JSON.stringify(agentVersion()),
    }),
    new webpack.IgnorePlugin({
      checkResource: (resource) =>
        OPTIONAL_MODULES.some((pattern) => pattern.test(resource)),
    }),
  ],
};
