import { defineAgenstraContributor, searchRecords } from '@forepath/agenstra/backend/util-contributor-host';

import { AgenstraSearchRecordsRegistry } from '../search/agenstra-search-records.registry';

import { checkControllerRegistrations } from './agenstra-controller-application';
import { acceptSearchRecords } from './register-search-records';

const provider = { entityType: 'acme-models', listDocuments: jest.fn() };
const registration = defineAgenstraContributor({
  key: 'acme',
  displayName: 'Acme',
  family: 'provider',
  apiVersion: 1,
  contributes: [searchRecords(provider)],
});

describe('records of contributors', () => {
  it('can be searched', () => {
    const registry = new AgenstraSearchRecordsRegistry();

    acceptSearchRecords.register({ registration, get: () => registry as never }, provider);

    expect(registry.find('acme-models')).toBe(provider);
  });

  it('are accepted by the agent controller', () => {
    expect(checkControllerRegistrations([registration]).contributors).toEqual([registration]);
  });
});
