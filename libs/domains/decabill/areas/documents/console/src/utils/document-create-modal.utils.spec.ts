import { documentCreateLink } from './document-create-modal.utils';

describe('documentCreateLink', () => {
  const id = '0b3ff3a8-3ae0-4f0c-9a51-7d2f6b0c1a01';

  it('only accepts a known kind with the id of an entry', () => {
    expect(documentCreateLink('offer', id)).toEqual({ linkType: 'offer', targetId: id });
    expect(documentCreateLink('unknown', id)).toBeNull();
    expect(documentCreateLink('offer', 'o1')).toBeNull();
    expect(documentCreateLink(null, undefined)).toBeNull();
  });
});
