import { AgenstraSearchRecordsRegistry } from './agenstra-search-records.registry';

describe('AgenstraSearchRecordsRegistry', () => {
  it('finds the records of contributors by their name', () => {
    const registry = new AgenstraSearchRecordsRegistry();
    const provider = { entityType: 'acme-models', listDocuments: jest.fn() };

    registry.register(provider);

    expect(registry.find('acme-models')).toBe(provider);
    expect(registry.find('acme-tools')).toBeNull();
    expect(registry.listEntityTypes()).toEqual(['acme-models']);
  });
});
