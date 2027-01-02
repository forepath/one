import { createSigningKeys } from '../testing/signing-keys.testing';

import { toSigningKeyResponse } from './signing-key-response.utils';

describe('toSigningKeyResponse', () => {
  it('leaves out everything that is not public', async () => {
    const { entity } = await createSigningKeys().keys.getTenantCa('t1');
    const response = toSigningKeyResponse(entity);

    expect(response).toMatchObject({ id: 'k1', kind: 'tenant_ca', ownerId: null, retiredAt: null });
    expect(response.notAfter).toBe(entity.notAfter.toISOString());
    expect(Object.keys(response)).not.toEqual(expect.arrayContaining(['privateKey']));
  });
});
