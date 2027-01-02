import { createFileParams } from './file-params.utils';

describe('createFileParams', () => {
  it('sends the top folder as an empty path', () => {
    expect(createFileParams({ path: '', view: 'unified' }).toString()).toBe('path=&view=unified');
  });

  it('leaves out what is missing and cuts spaces around the tenant', () => {
    expect(createFileParams({ viewTenantId: ' acme ' }).toString()).toBe('viewTenantId=acme');
    expect(createFileParams({ viewTenantId: ' ' }).keys()).toEqual([]);
  });
});
