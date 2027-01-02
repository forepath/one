const { NxAppWebpackPlugin } = require('@nx/webpack/app-plugin');
const { existsSync } = require('fs');
const { join } = require('path');
const { NormalModuleReplacementPlugin } = require('webpack');

const isProduction = process.env.NODE_ENV === 'production';

/**
 * Our images contain the commercial add-ons. The application itself never imports them, so that it stays open source
 * and also builds without that folder or with DECABILL_WITHOUT_ADDONS=true.
 */
const includedAddons = join(
  __dirname,
  '../../../libs/domains/decabill/backend/list-included-addons/src/index.ts',
);
const withAddons =
  process.env.DECABILL_WITHOUT_ADDONS !== 'true' && existsSync(includedAddons);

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
    ...(withAddons
      ? [
          new NormalModuleReplacementPlugin(
            /^\.\/included-addons$/,
            (resource) => {
              if (resource.context.startsWith(join(__dirname, 'src')))
                resource.request = includedAddons;
            },
          ),
        ]
      : []),
    new NxAppWebpackPlugin({
      target: 'node',
      compiler: 'tsc',
      main: './src/main.ts',
      // Worker threads: loaded from the folder of main.js at run time.
      additionalEntryPoints: [
        {
          entryName: 'container-compose.worker',
          entryPath:
            'libs/domains/decabill/contributors/container-manager/backend/src/workers/container-compose.worker.ts',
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
          input: 'dist/api-description/billing-manager',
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
          glob: '*.template.html',
          input:
            'libs/domains/decabill/backend/feature-billing-manager/src/lib/notifications/cloud-accounts/templates',
          output: 'templates',
        },
        {
          glob: '*.template.txt',
          input:
            'libs/domains/decabill/backend/feature-billing-manager/src/lib/notifications/cloud-accounts/templates',
          output: 'templates',
        },
        {
          glob: '*.template.html',
          input:
            'libs/domains/decabill/backend/feature-billing-manager/src/lib/notifications/dns/templates',
          output: 'templates',
        },
        {
          glob: '*.template.txt',
          input:
            'libs/domains/decabill/backend/feature-billing-manager/src/lib/notifications/dns/templates',
          output: 'templates',
        },
        {
          glob: '*.template.html',
          input:
            'libs/domains/decabill/backend/feature-billing-manager/src/lib/notifications/documents/templates',
          output: 'templates',
        },
        {
          glob: '*.template.txt',
          input:
            'libs/domains/decabill/backend/feature-billing-manager/src/lib/notifications/documents/templates',
          output: 'templates',
        },
        {
          glob: '*.template.html',
          input:
            'libs/domains/decabill/backend/feature-billing-manager/src/lib/notifications/dunning/templates',
          output: 'templates',
        },
        {
          glob: '*.template.txt',
          input:
            'libs/domains/decabill/backend/feature-billing-manager/src/lib/notifications/dunning/templates',
          output: 'templates',
        },
        {
          glob: '*.template.html',
          input:
            'libs/domains/decabill/backend/feature-billing-manager/src/lib/notifications/invoices/templates',
          output: 'templates',
        },
        {
          glob: '*.template.txt',
          input:
            'libs/domains/decabill/backend/feature-billing-manager/src/lib/notifications/invoices/templates',
          output: 'templates',
        },
        {
          glob: '*.template.html',
          input:
            'libs/domains/decabill/backend/feature-billing-manager/src/lib/notifications/offers/templates',
          output: 'templates',
        },
        {
          glob: '*.template.txt',
          input:
            'libs/domains/decabill/backend/feature-billing-manager/src/lib/notifications/offers/templates',
          output: 'templates',
        },
        {
          glob: '*.template.html',
          input:
            'libs/domains/decabill/backend/feature-billing-manager/src/lib/notifications/payments/templates',
          output: 'templates',
        },
        {
          glob: '*.template.txt',
          input:
            'libs/domains/decabill/backend/feature-billing-manager/src/lib/notifications/payments/templates',
          output: 'templates',
        },
        {
          glob: '*.template.html',
          input:
            'libs/domains/decabill/backend/feature-billing-manager/src/lib/notifications/profiles/templates',
          output: 'templates',
        },
        {
          glob: '*.template.txt',
          input:
            'libs/domains/decabill/backend/feature-billing-manager/src/lib/notifications/profiles/templates',
          output: 'templates',
        },
        {
          glob: '*.template.html',
          input:
            'libs/domains/decabill/backend/feature-billing-manager/src/lib/notifications/shipping/templates',
          output: 'templates',
        },
        {
          glob: '*.template.txt',
          input:
            'libs/domains/decabill/backend/feature-billing-manager/src/lib/notifications/shipping/templates',
          output: 'templates',
        },
        {
          glob: '*.template.html',
          input:
            'libs/domains/decabill/backend/feature-billing-manager/src/lib/notifications/subscriptions/templates',
          output: 'templates',
        },
        {
          glob: '*.template.txt',
          input:
            'libs/domains/decabill/backend/feature-billing-manager/src/lib/notifications/subscriptions/templates',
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
