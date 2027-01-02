import { SIGNING_KEY_KINDS, SigningKeyOwnerType } from '@decabill/signing-api';

import { describeKeyKind, describeKeyOwner } from './signing-key.labels';

describe('labels of signing keys', () => {
  it('names kinds and owners', () => {
    expect(SIGNING_KEY_KINDS.map(describeKeyKind)).toEqual(['Tenant root', 'Platform seal', 'Signer']);
    expect(Object.values(SigningKeyOwnerType).map(describeKeyOwner)).toEqual(['Tenant', 'Account', 'External signer']);
  });
});
