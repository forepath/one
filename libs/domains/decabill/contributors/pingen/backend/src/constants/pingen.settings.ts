import { defineSettings } from '@forepath/shared/backend/util-settings-overrides';

import { oneOf } from '../utils/one-of.utils';

import {
  PINGEN_DELIVERY_PRODUCTS,
  PINGEN_ENVIRONMENTS,
  PINGEN_NAME,
  PINGEN_PRINT_MODES,
  PINGEN_PRINT_SPECTRUMS,
  PINGEN_PROVIDER_TYPE,
} from './pingen.constants';

const PAGE = { category: 'providers_postal', group: PINGEN_NAME, scope: 'tenant' } as const;

/** Every tenant may have an account of its own. */
export const PINGEN_SETTINGS = defineSettings(PINGEN_PROVIDER_TYPE, {
  environment: {
    ...PAGE,
    env: 'PINGEN_ENVIRONMENT',
    type: 'enum',
    options: PINGEN_ENVIRONMENTS,
    default: 'production',
    description: 'In the test environment letters are never printed or posted. It needs an account of its own.',
    parse: (raw) => oneOf(raw, PINGEN_ENVIRONMENTS, 'production'),
  },
  clientId: {
    ...PAGE,
    env: 'PINGEN_CLIENT_ID',
    type: 'string',
    maxLength: 255,
    description: 'Client id of the API access.',
  },
  clientSecret: {
    ...PAGE,
    env: 'PINGEN_CLIENT_SECRET',
    type: 'secret',
    maxLength: 255,
    description: 'Client secret of the API access.',
  },
  organisationId: {
    ...PAGE,
    env: 'PINGEN_ORGANISATION_ID',
    type: 'string',
    maxLength: 36,
    pattern: '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$',
    description: 'Id of the organisation that sends the letters.',
  },
  webhookSigningKey: {
    ...PAGE,
    env: 'PINGEN_WEBHOOK_SIGNING_KEY',
    type: 'secret',
    maxLength: 32,
    pattern: '^[A-Za-z0-9]{20,32}$',
    description: 'Key with which Pingen signs its reports.',
  },
  deliveryProduct: {
    ...PAGE,
    env: 'PINGEN_DELIVERY_PRODUCT',
    type: 'enum',
    options: PINGEN_DELIVERY_PRODUCTS,
    default: 'cheap',
    description: 'How letters are posted.',
    parse: (raw) => oneOf(raw, PINGEN_DELIVERY_PRODUCTS, 'cheap'),
  },
  printMode: {
    ...PAGE,
    env: 'PINGEN_PRINT_MODE',
    type: 'enum',
    options: PINGEN_PRINT_MODES,
    default: 'simplex',
    description: 'Whether letters are printed on one or on both sides.',
    parse: (raw) => oneOf(raw, PINGEN_PRINT_MODES, 'simplex'),
  },
  printSpectrum: {
    ...PAGE,
    env: 'PINGEN_PRINT_SPECTRUM',
    type: 'enum',
    options: PINGEN_PRINT_SPECTRUMS,
    default: 'grayscale',
    description: 'Whether letters are printed in colour.',
    parse: (raw) => oneOf(raw, PINGEN_PRINT_SPECTRUMS, 'grayscale'),
  },
});
