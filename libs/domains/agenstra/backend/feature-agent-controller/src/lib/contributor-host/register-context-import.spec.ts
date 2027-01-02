import {
  contextImport,
  defineAgenstraContributor,
  type ExternalContextImportProvider,
} from '@forepath/agenstra/backend/util-contributor-host';

import { ExternalImportProviderFactory } from '../providers/external-import-provider.factory';

import { checkControllerRegistrations } from './agenstra-controller-application';
import { acceptContextImports } from './register-context-import';

const provider = (): ExternalContextImportProvider => ({ getType: () => 'acme', runImport: jest.fn() });
const builtIn = provider();
const registration = defineAgenstraContributor({
  key: 'acme',
  displayName: 'Acme',
  family: 'provider',
  apiVersion: 1,
  contributes: [contextImport(builtIn)],
});

describe('context imports of contributors', () => {
  const factory = new ExternalImportProviderFactory();
  const host = { registration, get: () => factory as never };

  it('can be run', () => {
    acceptContextImports.register(host, builtIn);

    expect(factory.getProvider('acme')).toBe(builtIn);
  });

  it('leave the provider of an installed package in place', () => {
    acceptContextImports.register(host, provider());

    expect(factory.getProvider('acme')).toBe(builtIn);
  });

  it('are accepted by the agent controller', () => {
    expect(checkControllerRegistrations([registration]).contributors).toEqual([registration]);
  });
});
